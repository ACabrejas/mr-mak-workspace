import { randomUUID } from 'node:crypto';

// Screenshots of part of a desktop window, taken by the native shell
// (src-tauri/src/capture.rs) because only it can read the web view's pixels,
// cross-origin report frames included. The service sends a `capture` line and
// the shell answers with `capture-result`; a shell without capture never
// answers, so every request times out instead of waiting forever.
export class NativeCapture {
  constructor(native) {
    this.native = native;
    this.pending = new Map();
  }

  /** `clip` is in CSS pixels of the window's page: {x, y, width, height}. */
  capture({ window = 'workspace', clip, file, timeout = 10000 }) {
    const requestId = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(requestId); reject(new Error('The screenshot timed out.')); }, timeout);
      this.pending.set(requestId, { resolve, reject, timer, file });
      this.native({ type: 'capture', window, requestId, path: file, clip });
    });
  }

  /** Returns true when the event was a capture answer. */
  receive(event) {
    if (event?.type !== 'capture-result') return false;
    const job = this.pending.get(event.requestId);
    if (!job) return true;
    this.pending.delete(event.requestId);
    clearTimeout(job.timer);
    if (event.ok) job.resolve({ file: job.file, width: event.width, height: event.height });
    else job.reject(new Error(event.error || 'The screenshot failed.'));
    return true;
  }

  close() {
    for (const job of this.pending.values()) { clearTimeout(job.timer); job.reject(new Error('The service is closing.')); }
    this.pending.clear();
  }
}
