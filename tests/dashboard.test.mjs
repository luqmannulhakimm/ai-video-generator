import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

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
    JSON.parse(execFileSync(process.execPath, [entry, ...args, '--root', root], { encoding: 'utf8' }));
  for (const path of ['', 'app.js', 'icons.js', 'wave.js', 'style.css'])
    assert.equal((await fetch(url + path)).status, 200);
  assert.equal((await state()).setupRequired, true);
  assert.equal((await send({ action: 'setup' }, { Origin: 'https://example.org' })).status, 403);
  assert.equal((await send({ action: 'setup' }, { 'X-Studio': '' })).status, 404);
  assert.ok(!existsSync(root));
  await save({ action: 'setup' });
  const { revision, settings } = await state();
  assert.equal(settings.language, 'BM Malaysia');
  assert.equal(settings.voice, null);
  await save({
    action: 'settings',
    revision,
    patch: {
      mode: 'approval',
      duration: 38,
      output: 'My videos',
      voice: { name: 'Test', voice_id: 'local_test' },
    },
  });
  assert.equal((await send({ action: 'settings', revision, patch: { fps: 12 } })).status, 400);
  assert.equal(cli('settings').duration, 38);
  await save({ action: 'memory', op: 'save', table: 'ideas', value: { topic: 'A short film' } });
  assert.equal(cli('ideas')[0].topic, 'A short film');
  await save({ action: 'actor', actor: { name: 'Test', appearance: 'Blue', makeDefault: true } });
  assert.equal(cli('settings').character, 'test');
  rmSync(join(root, 'My videos'), { recursive: true });
  await save({ action: 'setup' });
  assert.ok(existsSync(join(root, 'My videos')));
  const pr = JSON.parse(
    execFileSync(process.execPath, [entry, 'start', '--root', root, '--input', '-'], {
      input: '{"topic":"Demo"}',
    }),
  );
  assert.equal(pr.config.duration, 38);
  const db = new DatabaseSync(join(root, '.buat-video/studio.sqlite'));
  const f = 'My videos/Demo/Demo.mp4';
  mkdirSync(join(root, 'My videos/Demo'));
  writeFileSync(join(root, f), '0123456789');
  db.prepare('INSERT INTO artifacts VALUES(?,?,?,?,?)').run(pr.slug, 'sample', f, 'fixture', 10);
  db.close();
  const file = (await state()).projects[0].files[0];
  const clip = await fetch(new URL(file.url, url), { headers: { Range: 'bytes=3-5' } });
  assert.equal(clip.status, 206);
  assert.equal(await clip.text(), '345');
  assert.equal((await fetch(url + '.buat-video/studio.sqlite')).status, 404);
  assert.equal((await fetch(url + 'media/unknown')).status, 404);
  assert.equal((await send({ action: 'tts' })).status, 400);
});
