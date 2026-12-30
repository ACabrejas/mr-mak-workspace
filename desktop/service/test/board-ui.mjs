import { mkdir, mkdtemp, writeFile, symlink, unlink } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { launchBrowser, desktopAuth } from './browser.mjs';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const runtime = path.resolve(process.argv[2] || '.cache/desktop-runtime');
const { createService } = await import(pathToFileURL(path.join(runtime, 'service/server.mjs')));
const repo = await mkdtemp(path.join(root, '.cache/board-ui-'));
const link = path.join(repo, '.cache/msgboard/venv');
await mkdir(path.dirname(link), { recursive: true });
await symlink(path.join(root, '.cache/msgboard/venv'), link, 'junction');
await mkdir(path.join(repo, 'workspace'));
await writeFile(path.join(repo, 'workspace/workspace.json'), '{"entities":[]}');
const chats = ['Studio', 'Studio', 'Other'].map((group, i) => ({
  id: crypto.randomUUID(), name: 'Chat ' + i, group, tabOrder: i, cwd: repo, agent: i ? 'antigravity' : 'codex',
  open: true, status: 'stopped', cols: 80, rows: 24, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
}));
await mkdir(path.join(repo, '.mrmak'));
await writeFile(path.join(repo, '.mrmak/sessions.json'), JSON.stringify(chats));
let service, browser;
try {
  service = await createService({ repo, uiDir: path.join(runtime, 'ui'), mcpOptions: { home: repo, env: {} }, routineOptions: { start: false } });
  // Intercept the exact PTY boundary. No CLI process, subscription or live session.
  const pty = createRequire(path.join(runtime, 'service/server.mjs'))('node-pty');
  const original = pty.spawn;
  let env;
  async function checkEnvironment(enabled) {
    pty.spawn = (_file, _args, options) => { env = options.env; throw new Error('test PTY'); };
    try {
      await assert.rejects(service.sessions.launch(service.sessions.get(chats[1].id)), /test PTY/);
      assert.ok(env.MRMAK_GEMINI_GRANT && env.MRMAK_CODEX_GRANT);
      assert.notEqual(env.MRMAK_GEMINI_CLI, env.MRMAK_CODEX_CLI);
      assert.notEqual(env.MRMAK_GEMINI_GRANT, env.MRMAK_CODEX_GRANT);
      if (enabled) assert.ok(env.MSGBOARD_URL && env.MSGBOARD_TOKEN && env.MSGBOARD_HANDLE === 'chat-1' && env.MSGBOARD_INSTRUCTIONS);
      else assert.ok(!Object.keys(env).some(key => key.startsWith('MSGBOARD_')));
    } finally { pty.spawn = original; }
  }
  await checkEnvironment(false);
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await desktopAuth(context, service.urls.workspace);
  for (const surface of ['chats', 'workspace']) {
    const page = await context.newPage();
    const themeKey = surface === 'chats' ? 'chatTheme' : 'workspaceTheme';
    const setTheme = async value => {
      const response = await fetch(service.origin + '/api/settings', {
        method: 'POST', headers: { Authorization: 'Bearer ' + service.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ [themeKey]: value }),
      });
      assert.equal(response.status, 200);
    };
    const initial = surface === 'chats' ? 'dark' : 'light';
    await setTheme(initial);
    let loads = 0;
    page.on('request', req => { if (new URL(req.url()).pathname === '/embed') loads++; });
    page.on('pageerror', e => console.error(e.message.slice(0, 100)));
    page.on('response', r => { if (r.status() >= 400) console.warn(r.status(), new URL(r.url()).pathname); });
    await page.goto(service.urls[surface]);
    if (surface === 'chats') {
      const toggle = page.getByRole('button', { name: 'Board tab for Studio' });
      const chip = page.locator('[data-chat-group="Studio"] .chat-group-chip');
      await expect(page.locator('.mb-cards')).toHaveCount(2);
      await expect(page.locator('.mb-entry')).toHaveCount(0);
      await chip.click();
      await toggle.click();
      await expect(chip).toHaveAttribute('aria-expanded', 'false');
      const settings = page.locator('.mb-popover:visible');
      await expect(settings.getByLabel('Disabled')).toBeChecked();
      await settings.getByLabel('Manual').check();
      await settings.getByLabel('Show Board tab').check();
      await settings.locator('.mb-apply').click();
      await expect(toggle).toHaveAttribute('data-mode', 'manual');
      await checkEnvironment(true);
      await expect(page.locator('.mb-entry')).toHaveCount(1);
      await settings.getByLabel('Show Board tab').uncheck();
      await settings.locator('.mb-apply').click();
      await expect(page.locator('.mb-entry')).toHaveCount(0);
      await settings.getByLabel('Autonomous').check();
      await settings.getByLabel('Show Board tab').check();
      await settings.getByLabel('Wakeup limit').fill('50');
      await settings.getByLabel('Cooldown (seconds)').fill('10');
      await settings.getByLabel('Concurrent agents').fill('5');
      await settings.locator('.mb-apply').click();
      await expect(toggle).toHaveAttribute('data-mode', 'autonomous', { timeout: 15000 });
      await expect(settings.locator('.mb-usage')).toContainText('0 / 50 wakeups');
      await settings.getByLabel('Wakeup limit').fill('');
      await settings.locator('.mb-apply').click();
      await expect(settings.locator('.mb-usage')).toContainText('0 / Unlimited wakeups');
      await expect(page.locator('.mb-cards[data-mode=disabled]')).toHaveCount(1);
      await page.reload();
      await expect(toggle).toHaveAttribute('data-mode', 'autonomous');
    }
    const entry = page.locator(surface === 'chats' ? '.mb-entry' : '.mb-rail');
    await expect(entry.first()).toBeVisible({ timeout: 10000 });
    await entry.first().click();
    await expect(page.locator('.mb-frame iframe')).toBeVisible({ timeout: 15000 });
    const frame = page.frameLocator('.mb-frame iframe');
    await expect(frame.locator('body')).toContainText('general', { timeout: 15000 });
    await expect(page.locator('.mb-frame .mb-message')).toHaveCount(0);
    const rootElement = frame.locator('html');
    const checkPalette = async (scheme, accent) => {
      await expect(rootElement).toHaveAttribute('data-mak-theme', scheme);
      await expect(rootElement).toHaveAttribute('data-scheme', scheme);
      await expect.poll(() => rootElement.evaluate(el => el.style.getPropertyValue('--mak-accent').trim())).toBe(accent);
      await expect.poll(() => rootElement.evaluate(el => el.ownerDocument.fonts.check('13px Inter') &&
        Array.from(el.ownerDocument.fonts).some(f => f.family.includes('Inter') && f.status === 'loaded'))).toBe(true);
    };
    await checkPalette(initial, initial === 'dark' ? '#f0a0b0' : '#98445e');
    const field = frame.locator('.cbox textarea:visible').first();
    await field.fill('Keep this draft when changing palettes');
    for (const [palette, scheme, accent] of [['forest', 'dark', '#b9cf96'], ['light', 'light', '#98445e'], ['dark', 'dark', '#f0a0b0']]) {
      await setTheme(palette);
      await checkPalette(scheme, accent);
      await expect(field).toHaveValue('Keep this draft when changing palettes');
      if (process.env.MRMAK_BOARD_PREVIEWS) {
        await page.screenshot({ path: path.join(process.env.MRMAK_BOARD_PREVIEWS, surface + '-' + palette + '.png') });
      }
    }
    await setTheme('system');
    await page.emulateMedia({ colorScheme: 'light' });
    await checkPalette('light', '#98445e');
    await page.emulateMedia({ colorScheme: 'dark' });
    await checkPalette('dark', '#f0a0b0');
    await page.setViewportSize({ width: 690, height: 660 });
    await expect(frame.locator('#menu')).toBeVisible();
    await expect.poll(() => frame.locator('#app > aside').evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
    await expect(field).toBeVisible();
    await expect(field).toHaveValue('Keep this draft when changing palettes');
    if (surface === 'workspace') {
      const dock = await page.locator('.voice-dock .voice-controls').boundingBox();
      const title = await page.locator('.mb-title strong').boundingBox();
      assert.ok(dock && title && dock.x + dock.width <= title.x && dock.y < 42);
    }
    if (process.env.MRMAK_BOARD_PREVIEWS) {
      await page.screenshot({ path: path.join(process.env.MRMAK_BOARD_PREVIEWS, surface + '-compact.png') });
    }
    await page.setViewportSize({ width: 1280, height: 860 });
    assert.equal(loads, 1, 'theme changes must preserve the authenticated document');
    await field.fill('');
    if (surface === 'chats') {
      await field.fill('**Review request**\n\n@chat-1 Please check the source list and flag any missing dates.');
      await field.press('Enter');
      await expect.poll(async () => {
        const response = await fetch(service.origin + '/api/boards', { headers: { Authorization: 'Bearer ' + service.token } });
        return (await response.json()).groups.find(g => g.name === 'Studio').pending;
      }, { timeout: 12000 }).toBe(1);
    } else {
      // The offline renderer uses b, while full Markdown uses strong.
      await expect(frame.locator('.msg .body :is(b, strong)').first()).toHaveText('Review request');
    }
    await page.getByText('Agents & settings').click();
    await expect(page.locator('.mb-settings')).toBeVisible();
    await expect(page.locator('.mb-panel .mb-toggle')).toContainText('Pause all');
    await page.locator('.mb-panel .mb-toggle').click();
    await expect(page.locator('.mb-panel .mb-toggle')).toContainText('Resume all');
    await page.locator('.mb-panel .mb-toggle').click();
    await expect(page.locator('.mb-panel .mb-toggle')).toContainText('Pause all');
    const project = page.locator('.mb-controls .mb-project-toggle');
    await project.click();
    await expect(project).toContainText('Resume project');
    await project.click();
    await expect(project).toContainText('Pause project');
    await expect(page.locator('.mb-meter')).toContainText('0 / Unlimited');
    await expect(page.locator('.mb-settings').getByLabel('Wakeup limit')).toHaveValue('');
    await expect(page.locator('.mb-settings').getByLabel('Concurrent agents')).toHaveValue('5');
    console.log(surface, 'authenticated and rendered, control bar verified');
    await page.close();
  }
} finally {
  await browser?.close();
  await service?.close();
  await unlink(link);
}
