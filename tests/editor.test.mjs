import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportKey } from '../.agents/skills/create-video/scripts/edits.mjs';
import { workspace } from '../.agents/skills/create-video/scripts/workspace.mjs';
import { openStore } from '../.agents/skills/create-video/scripts/store.mjs';

// Exercise the real player, canvas, uploads and CLI in an isolated Chrome profile.
const enabled = process.env.STUDIO_BROWSER_TESTS === '1';
const scripts = fileURLToPath(new URL('../.agents/skills/create-video/scripts/', import.meta.url));
async function fixtures(t) {
  const root = mkdtempSync(join(tmpdir(), 'editor-browser-'));
  let server;
  t.after(async () => {
    if (server && server.exitCode == null && server.signalCode == null) {
      const done = once(server, 'exit');
      server.kill();
      await done;
    }
    rmSync(root, { recursive: true, force: true });
  });
  const cli = (command, data) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [
          join(scripts, 'studio.mjs'),
          ...command.split(' '),
          '--root',
          root,
          ...(data ? ['--input', '-'] : []),
        ],
        { input: JSON.stringify(data), encoding: 'utf8' },
      ),
    );
  const python = process.env.CREATE_VIDEO_PYTHON || 'python3';
  const ffmpeg = execFileSync(python, ['-c', 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())'], {
    encoding: 'utf8',
  }).trim();
  cli('setup');
  const { slug } = cli('start', { topic: 'Review test', mode: 'approval', seconds: 6 });
  const db = await openStore(workspace(root));
  const keys = {};
  try {
    for (const [id, size] of [
      ['portrait', '180x320'],
      ['landscape', '320x180'],
    ]) {
      const folder = 'output/' + id;
      mkdirSync(join(root, folder));
      execFileSync(ffmpeg, [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=s=' + size + ':r=25:d=6',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        join(root, folder, 'Movie.mp4'),
      ]);
      db.finish(slug, id, folder, null);
      keys[id] = exportKey(slug, db.get('SELECT * FROM artifacts WHERE slug=? AND revision=?', slug, id));
    }
  } finally {
    db.close();
  }
  server = spawn(process.execPath, [join(scripts, 'dashboard.mjs'), '--root', root, '--port', '0'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const url = String((await once(server.stdout, 'data'))[0]).trim();
  return { cli, root, keys, editor: (id) => url + '#editor/' + slug + '/' + keys[id] };
}

test('direct video annotations', { skip: !enabled }, async (t) => {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const { cli, root, keys, editor } = await fixtures(t);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const errors = [];
  async function open(id, opts = {}) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      permissions: ['clipboard-write', 'clipboard-read'],
      ...opts,
    });
    page.on('pageerror', (e) => errors.push(e));
    page.setDefaultTimeout(6000);
    await page.goto(editor(id));
    await page.locator('.ed.ready').waitFor();
    await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
    return page;
  }
  const at = async (page, x, y) => {
    const frame = await page.locator('.ed-drawing').boundingBox();
    return [frame.x + x * frame.width, frame.y + y * frame.height];
  };
  async function draw(page) {
    await page.mouse.move(...(await at(page, 0.2, 0.25)));
    await page.mouse.down();
    await page.mouse.move(...(await at(page, 0.8, 0.65)), { steps: 15 });
    await page.mouse.up();
  }
  const action = (page, name) => page.getByRole('button', { name, exact: true });
  const copy = async (page) => {
    const response = page.waitForResponse(
      (r) => r.url().endsWith('/api/action') && r.request().method() === 'POST',
    );
    await action(page, 'Copy prompt').click();
    const { id, prompt } = await (await response).json();
    await page.getByText(/Prompt copied/).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), prompt);
    return cli('edits ' + id).sections;
  };

  await t.test(
    'click during playback, draw after typing, save, revisit, cancel, edit and delete',
    async () => {
      const page = await open('portrait');
      const note = page.getByRole('textbox', { name: 'Edit instructions' });
      const click = (name) => action(page, name).click();
      assert.equal(
        await page
          .locator('[data-handle],[data-time],.ed-selection,.ed-mark-tools,[data-editor=preview]')
          .count(),
        0,
      );
      assert.equal(await note.isVisible(), false);
      await page.locator('.ed-monitor').click({ position: { x: 10, y: 10 } });
      assert.equal(await note.isVisible(), false);
      await click('Play');
      await page.waitForFunction(() => document.querySelector('video').currentTime > 0.15);
      await page.mouse.click(...(await at(page, 0.32, 0.56)));
      assert(await page.locator('video').evaluate((v) => v.paused));
      assert(await page.locator('textarea:focus').isVisible());
      const timestamp = await page.locator('.ed-input time').textContent();
      assert.equal(timestamp, await page.locator('[data-position]').textContent());
      assert(await action(page, 'Add note').isDisabled());
      await note.fill('Remove this label.');
      await draw(page);
      assert.equal(await note.inputValue(), 'Remove this label.');
      await page
        .locator('input[type=file]')
        .setInputFiles({ name: 'Brief.txt', mimeType: 'text/plain', buffer: Buffer.from('reference') });
      await page.getByText('Brief.txt').waitFor();
      await click('Add note');
      await page.locator('.ed-ruler').press('Home');
      await draw(page);
      await note.fill('Opening frame');
      await note.press('Control+Enter');
      assert.deepEqual(await page.locator('.ed-item time').allTextContents(), ['00:00.000', timestamp]);
      await page.locator('.ed-item-text').last().click();
      assert.equal(await page.locator('[data-position]').textContent(), timestamp);
      await note.fill('Discard this change.');
      await click('Undo last mark');
      await click('Remove attachment');
      await page.locator('.ed-strip').click();
      assert.equal(await page.locator('[data-position]').textContent(), timestamp);
      await click('Cancel note');
      await click('Edit note 2');
      assert.equal(await note.inputValue(), 'Remove this label.');
      assert(await page.getByText('Brief.txt').isVisible());
      await note.fill('Hide the amount.');
      await page.reload();
      await note.waitFor();
      assert.equal(await note.inputValue(), 'Hide the amount.');
      await click('Save changes');
      const sections = await copy(page);
      assert.equal(sections[0].atMs, 0);
      assert.equal(sections[1].text, 'Hide the amount.');
      assert.equal(sections[1].attachments[0].name, 'Brief.txt');
      const { atMs, regions } = sections[1].mark;
      assert.equal(atMs, sections[1].atMs);
      assert.deepEqual(
        regions.map((r) => r.tool),
        ['point', 'pencil'],
      );
      assert(Math.abs(regions[0].left - 0.32) < 0.01 && Math.abs(regions[0].top - 0.56) < 0.01);
      await click('Edit note 2');
      await click('Undo last mark');
      await click('Delete note 1');
      await click('Save changes');
      const edited = await copy(page);
      assert.equal(edited.length, 1);
      assert.equal(edited[0].mark.regions.length, 1);
      assert.notEqual(edited[0].mark.image.id, sections[1].mark.image.id);
      await click('Delete note 1');
      assert(await action(page, 'Copy prompt').isDisabled());
      await page.reload();
      await page.getByText('No notes yet').waitFor();
      await page.close();
    },
  );

  await t.test('scrubbing never creates a note, including the end of a landscape clip', async () => {
    const page = await open('landscape');
    const note = page.getByRole('textbox');
    const strip = await page.locator('.ed-strip').boundingBox();
    await page.mouse.move(strip.x + 60, strip.y + 10);
    await page.mouse.down();
    await page.mouse.move(strip.x + strip.width + 10, strip.y + 16, { steps: 9 });
    await page.mouse.up();
    assert.equal(await page.locator('[data-position]').textContent(), '00:06.000');
    assert(!(await note.isVisible()));
    await page.locator('.ed-drawing').click();
    await note.fill('End title');
    await action(page, 'Add note').click();
    const [last] = await copy(page);
    assert.equal(last.atMs, 5999);
    assert.equal(last.mark.atMs, 5999);
    await page.locator('.ed-ruler').press('Home');
    await action(page, 'Full screen').click();
    await page.locator('.ed-player:fullscreen').waitFor();
    await draw(page);
    await note.fill('First title');
    await action(page, 'Add note').click();
    await action(page, 'Full screen').click();
    await page.locator('.ed-player:fullscreen').waitFor({ state: 'hidden' });
    assert.deepEqual(await page.locator('.ed-item time').allTextContents(), ['00:00.000', '00:05.999']);
    await page.close();
  });

  await t.test('tap on a phone, rotate, keep several notes at a single time, switch exports', async () => {
    const page = await open('portrait', {
      viewport: { width: 375, height: 812 },
      hasTouch: true,
      isMobile: true,
    });
    const frame = page.locator('.ed-drawing');
    for (const text of ['Caption', 'Logo']) {
      await frame.tap();
      await page.getByRole('textbox').fill(text);
      await action(page, 'Add note').tap();
    }
    await page.setViewportSize({ width: 812, height: 375 });
    await action(page, 'Edit note 1').tap();
    assert.equal(await page.getByRole('textbox').inputValue(), 'Caption');
    await action(page, 'Cancel note').tap();
    assert.deepEqual(await page.locator('.ed-item-text').allTextContents(), ['Caption', 'Logo']);
    await page.goto(editor('landscape'));
    await page.getByText('No notes yet').waitFor();
    await page.goto(editor('portrait'));
    await page.getByText('Caption', { exact: true }).waitFor();
    assert.equal(await page.locator('.ed-item').count(), 2);
    await page.close();
  });

  await t.test('time-only notes, failed attachment and retry after a frame upload fails', async () => {
    const page = await open('portrait');
    const canvas = page.locator('.ed-drawing');
    const note = page.getByRole('textbox');
    await canvas.press('ArrowRight');
    await canvas.press('Enter');
    assert.equal(await page.locator('.ed-input time').textContent(), '00:00.100');
    await note.fill('Fix <title> & fade.');
    await action(page, 'Add note').click();
    await canvas.click();
    await note.fill('Remove the icon.');
    await page.locator('input[type=file]').setInputFiles({
      name: 'Empty.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.alloc(0),
    });
    await page.getByText(/Choose a file up to/).waitFor();
    assert.equal(await note.inputValue(), 'Remove the icon.');
    await action(page, 'Add note').click();
    await page.route(
      '**/api/edit-attachment',
      (route) =>
        route.fulfill({
          status: 400,
          json: { error: 'Upload interrupted.' },
        }),
      { times: 1 },
    );
    await action(page, 'Copy prompt').click();
    await page.getByText('Upload interrupted.').waitFor();
    assert.deepEqual(await page.locator('.ed-item-text').allTextContents(), [
      'Fix <title> & fade.',
      'Remove the icon.',
    ]);
    const sections = await copy(page);
    assert.equal(sections[0].mark, undefined);
    assert.equal(sections[1].mark.atMs, 100);
    await page.close();
  });

  await t.test('older marked and unmarked notes survive without bringing back time controls', async () => {
    const page = await open('portrait');
    const plain = { startMs: 1400, endMs: 2000, text: 'Original note', attachments: [] };
    const boxed = {
      ...plain,
      startMs: 800,
      text: 'Inspect this',
      mark: {
        atMs: 1700,
        strokes: [
          {
            tool: 'box',
            points: [
              [0.1, 0.2],
              [0.5, 0.6],
            ],
          },
        ],
      },
    };
    await page.evaluate(
      ([key, saved]) => localStorage.setItem(key, JSON.stringify(saved)),
      [
        'create-video:edits:' + root + ':' + keys.portrait,
        { notes: [boxed, plain], selection: { ...boxed, text: 'Pending change' }, editing: 0 },
      ],
    );
    await page.reload();
    await page.getByRole('textbox').waitFor();
    assert.equal(await page.getByRole('textbox').inputValue(), 'Pending change');
    await action(page, 'Save changes').click();
    assert.deepEqual(await page.locator('.ed-item-text').allTextContents(), [
      'Original note',
      'Pending change',
    ]);
    const sections = await copy(page);
    assert.equal(sections[1].mark.atMs, 1700);
    assert.equal(sections[1].mark.regions[0].tool, 'box');
    assert.equal(sections[0].startMs, 1400);
    await page.close();
  });
  assert.deepEqual(errors, []);
});
