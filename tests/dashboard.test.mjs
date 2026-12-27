import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  rmSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { checksum } from '../.agents/skills/create-video/scripts/workspace.mjs';

test('installed dashboard shares local settings, memory, projects and range playback with the CLI', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'video-dashboard-'));
  const root = join(tmp, 'Empty studio'),
    dest = join(tmp, 'skill');
  const entry = join(dest, 'scripts/studio.mjs');
  execFileSync(process.execPath, [fileURLToPath(new URL('../install.mjs', import.meta.url)), '--dest', dest]);
  const server = spawn(
    process.execPath,
    [join(dest, 'scripts/dashboard.mjs'), '--root', root, '--port', '0'],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  t.after(async () => {
    if (server.exitCode == null && server.signalCode == null) {
      const done = once(server, 'exit');
      server.kill();
      await done;
    }
    rmSync(tmp, { recursive: true, force: true });
  });
  const url = String((await once(server.stdout, 'data'))[0]).trim();
  const headers = { 'X-Studio': '1', 'Content-Type': 'application/json', Origin: new URL(url).origin };
  const state = async () => await (await fetch(url + 'api/state', { headers })).json();
  const send = (body, override) =>
    fetch(url + 'api/action', {
      method: 'POST',
      headers: { ...headers, ...override },
      body: JSON.stringify(body),
    });
  const save = async (body) => {
    const r = await send(body);
    assert.equal(r.status, 200, await r.text());
  };
  const cli = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [entry, ...args, '--root', root], { encoding: 'utf8', stdio: 'pipe' }),
    );
  for (const path of [
    '',
    'app.js',
    'icons.js',
    'style.css',
    'editor.js',
    'markup.js',
    'editor.css',
    'inter-tight-license.txt',
  ])
    assert.equal((await fetch(url + path)).status, 200);
  const font = await fetch(url + 'inter-tight.woff2');
  assert.equal(font.headers.get('content-type'), 'font/woff2');
  assert.equal(
    Buffer.from(await font.arrayBuffer())
      .subarray(0, 4)
      .toString(),
    'wOF2',
  );
  assert.equal((await state()).setupRequired, true);
  assert.equal((await send({ action: 'setup' }, { Origin: 'https://example.org' })).status, 403);
  assert.equal((await send({ action: 'setup' }, { 'X-Studio': '' })).status, 404);
  assert.ok(!existsSync(root));
  await save({ action: 'setup' });
  const { revision, settings, onlineCatalog, narrator } = await state();
  assert.equal(settings.language, 'Malay (Malaysia)');
  assert.equal(narrator.name, 'Osman (Oropus)');
  assert.deepEqual(onlineCatalog.map((v) => v.speaker), ['Osman', 'Yasmin', 'Aria', 'Ava']);
  assert.equal(settings.voice, null);
  await save({
    action: 'settings',
    revision,
    patch: {
      mode: 'approval',
      language: 'English',
      duration: 38,
      output: 'My videos',
      voice: { name: 'Test', voice_id: 'local_test' },
    },
  });
  assert.equal((await send({ action: 'settings', revision, patch: { fps: 12 } })).status, 400);
  assert.equal(cli('settings').duration, 38);
  await save({ action: 'settings', revision: (await state()).revision, patch: { voiceSource: 'browser' } });
  assert.equal((await state()).narrator.name, 'Aria (Oropus)');
  if (process.env.STUDIO_BROWSER_TESTS === '1') {
    await t.test('English studios can choose BM for a prompt or save it for new videos', async (ui) => {
      cli('settings', 'voice-source', 'auto');
      const { chromium } = createRequire(import.meta.url)('playwright');
      const browser = await chromium.launch({ channel: 'chrome', headless: true });
      ui.after(() => browser.close());
      const page = await browser.newPage();
      page.setDefaultTimeout(6000);
      // Keep the test prompt off the system clipboard.
      await page.addInitScript(() => {
        navigator.clipboard.writeText = async (text) => {
          window.copiedPrompt = text;
        };
      });
      const choose = async (key, name) => {
        await page.locator('#pick-' + key).click();
        await page.getByRole('option', { name }).click();
      };
      await page.goto(url);
      await page.locator('#compose textarea').fill('Kenapa langit biru?');
      await choose('narrator', /Osman.*BM/);
      await page.getByRole('button', { name: 'Copy prompt' }).click();
      const prompt = await page.evaluate(() => window.copiedPrompt);
      assert.match(prompt, /Language: Malay \(Malaysia\)\nNarrator: Osman \(Oropus\)/);
      assert.match(prompt, /Character: Studio default/);
      assert.equal((await state()).settings.language, 'English');
      await page.goto(url + '#voice');
      await choose('browserVoice', /Yasmin.*BM/);
      assert.match(await page.locator('#pick-voiceSource').innerText(), /Online/);
      const link = page.getByRole('link', { name: 'Open Yasmin in Oropus' });
      assert.equal(
        await link.getAttribute('href'),
        'https://www.oropus.com/?voice=ms-MY-YasminNeural#text-to-speech',
      );
      await page.getByRole('button', { name: 'Save changes' }).click();
      await page.getByText('Changes saved', { exact: true }).waitFor();
      assert.equal(cli('check').narrator.name, 'Yasmin (Oropus)');
      assert.equal(cli('settings').voice.voice_id, 'local_test');
      await page.goto(url + '#overview');
      assert.match(await page.locator('#pick-narrator').innerText(), /Yasmin.*BM/);
    });
  }
  await save({
    action: 'settings',
    revision: (await state()).revision,
    patch: { language: 'Malay (Malaysia)', browserVoice: 'Yasmin', voiceSource: 'browser' },
  });
  assert.equal(cli('check').narrator.name, 'Yasmin (Oropus)');
  assert.equal(cli('settings').voice.voice_id, 'local_test');
  cli('settings', 'voice-source', 'auto');
  assert.equal((await state()).narrator.name, 'Test');
  await save({ action: 'memory', op: 'save', table: 'ideas', value: { topic: 'A short film' } });
  assert.equal(cli('ideas')[0].topic, 'A short film');
  await save({ action: 'actor', actor: { name: 'Test', appearance: 'Blue', makeDefault: true } });
  assert.equal(cli('settings').character, 'test');
  if (process.env.STUDIO_BROWSER_TESTS === '1') {
    await t.test('Overview can cast a saved character or skip a default for one prompt', async (ui) => {
      await save({ action: 'actor', actor: { name: 'None', appearance: 'Red hat' } });
      const { chromium } = createRequire(import.meta.url)('playwright');
      const browser = await chromium.launch({ channel: 'chrome', headless: true });
      ui.after(() => browser.close());
      const page = await browser.newPage();
      page.setDefaultTimeout(6000);
      await page.addInitScript(() => {
        navigator.clipboard.writeText = async (text) => { window.copiedPrompt = text; };
      });
      await page.goto(url);
      const picker = page.getByRole('combobox', { name: 'Character' });
      const choose = async (name) => {
        await picker.click();
        await page.getByRole('option', { name, exact: true }).click();
      };
      const copy = async () => {
        await page.getByRole('button', { name: 'Copy prompt' }).click();
        return page.evaluate(() => window.copiedPrompt);
      };
      await page.locator('#compose textarea').fill('Kisah topi');
      assert.equal(await picker.innerText(), 'Studio default · Test');
      assert.match(await copy(), /Character: Studio default/);
      await choose('No character');
      assert.match(await copy(), /Character: None \(no on-screen characters\)/);
      await choose('None · v1');
      assert.match(await copy(), /Use saved character \[none@1\] None/);
      await choose('Manage characters…');
      await page.locator('.actor').filter({ hasText: 'Blue' }).getByText('Use in prompt').click();
      assert.equal(await picker.innerText(), 'Test · v1');
      assert.match(await copy(), /Kisah topi[\s\S]*Use saved character \[test@1\] Test/);
      await choose('Studio default · Test');
      assert.match(await copy(), /Character: Studio default/);
      assert.equal(cli('settings').character, 'test');
    });
  }
  rmSync(join(root, 'My videos'), { recursive: true });
  await save({ action: 'setup' });
  assert.ok(existsSync(join(root, 'My videos')));
  const pr = JSON.parse(
    execFileSync(process.execPath, [entry, 'start', '--root', root, '--input', '-'], {
      input: '{"topic":"Demo"}',
    }),
  );
  assert.equal(pr.config.duration, 38);
  const db = new DatabaseSync(join(root, '.create-video/studio.sqlite'));
  const f = 'My videos/Demo/Demo.mp4';
  mkdirSync(join(root, 'My videos/Demo'));
  writeFileSync(join(root, f), '0123456789');
  db.prepare('INSERT INTO artifacts VALUES(?,?,?,?,?)').run(
    pr.slug,
    'sample',
    f,
    checksum(join(root, f)),
    10,
  );
  db.close();
  const file = (await state()).projects[0].files[0];
  const clip = await fetch(new URL(file.url, url), { headers: { Range: 'bytes=3-5' } });
  assert.equal(clip.status, 206);
  assert.equal(await clip.text(), '345');
  await t.test('editor binds references and prompt snapshots to one exact MP4', async (editor) => {
    const target = { slug: pr.slug, key: file.key };
    const upload = (name, override = {}) =>
      fetch(url + 'api/edit-attachment', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/octet-stream',
          'X-Attachment': encodeURIComponent(JSON.stringify({ ...target, name })),
          ...override,
        },
        body: 'Midnight blue',
      });
    assert.equal((await upload('sample.txt', { Origin: 'https://example.org' })).status, 403);
    assert.equal((await upload('sample.txt', { 'X-Studio': '' })).status, 404);
    assert.equal((await upload('../notes.txt')).status, 400);
    assert.equal((await upload('run.js')).status, 400);
    const ref = await (await upload('Brand notes.txt')).json();
    const note = { startMs: 1450, endMs: 4200, text: 'Change the title color.', attachments: [ref] };
    const req = { action: 'edits', ...target, durationMs: 38000, notes: [note] };
    await editor.test(
      'marked frames keep their time, target and verified image separately from attachments',
      async () => {
        const image = await (await upload('Marked frame 1500ms.jpg')).json();
        const area = { tool: 'box', left: 0.2, top: 0.3, right: 0.4, bottom: 0.5 };
        const mark = { atMs: 1500, image, regions: [area] };
        const marked = (extra = {}) => send({ ...req, notes: [{ ...note, mark: { ...mark, ...extra } }] });
        for (const invalid of [
          { atMs: 1449 },
          { atMs: 4200 },
          { atMs: 1650.1 },
          { image: ref },
          { image: { ...image, id: '../other.jpg' } },
          { regions: [] },
          { regions: [{ ...area, tool: 'other' }] },
          { regions: [{ ...area, right: 1.1 }] },
          { regions: [{ ...area, left: 0.6 }] },
        ])
          assert.equal((await marked(invalid)).status, 400);
        const { id, prompt } = await (await marked()).json();
        const section = cli('edits', id).sections[0];
        assert.equal(section.mark.atMs, 1500);
        assert.deepEqual(section.mark.regions, [area]);
        assert.equal(section.attachments[0].id, ref.id);
        assert.ok(prompt.includes('00:01.500') && prompt.includes(section.mark.image.file));
        assert.ok(prompt.includes('box (20%, 30%) to (40%, 50%)'));
        assert.equal((await fetch(url + section.mark.image.file)).status, 404);
        const pin = { atMs: 1500, mark, text: 'Hide the logo.' };
        const annotate = (...notes) => send({ ...req, notes });
        for (const atMs of [-1, 1.5, null, '1500', 38000])
          assert.equal((await annotate({ atMs, text: 'Remove the label.' })).status, 400);
        assert.equal((await annotate({ ...pin, atMs: 1501 })).status, 400);
        const result = await (
          await annotate(
            { atMs: 37999, text: 'Fade out.' },
            pin,
            { atMs: 1500, text: 'Keep the title.' },
            { atMs: 0, text: 'Fade in.' },
          )
        ).json();
        const anchored = cli('edits', result.id).sections;
        assert.deepEqual(
          anchored.map((s) => s.atMs),
          [0, 1500, 1500, 37999],
        );
        assert.equal(anchored[1].mark.image.id, image.id);
        assert.equal(anchored[2].text, 'Keep the title.');
        assert.ok(anchored.every((s) => !s.scenes.length && s.startMs == null && s.endMs == null));
        assert.match(result.prompt, /2\. 00:01\.500 — Hide the logo/);
        writeFileSync(join(root, section.mark.image.file), 'Changed frame');
        assert.throws(() => cli('edits', id), /Attachment changed/);
      },
    );
    for (const change of [
      { slug: 'other' },
      { key: 'other' },
      { notes: [] },
      { notes: [{ ...note, text: ' ' }] },
      { notes: [{ ...note, startMs: -1 }] },
      { notes: [{ ...note, startMs: note.endMs }] },
      { notes: [{ ...note, endMs: 38001 }] },
      { notes: [{ ...note, attachments: [{ ...ref, id: '../other.txt' }] }] },
    ])
      assert.equal((await send({ ...req, ...change })).status, 400);
    const { id, prompt } = await (await send(req)).json();
    assert.ok(prompt.startsWith('$create-video Edit project demo'));
    assert.ok(
      prompt.includes(JSON.stringify(root)) && prompt.includes(f) && prompt.includes('revision sample'),
    );
    assert.ok(prompt.includes('00:01.450 – 00:04.200') && prompt.includes(ref.name));
    const request = cli('edits', id);
    assert.equal(request.currentBoardMatches, false);
    assert.deepEqual(request.sections[0].scenes, []);
    const path = request.sections[0].attachments[0].file;
    assert.equal(readFileSync(join(root, path), 'utf8'), 'Midnight blue');
    assert.equal((await fetch(url + path)).status, 404);
    const changed = await (await send({ ...req, notes: [{ ...note, text: 'Move the title.' }] })).json();
    assert.notEqual(changed.id, id);
    assert.equal(cli('edits', id).sections[0].text, note.text);
    writeFileSync(join(root, path), 'Modified reference');
    assert.throws(() => cli('edits', id), /Attachment changed/);
    writeFileSync(join(root, f), '9876543210');
    assert.equal((await send(req)).status, 400);
    assert.throws(() => cli('edits', id), /original export changed/);
  });
  assert.equal((await fetch(url + '.create-video/studio.sqlite')).status, 404);
  assert.equal((await fetch(url + 'media/unknown')).status, 404);
  assert.equal((await send({ action: 'tts' })).status, 400);
  await save({ action: 'settings', revision: (await state()).revision, patch: { gui: true } });
  assert.equal(cli('settings', 'gui').gui, true);
  const source = fileURLToPath(new URL('../.agents/skills/create-video/scripts/studio.mjs', import.meta.url));
  const reused = JSON.parse(
    execFileSync(process.execPath, [source, 'home', '--gui', '--root', root], {
      env: { ...process.env, CI: 'true' },
    }),
  );
  assert.equal(reused.url, url);
  const stopped = once(server, 'exit', { signal: AbortSignal.timeout(5000) });
  await save({ action: 'settings', revision: (await state()).revision, patch: { gui: false } });
  assert.equal((await stopped)[0], 0);
  assert.equal(cli('settings', 'gui').gui, false);
  assert.equal(cli('home').interface, 'chat');
});

