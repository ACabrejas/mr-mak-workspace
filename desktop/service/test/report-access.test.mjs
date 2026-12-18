import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, realpath, utimes } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createService } from '../server.mjs';

test('a card names the project folders its report shows files from, and nothing else opens', async () => {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), 'mrmak-report-access-')));
  const repo = path.join(base, 'repo'), outside = path.join(base, 'downloads');
  for (const folder of ['workspace/wiki', 'workspace/plain', 'workspace/other', 'workspace/_shared/viewer3d', 'projects/demo/art', 'projects/demo/.private', 'projects/demo/node_modules', 'projects/other', 'context', 'ui']) await mkdir(path.join(repo, folder), { recursive: true });
  await mkdir(outside);
  await writeFile(path.join(repo, 'ui/index.html'), '<html>Fixture</html>');
  await writeFile(path.join(repo, 'workspace/workspace.json'), '{"entities":[]}');
  for (const card of ['wiki', 'plain']) await writeFile(path.join(repo, `workspace/${card}/index.html`), '<!doctype html><html><head></head><body>Report</body></html>');
  await writeFile(path.join(repo, 'workspace/other/data.json'), 'other-data');
  await writeFile(path.join(repo, 'workspace/_shared/viewer3d/viewer3d.js'), 'export {}');
  await writeFile(path.join(repo, 'projects/demo/art/lantern map.png'), 'picture');
  await writeFile(path.join(repo, 'projects/demo/art/harbor.glb'), 'model');
  await writeFile(path.join(repo, 'projects/demo/page.html'), '<html>Project page</html>');
  await writeFile(path.join(repo, 'projects/demo/.private/key.txt'), 'secret');
  await writeFile(path.join(repo, 'projects/demo/node_modules/package.js'), 'code');
  await writeFile(path.join(repo, 'projects/other/notes.md'), 'other project');
  await writeFile(path.join(repo, 'context/goals.md'), 'private-context');
  await writeFile(path.join(outside, 'secret.txt'), 'outside');
  await symlink(outside, path.join(repo, 'projects/linked'), process.platform === 'win32' ? 'junction' : 'dir');
  const access = path.join(repo, 'workspace/wiki/report-access.json');
  await writeFile(access, JSON.stringify({ read: ['projects/demo', 'projects/linked/', '../downloads/', 'workspace/other/', 'projects/demo/../../context/', '.git/', 'C:/Windows/', '', '/', 42] }));
  const service = await createService({ repo, uiDir: path.join(repo, 'ui') });
  try {
    const { files } = service;
    const open = async relative => {
      const first = await fetch(files.url(path.join(repo, relative)), { redirect: 'manual' });
      const location = new URL(first.headers.get('location'), files.origin);
      return { origin: location.origin, token: location.pathname.split('/')[2], response: await fetch(location) };
    };
    const wiki = await open('workspace/wiki/index.html'), plain = await open('workspace/plain/index.html');
    const status = async (report, relative) => (await fetch(`${report.origin}/view/${report.token}/${relative}`)).status;

    // The named folder serves the files the report shows; its policy lets the page load them.
    assert.equal(await status(wiki, 'projects/demo/art/lantern%20map.png'), 200);
    assert.equal(await status(wiki, 'projects/demo/art/harbor.glb'), 200);
    const policy = wiki.response.headers.get('content-security-policy'), read = `${wiki.origin}/view/${wiki.token}/projects/demo/`;
    for (const directive of ['img-src', 'media-src', 'connect-src']) assert.match(policy, new RegExp(`${directive} [^;]*${read.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}[ ;]`), directive);
    for (const directive of ['script-src', 'style-src', 'font-src', 'frame-src']) assert.doesNotMatch(policy, new RegExp(`${directive} [^;]*projects/demo/`), directive);
    // Never its pages, hidden or private parts, nor anything the file names wrongly.
    for (const relative of ['projects/demo/page.html', 'projects/demo/.private/key.txt', 'projects/demo/node_modules/package.js', 'projects/other/notes.md', 'projects/linked/secret.txt', 'context/goals.md', 'workspace/other/data.json', 'projects/demo/art/../../../context/goals.md']) {
      assert.equal(await status(wiki, relative), 403, relative);
    }
    assert.doesNotMatch(policy, /\/view\/[^/ ]+\/(context|\.\.|workspace\/other|\.git|C:)/);
    // A card without the file keeps its own folder only; every report gets the shared 3D viewer.
    assert.equal(await status(plain, 'projects/demo/art/harbor.glb'), 403);
    assert.doesNotMatch(plain.response.headers.get('content-security-policy'), /projects/);
    assert.equal(await status(plain, 'workspace/_shared/viewer3d/viewer3d.js'), 200);

    // A change to the file counts at once.
    await writeFile(access, JSON.stringify({ read: [] }));
    const later = new Date(Date.now() + 5000); await utimes(access, later, later);
    assert.equal(await status(wiki, 'projects/demo/art/harbor.glb'), 403);
  } finally { await service.close(); }
});
