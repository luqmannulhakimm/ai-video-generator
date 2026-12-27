import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hash, workspace } from '../.agents/skills/create-video/scripts/workspace.mjs';
import { openStore } from '../.agents/skills/create-video/scripts/store.mjs';
import { exportKey, saveEdits } from '../.agents/skills/create-video/scripts/edits.mjs';
import { hasDesktop } from '../.agents/skills/create-video/scripts/gui.mjs';
import { onlineVoices, readTranscript } from '../.agents/skills/create-video/scripts/online.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const pkg = path.join(repo, '.agents/skills/create-video');
const script = path.join(pkg, 'scripts/studio.mjs');
const fixture = { name: 'Sample - Test', voice_id: 'offline_fixture' };
const scenes = [
  { ms: 1000, vo: 'One.', camera: 'Overhead', visual: 'Ball rises' },
  { ms: 1000, vo: 'Two!', camera: 'Side', visual: 'Ball falls' },
];
const python =
  process.env.CREATE_VIDEO_PYTHON ||
  path.join(repo, '.create-video/runtime', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const full = process.env.STUDIO_MEDIA_TESTS === '1';

function harness(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'create-video-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'Test studio');
  function call(command, body, fail = false, override = script) {
    const result = spawnSync(
      process.execPath,
      [override, ...command.split(' '), '--root', root, ...(body ? ['--input', '-'] : [])],
      {
        encoding: 'utf8',
        cwd: temp,
        input: body ? JSON.stringify(body) : '',
        env: { ...process.env, ELEVENLABS_API_KEY: '', CREATE_VIDEO_PYTHON: python },
      },
    );
    if (fail) {
      assert.notEqual(result.status, 0, 'Expected refusal: ' + command);
      return result.stderr;
    }
    assert.equal(result.status, 0, command + ' ' + result.stderr);
    return JSON.parse(result.stdout);
  }
  const join = (f) => path.join(root, f);
  const write = (file, data) =>
    fs.writeFileSync(join(file), typeof data === 'string' ? data : JSON.stringify(data));
  function start(mode = 'approval', other = {}) {
    const { slug, folder } = call('start', { topic: 'Motion test?', mode, seconds: 2, ...other });
    write(folder + '/brief.md', 'Local animation test.');
    write(folder + '/script.md', 'One. Two!');
    write(folder + '/scenes.json', scenes);
    return { slug, folder };
  }
  function approve(mode = 'approval', other = {}) {
    const { slug, folder } = start(mode, other);
    const op = mode === 'approval' ? 'approve' : 'auto';
    call(op + '-script ' + slug + ' ' + call('status ' + slug).revision);
    const board = call('board ' + slug);
    assert.equal(board.stage, 'review-board');
    call(op + '-board ' + slug + ' ' + board.revision);
    assert.equal(call('status ' + slug).stage, 'ready-to-produce');
    return { slug, folder };
  }
  return { temp, root, call, join, write, start, approve };
}

test('fresh install, explicit root, repair, settings and memory across separate processes', (t) => {
  const { temp, root, call, join } = harness(t);
  const dest = path.join(temp, 'installed', 'create-video');
  execFileSync(process.execPath, [path.join(repo, 'install.mjs'), '--dest', dest], { cwd: temp });
  const entry = path.join(dest, 'scripts', 'studio.mjs');
  const menu = call('menu', null, false, entry);
  assert.equal(menu.setupRequired, true);
  assert.ok(menu.choices.includes('Settings'));
  assert.ok(menu.choices.includes('Open dashboard (localhost)'));
  assert.ok(fs.existsSync(path.join(dest, 'dashboard/index.html')));
  assert.ok(fs.existsSync(path.join(dest, 'references/online.md')));
  assert.ok(!fs.existsSync(root));
  assert.notEqual(spawnSync(process.execPath, [entry, 'setup'], { cwd: temp }).status, 0);
  const initial = call('setup', null, false, entry);
  assert.deepEqual(initial.missingFolders, []);
  assert.equal(initial.settings.gui, false);
  assert.equal(call('home', null, false, entry).interface, 'chat');
  assert.equal(initial.settings.language, 'Malay (Malaysia)');
  assert.equal(initial.settings.browserVoice, 'Osman');
  assert.equal(call('check', null, false, entry).narrator.name, 'Osman (Oropus)');
  assert.equal(initial.selected, null);
  assert.equal(call('menu mode').choices.length, 2);
  assert.ok(fs.existsSync(join('.create-video/studio.sqlite')));
  call('settings', { voice: fixture, mode: 'persistence', output: 'final output' });
  const id = call('preferences save', { text: 'Brief.' }).id;
  const idea = call('ideas save', { topic: 'Science', angle: 'Rain', source: 'https://example.org/' }).id;
  fs.rmdirSync(join('output'));
  assert.ok(call('check').missingFolders.includes('output'));
  assert.equal(call('setup').selected.voice_id, fixture.voice_id);
  assert.equal(call('preferences')[0].text, 'Brief.');
  call('preferences save ' + id, { text: 'Casual.' });
  assert.equal(call('preferences')[0].text, 'Casual.');
  call('preferences forget ' + id);
  assert.equal(call('preferences').length, 0);
  assert.equal(call('ideas')[0].id, idea);
  call('ideas reset', null, true);
  assert.equal(call('ideas reset --confirmed').removed, 1);
  const backup = call('export-memory').file;
  call('reset-settings --confirmed', { fields: ['mode'] });
  assert.equal(call('settings').mode, 'ask');
  call('restore-settings --confirmed --input ' + backup);
  assert.equal(call('settings').mode, 'persistence');
  call('settings', { output: '../outside' }, true);
  if (process.platform !== 'win32') {
    fs.symlinkSync(temp, join('linked'));
    call('settings', { output: 'linked/escape' }, true);
    assert.ok(!fs.existsSync(path.join(temp, 'escape')));
  }
});

test('an earlier studio keeps its settings, assets, training drafts and private directory', (t) => {
  const { call, join, write } = harness(t);
  const initial = call('setup', { language: 'Malay (Malaysia)', voice: fixture });
  assert.equal(initial.dataDirectory, '.create-video');
  call('styles create', { name: 'Existing style' });
  fs.renameSync(join(initial.dataDirectory), join('.previous-video'));
  const asset = '.previous-video/brand/logo.png';
  write(asset, 'test asset');
  call('settings', { watermark: asset });
  const summary = JSON.parse(execFileSync(process.execPath, [script, 'check'], { cwd: join('studio/src') }));
  assert.equal(summary.dataDirectory, '.previous-video');
  assert.equal(summary.settings.language, 'Malay (Malaysia)');
  assert.equal(summary.settings.watermark, asset);
  assert.equal(call('styles list')[0].name, 'Existing style');
  assert.match(call('export-memory').file, /^\.previous-video\/backups\//);
  assert.deepEqual(call('setup').missingFolders, []);
  assert.equal(fs.existsSync(join('.create-video')), false);
});

test('older storyboard labels preserve approval only while all scenes still match', (t) => {
  const { call, approve, join, write } = harness(t);
  call('setup', { language: 'Malay (Malaysia)', voice: fixture });
  const { slug, folder } = approve();
  const file = folder + '/storyboard.md';
  const english = fs.readFileSync(join(file), 'utf8');
  assert.match(english, /\| Scene \| Seconds \| Narration \| Visuals and action \| Camera \|/);
  const archived = english.replace('2 seconds ·', '2 sec ·').replace('Scene | Seconds', 'Shot | Time');
  const reviews = JSON.parse(fs.readFileSync(join(folder + '/reviews.json'), 'utf8'));
  reviews.generated = hash(archived);
  reviews.board = hash(reviews.script, archived);
  write(file, archived);
  write(folder + '/reviews.json', reviews);
  fs.renameSync(join('.create-video/studio.sqlite'), join('.create-video/previous.sqlite'));
  call('setup');
  assert.equal(call('status ' + slug).stage, 'ready-to-produce');
  assert.equal(fs.readFileSync(join(file), 'utf8'), archived);
  write(folder + '/scenes.json', [scenes[0], { ...scenes[1], visual: 'The ball stops' }]);
  assert.equal(call('status ' + slug).stage, 'build-board');
});

const timed =
  '1\r\n00:00:00,100 --> 00:00:00,750\r\nOne.\r\n\r\n2\r\n00:00:01,050 --> 00:00:01,900\r\nTwo!\r\n';

test('online voice defaults switch language without changing older projects or saved voices', (t) => {
  const { call, approve, start } = harness(t);
  const labels = ['BM', 'BM Malaysia', 'ms_MY', 'Bahasa Melayu', 'Bahasa Malaysia', 'Bahasa Melayu (BM)', 'Melayu'];
  for (const label of labels) {
    assert.deepEqual(onlineVoices(label).map((v) => v.speaker), ['Osman', 'Yasmin']);
  }
  call('setup');
  const { slug } = approve();
  const osman = call('online-plan ' + slug);
  assert.equal(osman.locale, 'ms-MY');
  assert.equal(osman.url, 'https://www.oropus.com/?voice=ms-MY-OsmanNeural#text-to-speech');
  call('settings', { language: 'English', voice: fixture });
  assert.equal(call('setup').settings.browserVoice, 'Aria');
  assert.equal(call('check').narrator.name, fixture.name);
  assert.equal(call('settings online-voice').choices.length, 4);
  call('settings online-voice unknown', null, true);
  call('settings', { browserVoice: 'Osman' }, true);
  assert.deepEqual(call('settings online-voice yasmin'), {
    browserVoice: 'Yasmin',
    language: 'Malay (Malaysia)',
    voiceSource: 'browser',
  });
  const state = call('check');
  assert.equal(state.narrator.voice_id, 'oropus_ms-MY_Yasmin');
  assert.deepEqual(state.settings.voice, fixture);
  const next = approve();
  const yasmin = call('online-plan ' + next.slug);
  assert.equal(yasmin.url, 'https://www.oropus.com/?voice=ms-MY-YasminNeural#text-to-speech');
  assert.equal(yasmin.changeOfVoice, false);
  assert.deepEqual(call('online-plan ' + slug), osman);
  const english = start('approval', { language: 'English' });
  assert.equal(call('project ' + english.slug).voice.name, 'Aria (Oropus)');
  call('start', { topic: 'Test', mode: 'approval', seconds: 2, browserVoice: 'Ava' }, true);
  assert.deepEqual(call('settings'), state.settings);
  call('settings voice-source auto');
  assert.equal(call('check').narrator.name, fixture.name);
  call('settings', { language: 'Indonesian', voiceSource: 'browser' });
  assert.equal(call('check').narrator, null);
});

test('browser options follow the approved language and preserve ElevenLabs settings', (t) => {
  const { call, start, approve } = harness(t);
  call('setup', { language: 'Malay (Malaysia)' });
  assert.deepEqual(
    onlineVoices('ms-MY').map((v) => v.speaker),
    ['Osman', 'Yasmin'],
  );
  assert.deepEqual(
    onlineVoices('English').map((v) => v.speaker),
    ['Aria', 'Ava'],
  );
  for (const lang of ['Malayalam', 'Indonesian', 'English (UK)']) assert.deepEqual(onlineVoices(lang), []);
  const { slug } = start();
  assert.equal(call('project ' + slug).voice.voice_id, 'oropus_ms-MY_Osman');
  call('online-plan ' + slug, null, true);
  call('settings voice-source invalid', null, true);
  call('settings voice-source elevenlabs');
  call('start', { topic: 'No speaker', seconds: 2, mode: 'approval' }, true);
  call('settings', { voice: fixture, model: 'custom' });
  const saved = call('settings');
  const english = approve('persistence', {
    language: 'English',
    voiceSource: 'browser',
    browserVoice: 'Ava',
  });
  const plan = call('online-plan ' + english.slug);
  assert.equal(plan.locale, 'en-US');
  assert.equal(plan.speaker, 'Ava');
  assert.equal(plan.url, 'https://www.oropus.com/?voice=en-US-AvaNeural#text-to-speech');
  assert.equal(plan.changeOfVoice, false);
  assert.equal(call('project ' + english.slug).model, null);
  assert.deepEqual(call('settings'), saved);
  call('online-plan ' + english.slug + ' Yasmin', null, true);
  for (const cmd of ['api-verify', 'mcp-verify', 'voice-begin', 'tts', 'mcp-estimate']) {
    assert.match(call(cmd + ' ' + english.slug, null, true), /online-plan/);
  }
  call('settings voice-source browser');
  assert.equal(call('check').narrator.name, 'Osman (Oropus)');
  assert.equal(call('settings').voice.voice_id, fixture.voice_id);
  const local = start('approval', { voice: { name: 'Local', voice_id: 'local_test' } });
  assert.equal(call('project ' + local.slug).voice.voice_id, 'local_test');
  call('settings voice-source auto');
  assert.equal(call('check').narrator.name, fixture.name);
});

test('online import checks transcript, cue order and approved revision before accepting audio', (t) => {
  const { call, approve, write } = harness(t);
  call('setup');
  const { slug, folder } = approve();
  const plan = call('online-plan ' + slug);
  assert.equal(plan.script, 'One. Two!');
  assert.equal(readTranscript('\uFEFF' + timed, 'One.\nTwo!').cues[1].start, 1050);
  for (const data of [
    timed.replace('Two!', 'Three!'),
    timed.replace('01,050', '00,500'),
    timed.replace('01,900', '01,000'),
    'invalid',
  ]) {
    write(plan.subtitles, data);
    assert.match(
      call(
        'online-attach ' + slug + ' ' + plan.token + ' --file ' + plan.audio + ' --srt ' + plan.subtitles,
        null,
        true,
      ),
      /SRT|transcript/,
    );
  }
  const revised = [scenes[0], { ...scenes[1], visual: 'A different motion' }];
  write(folder + '/scenes.json', revised);
  call('approve-board ' + slug + ' ' + call('board ' + slug).revision);
  assert.match(call('online-attach ' + slug + ' ' + plan.token, null, true), /request changed/);
  assert.equal(call('status ' + slug).stage, 'ready-to-produce');
});

test('chat menus, GUI preference and one-time CLI overrides stay separate from production', (t) => {
  const { call, join, start } = harness(t);
  call('setup', { voice: fixture, duration: 2 });
  const chat = call('home');
  assert.equal(chat.interface, 'chat');
  assert.equal(chat.url, undefined);
  for (const item of [
    'Create video',
    'Resume project',
    'Project history',
    'Characters',
    'Memory',
    'Settings',
  ])
    assert.ok(chat.choices.includes(item));
  for (const page of ['history', 'characters', 'memory', 'settings', 'voice', 'style']) {
    const section = call('home ' + page);
    assert.equal(section.interface, 'chat');
    assert.deepEqual(section.choices, call('menu ' + page).choices);
  }
  assert.ok(call('menu setup').choices.includes('GUI (localhost)'));
  assert.ok(call('menu gui').choices.includes('Disable GUI'));
  call('settings', { gui: 'false' }, true);
  call('settings gui maybe', null, true);
  call('home --gui --cli', null, true);
  call('home typo --gui', null, true);
  call('settings gui on');
  assert.equal(call('settings gui').gui, true);
  assert.equal(call('setup').settings.gui, true);
  assert.equal(call('check').settings.gui, true);
  assert.deepEqual(call('home --cli').choices, chat.choices);
  assert.equal(call('home settings --cli').interface, 'chat');
  assert.equal(call('settings').gui, true);
  call('start', { topic: 'Example', mode: 'approval', gui: false }, true);
  const { slug } = start();
  const before = call('project ' + slug);
  assert.ok(!Object.hasOwn(before, 'gui'));
  assert.ok(!fs.readdirSync(join('.create-video')).some((name) => name.startsWith('dashboard-')));
  call('settings gui off');
  assert.deepEqual(call('project ' + slug), before);
  assert.deepEqual(call('settings'), chat.settings);
  assert.equal(call('home').unfinished[0].slug, slug);
});

test('headless environments do not qualify for automatic startup', () => {
  assert.equal(hasDesktop({}, 'linux'), false);
  assert.equal(hasDesktop({ DISPLAY: ':0' }, 'linux'), true);
  assert.equal(hasDesktop({ WAYLAND_DISPLAY: 'wayland-0' }, 'linux'), true);
  assert.equal(hasDesktop({ DISPLAY: ':0', SSH_CONNECTION: 'remote' }, 'linux'), false);
  assert.equal(hasDesktop({ CI: 'true' }, 'darwin'), false);
  assert.equal(hasDesktop({ SESSIONNAME: 'Services' }, 'win32'), false);
});

test('legacy preset labels resolve to English without replacing custom directions', (t) => {
  const { call } = harness(t);
  const legacy = call('setup', { style: 'Animasi penerangan', tone: 'Santai' }).settings;
  assert.equal(legacy.style, 'Explainer animation');
  assert.equal(legacy.tone, 'Casual');
  call('settings', { style: 'Watercolor with pencil outlines' });
  assert.equal(call('settings').style, 'Watercolor with pencil outlines');
});

test('editor uses half-open scene ranges and never applies a newer storyboard to a previous export', async (t) => {
  const { call, root, approve, join, write } = harness(t);
  call('setup', { voice: fixture });
  const { slug, folder } = approve();
  const revision = call('status ' + slug).revision;
  const w = workspace(root);
  const db = await openStore(w);
  t.after(() => db.close());
  for (const version of [revision, 'older']) {
    const dir = 'output/' + version;
    fs.mkdirSync(join(dir));
    write(dir + '/Movie.mp4', version);
    db.finish(slug, version, dir, fixture.name);
  }
  const keyFor = (rev) =>
    exportKey(slug, db.get('SELECT * FROM artifacts WHERE slug=? AND revision=?', slug, rev));
  const input = {
    slug,
    key: keyFor(revision),
    durationMs: 2000,
    notes: [
      { startMs: 1000, endMs: 2000, text: 'End on a close-up.' },
      { startMs: 0, endMs: 1000, text: 'Use the wide angle.' },
      { startMs: 750, endMs: 1100, text: 'Remove the flash.' },
    ],
  };
  const { id } = saveEdits(w, db, input);
  const request = call('edits ' + id);
  assert.ok(request.currentBoardMatches);
  assert.equal(request.file, 'output/' + revision + '/Movie.mp4');
  assert.deepEqual(
    request.sections.map((s) => s.scenes),
    [[1], [1, 2], [2]],
  );
  const annotations = [1900, 1000, 999, 0, 1999].map((atMs) => ({
    atMs,
    startMs: 0,
    endMs: 1,
    text: 'Remove the label.',
  }));
  const anchored = saveEdits(w, db, { ...input, notes: annotations });
  assert.deepEqual(
    call('edits ' + anchored.id).sections.map((s) => [s.atMs, s.scenes, s.startMs, s.endMs]),
    [
      [0, [1], 0, 1000],
      [999, [1], 0, 1000],
      [1000, [2], 1000, 2000],
      [1900, [2], 1000, 2000],
      [1999, [2], 1000, 2000],
    ],
  );
  assert.match(anchored.prompt, /3\. 00:01\.000 \(scene 2\) — Remove the label/);
  assert.throws(() => saveEdits(w, db, { ...input, durationMs: 3000 }), /duration/);
  const older = call('edits ' + saveEdits(w, db, { ...input, key: keyFor('older') }).id);
  assert.equal(older.currentBoardMatches, false);
  assert.ok(older.sections.every((s) => !s.scenes.length));
  write(folder + '/script.md', 'A different script.');
  assert.equal(call('edits ' + id).currentBoardMatches, false);
  write('.create-video/requests/edit-' + id + '.json', { ...request, slug: 'other' });
  assert.match(call('edits ' + id, null, true), /request changed/);
});

test('character snapshots and per-video choices stay separate from studio defaults', (t) => {
  const { call, start, write } = harness(t);
  call('setup', { voice: fixture });
  write('.create-video/brand/standin.svg', '<svg/>');
  const p = call('characters save', {
    name: 'Mira',
    appearance: 'Blue hat',
    references: ['.create-video/brand/standin.svg'],
    makeDefault: true,
  });
  const { slug } = start('approval', { voice: { name: 'Other', voice_id: 'other' } });
  call('characters save', { id: p.id, name: p.name, appearance: 'Red hat' });
  assert.equal(call('characters ' + p.id).version, 2);
  assert.equal(call('project ' + slug).actor.appearance, 'Blue hat');
  assert.equal(call('project ' + slug).voice.name, 'Other');
  assert.equal(call('settings').voice.name, fixture.name);
  assert.equal(call('characters ' + p.id + ' 1').version, 1);
});

test('a copied cast can pin a specific version or bypass the current studio default', (t) => {
  const { call, start } = harness(t);
  call('setup', { voice: fixture });
  call('characters save', { name: 'Host', appearance: 'Blue', makeDefault: true });
  const actor = call('characters save', { name: 'None', appearance: 'Green' });
  call('characters save', { ...actor, appearance: 'Gold' });
  const cast = (options) => call('project ' + start('approval', options).slug).actor;
  assert.deepEqual(cast({ character: actor.id, characterVersion: 1 }), actor);
  assert.equal(cast({ character: actor.id }).appearance, 'Gold');
  assert.equal(cast({ character: null }), null);
  assert.equal(cast({}).name, 'Host');
  const input = { topic: 'Bad cast', mode: 'approval', seconds: 5 };
  for (const bad of [{ characterVersion: 1 }, { character: null, characterVersion: 1 },
    { character: actor.id, characterVersion: 0 }, { character: actor.id, characterVersion: '1' }])
    assert.match(call('start', { ...input, ...bad }, true), /characterVersion/);
  assert.match(call('start', { ...input, character: actor.id, characterVersion: 3 }, true), /version missing/);
  assert.equal(call('settings').character, 'host');
});

test('manual review rejects stale versions, bypass attempts and edits to generated boards', (t) => {
  const { call, start, write } = harness(t);
  call('setup', { voice: fixture });
  const { slug, folder } = start();
  const status = () => call('status ' + slug);
  const rev = status().revision;
  call('auto-script ' + slug + ' ' + rev, null, true);
  call('voice-begin ' + slug, null, true);
  write(folder + '/brief.md', 'Revision');
  call('approve-script ' + slug + ' ' + rev, null, true);
  call('approve-script ' + slug + ' ' + status().revision);
  write(folder + '/scenes.json', [{ ...scenes[0], ms: 2000 }]);
  call('board ' + slug, null, true);
  write(folder + '/scenes.json', scenes);
  const first = call('board ' + slug);
  call('voice-begin ' + slug, null, true);
  write(folder + '/scenes.json', [scenes[0], { ...scenes[1], camera: 'Left' }]);
  assert.equal(status().stage, 'build-board');
  const second = call('board ' + slug);
  call('approve-board ' + slug + ' ' + first.revision, null, true);
  call('approve-board ' + slug + ' ' + second.revision);
  assert.equal(status().boardDecision, 'human');
  write(folder + '/storyboard.md', 'Manual edit');
  call('board ' + slug, null, true);
  write(folder + '/script.md', 'Revision.');
  assert.equal(status().stage, 'review-script');
});

test('persistence decisions are automatic and pending charge is durable', (t) => {
  const { call, approve } = harness(t);
  call('setup', { voice: fixture, creditLimit: 8 });
  const { slug } = approve('persistence');
  assert.deepEqual(
    call('reviews ' + slug).map((r) => r.decision),
    ['automatic', 'automatic'],
  );
  if (!full) return;
  call('voice-begin ' + slug + ' --credits 5', null, true);
  call('voice-verified', fixture);
  call('voice-begin ' + slug + ' --credits 9', null, true);
  const receipt = call('voice-begin ' + slug + ' --credits 7');
  assert.equal(call('status ' + slug).stage, 'recording-pending');
  assert.match(call('online-plan ' + slug, null, true), /pending/);
  call('voice-begin ' + slug + ' --credits 7', null, true);
  call('voice-clear ' + slug + ' ' + receipt.id, null, true);
  call('voice-clear ' + slug + ' ' + receipt.id + ' --confirmed');
});

test('offline video, scene resume, review, versioning and integrity in both modes', { skip: !full }, (t) => {
  const { call, approve, root, join, write } = harness(t);
  assert.equal(call('setup', { voice: fixture, width: 320, height: 480, fps: 12 }).render.ok, true);
  const py = (code, ...args) =>
    execFileSync(python, ['-B', '-c', code, ...args], { cwd: root, encoding: 'utf8' });
  py(`import math,struct,wave
with wave.open("sample.wav","wb") as f:
 f.setparams((1,2,16000,0,"NONE",""))
 f.writeframes(b"".join(struct.pack("<h",int(7200*math.sin(i*math.pi*440/8000))) for i in range(32000)))`);
  for (const mode of ['approval', 'persistence']) {
    const { slug, folder } = approve(mode, { music: mode === 'persistence' });
    const media = 'studio/public/videos/' + slug;
    if (mode === 'persistence') fs.copyFileSync(join('sample.wav'), join(media + '/music.wav'));
    const state = () => call('status ' + slug);
    call(
      'attach ' + slug + ' --file sample.wav',
      { voice: { name: 'Unexpected', voice_id: 'wrong' }, existing: true },
      true,
    );
    call('attach ' + slug + ' --file sample.wav', { voice: fixture, existing: true });
    const prep = call('prepare ' + slug);
    py(
      `import sys
sys.path.insert(0,sys.argv[1])
from animator import animate
from PIL import Image, ImageDraw
def draw(shot,t,u,w,h):
 im=Image.new("RGB",(w,h),(25,90,110))
 d=ImageDraw.Draw(im)
 x=int(40+220*u)
 y=int(80+205*(u if shot["camera"]=="Overhead" else 1-u)**2)
 d.ellipse((x-20,y-20,x+20,y+20),fill="gold")
 return im
for n in (1,2):animate(sys.argv[2],n,draw)`,
      path.join(pkg, 'scripts'),
      prep.plan,
    );
    const scene = (n) => call('scene ' + slug + ' ' + n + ' --file ' + prep.work + '/source-' + n + '.mp4');
    scene(1);
    assert.deepEqual(
      state().todo.map((s) => s.scene),
      [2],
    );
    call('render ' + slug, null, true);
    scene(2);
    assert.equal(state().stage, 'ready-to-render');
    if (mode === 'persistence') {
      write(folder + '/scenes.json', [scenes[0], { ...scenes[1], camera: 'Close-up' }]);
      const next = call('board ' + slug);
      call('auto-board ' + slug + ' ' + next.revision);
      assert.equal(state().stage, 'prepare-media');
      assert.equal(call('prepare ' + slug).reused, true);
      assert.equal(JSON.parse(fs.readFileSync(join(prep.plan), 'utf8')).shots[1].camera, 'Close-up');
      assert.deepEqual(
        state().todo.map((x) => x.scene),
        [2],
      );
      scene(2);
    }
    write(folder + '/caption.md', 'Test caption');
    const preview = call('render ' + slug);
    assert.equal(preview.qa.frames, 24);
    assert.ok(fs.existsSync(preview.qa.review));
    assert.equal(state().stage, 'inspect');
    call('publish ' + slug + ' invalid', null, true);
    const result = call('publish ' + slug + ' ' + preview.reviewId);
    assert.equal(result.files.length, 5);
    assert.equal(state().stage, 'exported');
    assert.equal(call('publish ' + slug + ' ' + preview.reviewId).stage, 'exported');
    assert.equal(call('verify-output ' + slug).verified, 5);
    assert.equal(result.folder, 'output/Motion test' + (mode === 'approval' ? '' : ' (v2)'));
  }
  assert.deepEqual(fs.readdirSync(join('output')).sort(), ['Motion test', 'Motion test (v2)']);
  const { slug } = approve('approval', { language: 'Malay (Malaysia)' });
  const before = call('project ' + slug);
  const plan = call('online-plan ' + slug + ' Yasmin');
  assert.equal(plan.changeOfVoice, true);
  const cmd = 'online-attach ' + slug + ' ' + plan.token + ' --file sample.wav --srt ' + plan.subtitles;
  assert.match(call(cmd, null, true), /Confirm the narrator/);
  write(plan.subtitles, timed.replace('01,900', '02,300'));
  assert.match(call(cmd + ' --confirmed', null, true), /after the audio/);
  assert.equal(call('status ' + slug).stage, 'ready-to-produce');
  write(plan.subtitles, timed);
  call(cmd + ' --confirmed');
  assert.equal(call('status ' + slug).actualVoice, 'Yasmin (Oropus)');
  assert.deepEqual(call('project ' + slug), before);
  assert.equal(call('prepare ' + slug).timing, 'srt');
  const work = 'studio/public/videos/' + slug + '/production/';
  assert.equal(fs.readFileSync(join(work + 'subs.srt'), 'utf8').trim(), timed.replaceAll('\r', '').trim());
  assert.equal(call('prepare ' + slug).reused, true);
  call(cmd + ' --confirmed', null, true);
  for (const n of [1, 2])
    call(
      'scene ' +
        slug +
        ' ' +
        n +
        ' --file studio/public/videos/motion-test/production/source-' +
        n +
        '.mp4',
    );
  const preview = call('render ' + slug);
  const output = call('publish ' + slug + ' ' + preview.reviewId);
  assert.equal(output.actualVoice, plan.voice.name);
  for (const suffix of ['Cover.png', 'Caption.md', 'Transcript.txt'])
    assert.ok(output.files.some((file) => file.endsWith(' - ' + suffix)));
  assert.equal(
    fs.readFileSync(join(output.files.find((f) => f.endsWith('Transcript.txt'))), 'utf8').trim(),
    plan.script,
  );
  assert.equal(call('verify-output ' + slug).verified, 6);
});

test('v1 reindex preserves approved revisions, previous catalog and actual narrator', (t) => {
  const { call, join, write, approve } = harness(t);
  call('setup', { voice: fixture });
  const { slug, folder } = approve();
  const before = fs.readFileSync(join(folder + '/project.json'), 'utf8');
  const old = JSON.parse(fs.readFileSync(join(folder + '/reviews.json'), 'utf8'));
  delete old.scriptBy;
  delete old.boardBy;
  write(folder + '/reviews.json', old);
  write('studio/voices.json', {
    format: 'create-video/v1',
    voices: [fixture],
    defaultVoiceId: fixture.voice_id,
  });
  fs.mkdirSync(join('output/Motion test'));
  write('output/Motion test/Motion test.mp4', 'offline migration fixture');
  write('output/Motion test/Alternate - Motion test.wav', 'audio metadata fixture');
  fs.renameSync(join('.create-video/studio.sqlite'), join('.create-video/pre-import.sqlite'));
  const result = call('setup');
  assert.deepEqual(result.added, [slug]);
  assert.equal(result.selected.name, fixture.name);
  assert.equal(call('status ' + slug).actualVoice, 'Alternate');
  assert.equal(call('status ' + slug).revision, old.board);
  assert.deepEqual(call('setup').added, []);
  assert.equal(fs.readFileSync(join(folder + '/project.json'), 'utf8'), before);
  assert.equal(call('verify-output ' + slug).verified, 2);
  write('output/Motion test/Motion test.mp4', 'changed');
  assert.equal(call('status ' + slug).stage, 'repair-export');
  call('verify-output ' + slug, null, true);
});
