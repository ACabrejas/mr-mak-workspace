"""Prepare 3D models for the shared viewer (workspace/_shared/viewer3d): web copies and thumbnails.

    py scripts/models3d/prepare_models.py <list.json> --out <folder> [--root <folder>]
        [--only id,id] [--force] [--check] [--prune] [--blender <blender.exe>]

<list.json> holds {"models": [{"id": "drone", "file": "art/Drone.fbx", "textures": "art/Textures",
"rotation": [0, 90, 0]}, ...]}. Paths are relative to --root (default: the list's folder);
`textures` is a folder or a list of folders whose images untextured materials take, by Unity
names (_Albedo, _Normal, _MetallicSmoothness, _Emission); `objects` names the meshes to keep when
a file holds more than the model (a .blend with its sculpt and its game mesh); `rotation`
(degrees, three.js axes) turns the thumbnail the way the viewer turns the model.

For each model it writes, into --out:
  <id>.glb   a web copy: Draco-compressed meshes, WebP textures of at most 2048 px. Not made for
             a GLB or glTF of 8 MB or less without a textures folder: the viewer loads the original.
  <id>.webp  a 384 px thumbnail from the angle the viewer opens on, transparent background.
  prepared.json  per model: the files, triangles, vertices, texture size, bytes, original bytes.

Blender (4.2 or later) does the work in the background: --blender, MRMAK_BLENDER, `blender` on
the PATH, or the usual install folders. A model is redone only when its file, its textures or
its settings changed (or with --force). --check lists what would be done and exits 1 if anything
is pending; --prune deletes the outputs of models no longer in the list.
"""
import argparse
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
WORKER = os.path.join(HERE, 'blender_web_model.py')
PIPELINE = 'models3d-1'  # change to redo every model after a change in the Blender side
KEEP_LIMIT = 8 * 1024 * 1024
BATCH = 10
ID = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$')


