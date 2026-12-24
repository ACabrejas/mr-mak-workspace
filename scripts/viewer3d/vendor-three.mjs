// Copy the parts of three.js the shared 3D viewer needs into workspace/_shared/viewer3d/three/.
// The version and checksum are the ones package-lock.json pins for the app, so the viewer on
// report pages runs the same three.js as the app's own 3D tab. No npm install is needed: the
// package is downloaded, checked against the lockfile's sha512, unpacked here and its bare
// `three` imports are rewritten to relative paths, so pages need no import map.
//
//   node scripts/viewer3d/vendor-three.mjs
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(repo, 'workspace', '_shared', 'viewer3d', 'three');
const FILES = [
  'LICENSE',
  'build/three.module.min.js',
  'build/three.core.min.js',
  'examples/jsm/loaders/GLTFLoader.js',
  'examples/jsm/loaders/DRACOLoader.js',
  'examples/jsm/utils/BufferGeometryUtils.js',
  'examples/jsm/utils/SkeletonUtils.js',
  'examples/jsm/libs/meshopt_decoder.module.js',
  'examples/jsm/controls/OrbitControls.js',
  'examples/jsm/environments/RoomEnvironment.js',
  'examples/jsm/libs/draco/gltf/draco_decoder.js',
  'examples/jsm/libs/draco/gltf/draco_decoder.wasm',
  'examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js',
];

const lock = JSON.parse(await readFile(path.join(repo, 'package-lock.json'), 'utf8'));
const pinned = lock.packages?.['node_modules/three'];
if (!pinned?.resolved || !pinned.integrity?.startsWith('sha512-')) throw new Error('package-lock.json pins no three.js tarball');
const response = await fetch(pinned.resolved);
if (!response.ok) throw new Error(`Download failed: ${response.status} ${pinned.resolved}`);
const tarball = Buffer.from(await response.arrayBuffer());
const digest = 'sha512-' + createHash('sha512').update(tarball).digest('base64');
if (digest !== pinned.integrity) throw new Error(`Checksum mismatch for ${pinned.resolved}`);

// A minimal tar reader: npm tarballs are ustar, with pax headers for long names.
const files = new Map();
const tar = gunzipSync(tarball);
let longName = null;
for (let at = 0; at + 512 <= tar.length;) {
  const header = tar.subarray(at, at + 512);
  if (header.every(byte => byte === 0)) break;
  const text = (start, length) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '');
  const size = parseInt(text(124, 12).trim() || '0', 8);
  const type = text(156, 1);
  const prefix = text(345, 155);
  const body = tar.subarray(at + 512, at + 512 + size);
  let name = longName || (prefix ? `${prefix}/${text(0, 100)}` : text(0, 100));
  longName = null;
  if (type === 'x') {
    const match = /\d+ path=([^\n]+)\n/.exec(body.toString('utf8'));
    if (match) longName = match[1];
  } else if (type === '0' || type === '') {
    files.set(name.replace(/^package\//, ''), body);
  }
  at += 512 + Math.ceil(size / 512) * 512;
}

// Empty the folder rather than delete it: a shell sitting in it would lock it on Windows.
await mkdir(out, { recursive: true });
for (const entry of await readdir(out)) await rm(path.join(out, entry), { recursive: true, force: true });
for (const rel of FILES) {
  let data = files.get(rel);
  if (!data) throw new Error(`three@${pinned.version} has no ${rel}`);
  if (rel.endsWith('.js') && !rel.startsWith('build/')) {
    const target = path.posix.relative(path.posix.dirname(rel), 'build/three.module.min.js');
    data = Buffer.from(data.toString('utf8').replace(/from\s+(['"])three\1/g, `from '${target}'`));
  }
  const file = path.join(out, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
}
await writeFile(path.join(out, 'VERSION'), `three ${pinned.version}\n${pinned.resolved}\n${pinned.integrity}\n`);
console.log(`three ${pinned.version}: ${FILES.length} files in ${path.relative(repo, out)}`);
