//! Screenshots of part of a window's page, for annotation notes. The service asks with a
//! `capture` line (window, clip in CSS pixels, PNG path) and gets a `capture-result` line back.
//! Windows uses WebView2's DevTools protocol (`Page.captureScreenshot` with a clip): it draws
//! the composited page, so cross-origin report frames are included.

use std::sync::{Arc, Mutex};

/// Called once with the PNG's pixel size, or why there is no screenshot.
pub type Done = Box<dyn FnOnce(Result<(u32, u32), String>) + Send>;

#[cfg(windows)]
pub fn region(window: &tauri::WebviewWindow, clip: &serde_json::Value, path: String, done: Done) {
    use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
    use windows_core::HSTRING;
    let num = |key: &str| clip[key].as_f64().unwrap_or(0.0);
    let params = serde_json::json!({
        "format": "png", "fromSurface": true, "captureBeyondViewport": false,
        // `scale` is the display's pixel ratio, so the crop is as sharp as the screen.
        "clip": { "x": num("x"), "y": num("y"), "width": num("width").max(1.0), "height": num("height").max(1.0), "scale": clip["scale"].as_f64().unwrap_or(1.0).clamp(0.5, 3.0) },
    }).to_string();
    let done = Arc::new(Mutex::new(Some(done)));
    let finish = { let done = done.clone(); move |result| { if let Some(f) = done.lock().unwrap().take() { f(result) } } };
    let fail = finish.clone();
    let queued = window.with_webview(move |webview| {
        let started = (|| -> windows_core::Result<()> {
            let core = unsafe { webview.controller().CoreWebView2()? };
            let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |error, json| {
                finish(error.map_err(|e| e.message()).and_then(|()| save(&json, &path)));
                Ok(())
            }));
            unsafe { core.CallDevToolsProtocolMethod(&HSTRING::from("Page.captureScreenshot"), &HSTRING::from(params.as_str()), &handler) }
        })();
        if let Err(error) = started { fail(Err(error.message())); }
    });
    if let Err(error) = queued {
        if let Some(f) = done.lock().unwrap().take() { f(Err(error.to_string())) }
    }
}

#[cfg(not(windows))]
pub fn region(_window: &tauri::WebviewWindow, _clip: &serde_json::Value, _path: String, done: Done) {
    done(Err("Screenshots are not available on this system yet.".into()));
}

/// Write the PNG the DevTools call returned (base64 in `data`); answers its pixel size.
#[cfg_attr(not(windows), allow(dead_code))]
fn save(json: &str, path: &str) -> Result<(u32, u32), String> {
    use base64::Engine;
    let value: serde_json::Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
    let data = value["data"].as_str().ok_or_else(|| "The screenshot came back empty.".to_string())?;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    let file = std::path::Path::new(path);
    if let Some(parent) = file.parent() { std::fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
    std::fs::write(file, &bytes).map_err(|e| e.to_string())?;
    // A PNG's width and height are the first two numbers of its IHDR chunk.
    let size = |at: usize| bytes.get(at..at + 4).map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]])).unwrap_or(0);
    Ok((size(16), size(20)))
}