test('headless sessions, one-time localhost, server reuse and GUI off are scoped to the studio', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'video-gui-'));
  const entry = fileURLToPath(new URL('../.agents/skills/create-video/scripts/studio.mjs', import.meta.url));
  const first = join(tmp, 'First studio'),
    second = join(tmp, 'Second studio');
  const cli = (root, ...args) =>
    JSON.parse(
      execFileSync(process.execPath, [entry, ...args, '--root', root], {
        env: { ...process.env, SSH_CONNECTION: 'remote' },
        encoding: 'utf8',
      }),
    );
  t.after(() => {
    for (const root of [first, second])
      if (existsSync(join(root, '.create-video/studio.sqlite'))) cli(root, 'settings', 'gui', 'off');
    rmSync(tmp, { recursive: true, force: true });
  });
  for (const root of [first, second]) cli(root, 'setup');
  cli(second, 'settings', 'gui', 'on');
  assert.equal(cli(second, 'home').interface, 'chat');
  assert.equal(cli(second, 'home', 'history').interface, 'chat');
  assert.equal(cli(second, 'settings', 'gui').gui, true);

  const launch = cli(first, 'home', 'history', '--gui');
  assert.equal(launch.interface, 'dashboard');
  assert.equal(cli(first, 'settings', 'gui').gui, false);
  assert.equal(cli(first, 'home').interface, 'chat');
  const url = new URL(launch.url);
  assert.equal(url.hash, '#history');
  assert.equal(url.hostname, '127.0.0.1');
  const other = new URL(cli(second, 'home', '--gui').url);
  assert.notEqual(other.origin, url.origin);
  assert.equal(cli(second, 'home', 'settings', '--gui').url, other.origin + '/#settings');
  assert.deepEqual(launch.choices, ['Create video', 'Resume project']);

  cli(first, 'settings', 'gui', 'off');
  await assert.rejects(fetch(url));
  assert.equal((await fetch(other)).status, 200);
  cli(second, 'settings', 'gui', 'off');
  await assert.rejects(fetch(other));
  assert.equal(cli(second, 'settings', 'gui').gui, false);
});