def find_blender(given):
    for candidate in (given, os.environ.get('MRMAK_BLENDER'), shutil.which('blender')):
        if candidate and os.path.isfile(candidate):
            return candidate
    patterns = [r'C:\Program Files\Blender Foundation\Blender *\blender.exe',
                '/Applications/Blender.app/Contents/MacOS/Blender', '/usr/bin/blender', '/snap/bin/blender']
    found = [p for pattern in patterns for p in glob.glob(pattern)]

    def version(path):
        m = re.search(r'Blender (\d+)\.(\d+)', path)
        return (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    return max(found, key=version) if found else None


def folders_of(value, root):
    items = value if isinstance(value, list) else [value] if value else []
    return [os.path.normpath(os.path.join(root, f)) for f in items]


def signature(model, file, textures):
    h = hashlib.sha1(PIPELINE.encode())
    st = os.stat(file)
    h.update(f'{file}|{st.st_size}|{st.st_mtime_ns}|{model.get("rotation")}|{model.get("keep")}|{model.get("objects")}'.encode())
    for folder in textures:
        if os.path.isdir(folder):
            for name in sorted(os.listdir(folder)):
                s = os.stat(os.path.join(folder, name))
                h.update(f'{folder}|{name}|{s.st_size}|{s.st_mtime_ns}'.encode())
    return h.hexdigest()[:16]


def plan(models, root, out, state, force, only):
    todo, problems = [], []
    for model in models:
        mid = model.get('id', '')
        if not ID.match(mid):
            problems.append(f'{mid or "(no id)"}: the id may hold letters, digits, dot, dash and underscore only')
            continue
        if only and mid not in only:
            continue
        file = os.path.normpath(os.path.join(root, model.get('file', '')))
        if not os.path.isfile(file):
            problems.append(f'{mid}: no file {model.get("file")}')
            continue
        textures = folders_of(model.get('textures'), root)
        missing = [f for f in textures if not os.path.isdir(f)]
        if missing:
            problems.append(f'{mid}: no textures folder {missing[0]}')
            continue
        sig = signature(model, file, textures)
        ext = os.path.splitext(file)[1].lower()
        keep = model.get('keep', ext in ('.glb', '.gltf') and not textures and os.path.getsize(file) <= KEEP_LIMIT)
        web = None if keep else os.path.join(out, f'{mid}.glb')
        thumb = os.path.join(out, f'{mid}.webp')
        done = state.get(mid)
        ready = done and done.get('signature') == sig and os.path.isfile(thumb) and (keep or os.path.isfile(web))
        if ready and not force:
            continue
        todo.append({'id': mid, 'file': file, 'textures': textures, 'rotation': model.get('rotation'), 'objects': model.get('objects'),
                     'web': web, 'thumb': thumb, 'signature': sig, 'originalBytes': os.path.getsize(file)})
    return todo, problems


def blender_batch(blender, batch):
    """Run one Blender for a batch; returns ({id: result}, the end of Blender's output)."""
    results = {}
    with tempfile.TemporaryDirectory() as tmp:
        job_file = os.path.join(tmp, 'jobs.json')
        result_file = os.path.join(tmp, 'results.jsonl')
        with open(job_file, 'w', encoding='utf-8') as fh:
            json.dump(batch, fh)
        proc = subprocess.run([blender, '-b', '--factory-startup', '--python', WORKER, '--', job_file, result_file],
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8', errors='replace')
        if os.path.isfile(result_file):
            with open(result_file, encoding='utf-8') as fh:
                for line in fh:
                    if line.strip():
                        r = json.loads(line)
                        results[r['id']] = r
    tail = '\n'.join(proc.stdout.strip().splitlines()[-8:])
    return results, f'Blender stopped (exit {proc.returncode}) while preparing it. Its last lines:\n{tail}'


def run_blender(blender, jobs, out):
    results = {}
    for start in range(0, len(jobs), BATCH):
        batch = jobs[start:start + BATCH]
        print(f'Blender: models {start + 1}-{start + len(batch)} of {len(jobs)}', flush=True)
        found, _ = blender_batch(blender, batch)
        results.update(found)
        # A crash ends the batch: try each model it left on its own, so one bad file fails alone.
        for job in batch:
            if job['id'] not in results:
                found, why = blender_batch(blender, [job])
                results[job['id']] = found.get(job['id']) or {'id': job['id'], 'ok': False, 'error': why}
        for job in batch:
            r = results[job['id']]
            print(f"  {job['id']}: " + (f"{r.get('triangles', 0):,} triangles, {r.get('seconds')} s" if r['ok'] else r['error']), flush=True)
    return results


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('list')
    parser.add_argument('--out', required=True)
    parser.add_argument('--root')
    parser.add_argument('--only', default='')
    parser.add_argument('--force', action='store_true')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--prune', action='store_true')
    parser.add_argument('--blender')
    args = parser.parse_args(argv)
    sys.stdout.reconfigure(errors='replace')  # Blender's messages may not fit the console's code page
    with open(args.list, encoding='utf-8') as fh:
        models = json.load(fh).get('models', [])
    root = os.path.abspath(args.root or os.path.dirname(os.path.abspath(args.list)))
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)
    state_file = os.path.join(out, 'prepared.json')
    state = {}
    if os.path.isfile(state_file):
        with open(state_file, encoding='utf-8') as fh:
            state = json.load(fh)
    only = {s for s in args.only.split(',') if s}
    todo, problems = plan(models, root, out, state, args.force, only)
    for p in problems:
        print('problem:', p)
    ids = {m.get('id') for m in models}
    stale = sorted(set(state) - ids)
    if args.check:
        for job in todo:
            print('to prepare:', job['id'])
        if stale:
            print('no longer listed:', ', '.join(stale))
        return 1 if todo or problems else 0
    if args.prune:
        for mid in stale:
            for ext in ('.glb', '.webp'):
                path = os.path.join(out, mid + ext)
                if os.path.isfile(path):
                    os.remove(path)
            state.pop(mid, None)
    if todo:
        blender = find_blender(args.blender)
        if not blender:
            print('Blender was not found: install Blender 4.2 or later, or pass --blender / set MRMAK_BLENDER.')
            return 2
        results = run_blender(blender, todo, out)
        for job in todo:
            r = results[job['id']]
            if not r['ok']:
                problems.append(f"{job['id']}: {r['error'].splitlines()[0]}")
                continue
            state[job['id']] = {
                'signature': job['signature'],
                'web': os.path.basename(job['web']) if job['web'] else None,
                'thumb': os.path.basename(job['thumb']),
                'triangles': r.get('triangles'), 'vertices': r.get('vertices'), 'textureSize': r.get('textureSize'),
                'bytes': r.get('bytes') or job['originalBytes'], 'originalBytes': job['originalBytes'],
                'texturedMaterials': r.get('texturedMaterials', 0),
            }
        with open(state_file, 'w', encoding='utf-8', newline='\n') as fh:
            json.dump(dict(sorted(state.items())), fh, indent=1)
    print(f'{len(todo)} prepared, {len(models) - len(todo)} unchanged, {len(problems)} problem(s)'
          + (f'; no longer listed: {", ".join(stale)}' if stale and not args.prune else ''))
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
