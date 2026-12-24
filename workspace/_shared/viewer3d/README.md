# Shared 3D model viewer

A model shelf for any Workspace report page: one 3D view with the models below it as
thumbnails, in groups if you like. The first model shows as soon as the shelf is on screen;
a click on a thumbnail shows another. The view turns, moves and zooms with the mouse or a
finger. It has four looks (textured, clay, wireframe, normals), a spin, a side-by-side
compare with the cameras moving together, a full-window mode (Esc leaves) and a download
link to each original. It works offline: three.js is in `three/`.

The app's own **3D comparison tab** (`viewer: "compare3d"` on a card step) is a different
tool, for comparing generator outputs side by side in the desktop app. Use this shelf when
models belong inside a page: an asset sheet, a wiki, a gallery report.

## Put a shelf on a page

From a card folder (`workspace/<card>/page.html`):

```html
<link rel="stylesheet" href="../_shared/viewer3d/viewer3d.css">
<script type="module" src="../_shared/viewer3d/viewer3d.js"></script>

<div data-model-shelf><script type="application/json">
{"title": "Models", "groups": [
  {"title": "Drone", "models": [
    {"label": "Drone", "stage": "game", "url": "models/drone.glb", "thumb": "models/drone.webp"},
    {"label": "Drone", "stage": "source", "url": "models/drone-high.glb", "thumb": "models/drone-high.webp"}
  ]}
]}
</script></div>
```

Or keep the list in a file: `<div data-model-shelf data-src="models/shelf.json"></div>`
(paths inside are then relative to that file). Shelves added later, by a script, mount by
themselves; a classic script can also call `window.viewer3d.mount(element, data)`.

| Shelf field | Meaning |
| --- | --- |
| `title` | Heading; `""` for none. Default "Models". |
| `groups` | `[{title, path?, href?, attrs?, models}]`. `href` and `attrs` (only `data-*` names) make the title a link. Or give `models` alone, without groups. |
| `start` | The id of the model to open on. Default: the first. |
| `mode` | The look to open on: `pbr` (textured), `solid` (clay), `wire`, `normals`. |
| `spin` | Start spinning (default `true`). |
| `filter` | Show a search box, plus a button per stage. |
| `layout` | `"catalog"`: on a wide screen the view stays in sight beside the list. `"strip"`: the groups sit side by side in one strip that scrolls sideways, so many models take one row of the page. |

| Model field | Meaning |
| --- | --- |
| `url` | The GLB or glTF to show (required). |
| `label`, `stage`, `note` | Shown under the view. `stage` is free text; `game`, `source`, `lod` and `earlier` have colours. |
| `thumb` | The thumbnail image. |
| `original` | The file the download link gives (default: `url`). |
| `rotation` | `[x, y, z]` degrees, for a model that faces the wrong way. |
| `stats` | `{triangles, bytes, originalBytes, textureSize}`, shown before the model loads. |

The view shows only GLB and glTF. A model is scaled to fit and centred, so different export
scales compare fairly. A Tripo GLB that declares its quads (`FB_ngon_encoding`) shows a quad
wireframe.

## Prepare FBX, OBJ and .blend files, large GLBs and thumbnails

`scripts/models3d/prepare_models.py` uses Blender (4.2 or later) in the background:

```sh
py scripts/models3d/prepare_models.py <list.json> --out <folder> [--root <folder>]
```

`<list.json>` holds `{"models": [{"id": "drone", "file": "art/Drone.fbx", "textures": "art/Textures"}]}`.
For each model it writes `<id>.webp` (a 384 px thumbnail from the angle the view opens on)
and, unless the file is a GLB or glTF of 8 MB or less, `<id>.glb`: a web copy with
Draco-compressed meshes and WebP textures of at most 2048 px. A 40 MB Tripo high-poly model
becomes about 4 MB. `prepared.json` records each model's files and numbers for the shelf's
`stats`. Optional fields per model:

- `textures`: a folder (or list) whose images untextured materials take, by Unity names:
  `_Albedo` or `_BaseColor`, `_Normal`, `_MetallicSmoothness` or `_Metallic`, `_Roughness`,
  `_Emission`. FBX files from a Unity project usually need it.
- `objects`: the meshes to keep when a file holds more than the model, such as a .blend with
  its sculpt and its game mesh.
- `rotation`: as in the shelf, so the thumbnail faces the same way.

Only changed models are redone. `--check` lists what is pending; `--force` redoes everything.
Keep the output folder out of Git and rebuild it with the command; Blender finds itself
through `--blender`, `MRMAK_BLENDER`, the PATH or the usual install folders.

## Files

| File | What it is |
| --- | --- |
| `viewer3d.js` | The shelf (small; loads the view on demand). |
| `viewer3d-core.js` | The 3D view, ported from the app's `src/lib/three/viewer.ts`. |
| `viewer3d.css` | Styles, on the report theme's `--mak-*` colours. |
| `three/` | three.js, the version `package-lock.json` pins, copied by `node scripts/viewer3d/vendor-three.mjs` (MIT, see `three/LICENSE`). |

Pages on the phone through the app's mobile view can load only their own card folder, so
the shelf needs a desktop browser or a server that serves the Workspace's `_shared` folder.