test(
  'desktop startup respects opt-in, handles failed openers and avoids duplicate tabs',
  {
    skip: process.platform === 'win32',
  },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'video-desktop-'));
    const entry = fileURLToPath(new URL('../.agents/skills/create-video/scripts/studio.mjs', import.meta.url));
    const log = join(root, 'launch.log');
    const opener = join(root, process.platform === 'darwin' ? 'open' : 'xdg-open');
    writeFileSync(opener, '#!/bin/sh\necho "$1" >> "$OPEN_LOG"\nexit "$OPEN_EXIT"\n', { mode: 0o755 });
    const env = {
      ...process.env,
      PATH: root + ':' + process.env.PATH,
      DISPLAY: ':1',
      SSH_TTY: '',
      SSH_CLIENT: '',
      SSH_CONNECTION: '',
      CI: '',
      OPEN_LOG: log,
      OPEN_EXIT: '1',
    };
    const cli = (...args) =>
      JSON.parse(execFileSync(process.execPath, [entry, ...args, '--root', root], { env }));
    t.after(() => {
      if (existsSync(join(root, '.create-video/studio.sqlite'))) cli('settings', 'gui', 'off');
      rmSync(root, { recursive: true, force: true });
    });
    cli('setup');
    assert.equal(cli('home').interface, 'chat');
    cli('settings', 'gui', 'on');
    assert.equal(cli('home', '--cli').interface, 'chat');
    assert.equal(existsSync(log), false);
    const failed = cli('home');
    assert.equal(failed.interface, 'chat');
    assert.ok(failed.warning);
    assert.ok(!readdirSync(join(root, '.create-video')).some((name) => name.startsWith('dashboard-')));
    assert.equal(cli('settings').gui, true);

    env.OPEN_EXIT = '0';
    const opened = cli('home');
    assert.equal(opened.interface, 'dashboard');
    assert.equal(cli('home').url, opened.url);
    assert.equal(cli('home', 'history').url, opened.url + '#history');
    cli('settings', 'gui', 'off');
    assert.equal(cli('home').interface, 'chat');
    assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n').slice(1), [
      opened.url,
      opened.url + '#history',
    ]);

    // The skill's start shortcut explicitly opens the dashboard even with GUI startup off.
    const shortcut = cli('home', '--gui');
    assert.equal(shortcut.interface, 'dashboard');
    assert.equal(readFileSync(log, 'utf8').trim().split('\n').at(-1), shortcut.url);
    assert.equal(cli('home', '--gui').url, shortcut.url);
    assert.equal(cli('settings', 'gui').gui, false);
    assert.deepEqual(cli('history'), []);
  },
);
