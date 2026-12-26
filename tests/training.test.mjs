import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { workspace } from '../.agents/skills/create-video/scripts/workspace.mjs';
import { openStore } from '../.agents/skills/create-video/scripts/store.mjs';
import { training } from '../.agents/skills/create-video/scripts/training.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const dir = join(repo, '.agents/skills/create-video/scripts');
const media = process.env.STUDIO_MEDIA_TESTS === '1';
const python =
  process.env.CREATE_VIDEO_PYTHON ||
  join(repo, '.create-video/runtime', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const voice = { name: 'Local test', voice_id: 'local_fixture' };
const topic = 'Why does the bottle sweat?';
function fixture(t) {
  const temp = fs.mkdtempSync(join(tmpdir(), 'training test '));
  const root = join(temp, 'Studio test');
  const env = { ...process.env, CREATE_VIDEO_PYTHON: python, ELEVENLABS_API_KEY: '', CI: '1' };
  const path = (file) => join(root, file);
  function run(args, input, fail = false) {
    const result = spawnSync(
      process.execPath,
      [
        join(dir, 'studio.mjs'),
        ...(Array.isArray(args) ? args : args.split(' ')),
        '--root',
        root,
        ...(input ? ['--input', '-'] : []),
      ],
      { encoding: 'utf8', cwd: temp, env, input: input ? JSON.stringify(input) : undefined },
    );
    if (fail) {
      assert.notEqual(result.status, 0, String(args));
      return result.stderr;
    }
    assert.equal(result.status, 0, String(args) + ' ' + result.stderr);
    return JSON.parse(result.stdout);
  }
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  run('setup', { voice, mode: 'approval', height: 240, width: 160, fps: 12 });
  const makeStyle = (name, pace, other = {}) => {
    const { id } = run('styles create', { name });
    run('styles review ' + id, { rules: { pace, ...other } });
    const view = run('styles preview ' + id + ' --storyboard', { topic });
    return run('styles approve ' + id + ' --confirmed', { revision: view.revision });
  };
  const start = (params = {}) => run('start', { topic, seconds: 8, ...params });
  function sample() {
    execFileSync(
      python,
      [
        '-c',
        `
from imageio_ffmpeg import get_ffmpeg_exe
import subprocess
def make(*args):
 subprocess.run([get_ffmpeg_exe(),'-y','-v','error',*args],check=True)
make('-f','lavfi','-i','color=blue:size=160x240:d=2:r=24','-f','lavfi','-i','color=orange:size=160x240:d=2:r=24','-f','lavfi','-i','sine=d=4','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0','-map','2:a','-c:v','libx264','-c:a','aac','clip test.mp4')
make('-f','lavfi','-i','sine=d=2','raw.wav')`,
      ],
      { cwd: root, env },
    );
    return path('clip test.mp4');
  }
  return { path, root, run, makeStyle, start, sample, env };
}

test('v2 backup, migration and headless library preserve ordinary projects and settings', (t) => {
  const { run, start, path, root } = fixture(t);
  const project = start();
  const db = new DatabaseSync(path(workspace(root).dbFile));
  db.exec(
    'DROP TABLE retired_styles;DROP TABLE style_jobs;DROP TABLE style_clips;DROP TABLE style_drafts;DROP TABLE style_versions;DROP TABLE video_styles;PRAGMA user_version=2',
  );
  db.close();
  const before = fs.readdirSync(path('.create-video/backups')).length;
  assert.equal(run('home training --cli').interface, 'chat');
  assert.equal(run('settings').gui, false);
  assert.deepEqual(run('project ' + project.slug), project.config);
  assert.deepEqual(run('styles list'), []);
  const copies = fs.readdirSync(path('.create-video/backups'));
  assert.equal(copies.length, before + 1);
  const backup = new DatabaseSync(path('.create-video/backups/' + copies[0]), { readOnly: true });
  assert.equal(backup.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(backup.prepare('SELECT count(*) AS n FROM projects').get().n, 1);
  backup.close();
});

test('six named styles, explicit approval, overrides, rollback, archive and independent snapshots', (t) => {
  const { run, makeStyle, start } = fixture(t);
  const x = makeStyle('Science explainer', 2, { captions: 'middle' });
  const y = makeStyle('Cinematic', 4);
  assert.equal(x.versions[0].preview.shots.length, 4);
  assert.equal(y.versions[0].preview.shots.length, 2);
  for (const name of ['Fast', 'Tutorial', 'Demo', 'Sixth']) run('styles create', { name });
  assert.equal(run('styles list').length, 6);
  assert.match(run('styles preview fast', { topic }, true), /Review/);
  assert.match(run('styles review fast', { rules: { pace: -1 } }, true), /Seconds/);
  assert.match(run('styles review fast', { rules: { color: 'alert()' } }, true), /Accent/);
  assert.match(run('styles review fast', { rules: { unknown: 'x' } }, true), /Unknown/);
  run('styles default ' + x.ref);
  const original = start();
  assert.equal(original.config.styleRef, x.ref);
  assert.equal(original.styleGuide.timing.length, 4);
  assert.equal(start({ style: 'Minimal vector' }).config.styleProfile, undefined);
  assert.equal(start({ styleRef: y.ref }).styleGuide.timing.length, 2);
  assert.equal(start({ styleOverrides: { pace: 1 } }).styleGuide.timing.length, 8);
  run('styles edit science-explainer');
  run('styles review science-explainer --rules {"pace":4}');
  const a = run('styles preview science-explainer --storyboard', { topic });
  assert.match(run('styles approve science-explainer', { revision: a.revision }, true), /Confirm/);
  run('styles review science-explainer', { rules: { pace: 3 } });
  assert.match(run('styles approve science-explainer --confirmed', { revision: a.revision }, true), /changed/);
  const b = run('styles preview science-explainer --storyboard', { topic });
  const updated = run('styles approve science-explainer --confirmed', { revision: b.revision });
  assert.equal(updated.ref, 'science-explainer@2');
  assert.equal(updated.versions[1].rules.pace, 2);
  assert.equal(run('styles activate science-explainer --version 1').current, 1);
  assert.equal(run('settings').styleRef, x.ref);
  run('styles archive science-explainer');
  assert.equal(run('settings').styleRef, null);
  assert.match(run('start', { topic, seconds: 8, styleRef: x.ref }, true), /unavailable/);
  run('styles restore science-explainer');
  assert.equal(start({ styleRef: x.ref }).config.styleProfile.rules.pace, 2);
  run('styles delete science-explainer', null, true);
  run('styles delete science-explainer --confirmed');
  assert.equal(run('styles create', { name: 'Science explainer' }).id, 'science-explainer-2');
  assert.deepEqual(run('project ' + original.slug), original.config);
});

test(
  'analyses the selected segment, preserves references locally, and validates opt-in AI suggestions',
  { skip: !media },
  (t) => {
    const { run, path, sample, start } = fixture(t);
    const original = sample();
    const before = fs.readFileSync(original);
    run('styles create --name Test');
    const add = [
      'styles',
      'add',
      'test',
      '--file',
      original,
      '--start',
      '0.5',
      '--end',
      '3.5',
      '--use',
      'pacing,colour,story',
    ];
    assert.equal(run(add).clips[0].duration, 3);
    const first = run('styles show test').clips[0];
    run('styles configure test', { clips: [{ key: first.key, note: 'Use the first cut' }] });
    assert.match(run(add, null, true), /already/);
    assert.match(run(['styles', 'add', 'test', '--file', original, '--end', '65'], null, true), /60 seconds/);
    fs.writeFileSync(path('bad.mp4'), 'corrupt');
    assert.match(run('styles add test --file bad.mp4', null, true), /decode/);
    assert.equal(fs.readdirSync(path('.create-video/styles/test/clips')).length, 2);
    run(['styles', 'add', 'test', '--file', original]);
    const state = run('styles analyse test');
    const c = state.clips[0];
    assert.equal(c.note, 'Use the first cut');
    assert.deepEqual(c.analysis.cuts, [1.5]);
    assert.equal(c.analysis.samples.length, 6);
    assert.equal(c.analysis.medianShot, 1.5);
    assert.ok(fs.existsSync(path(c.sheet)));
    assert.ok(!state.draft.suggestions.motion.some((p) => p.clip === c.key));
    assert.match(run('styles review test', { rules: { pace: 2 } }, true), /Choose a source/);
    const revision = state.revision;
    assert.match(run('styles evidence test', { revision }, true), /Confirm/);
    const evidence = run('styles evidence test --confirmed', { revision });
    assert.equal(evidence.clips[0].file, undefined);
    const ai = (rules) => ({ revision, suggestions: [{ clip: c.key, at: 1, rules }] });
    assert.match(run('styles suggest test', ai({ captions: 'middle' }), true), /excluded/);
    const input = ai({ hook: 'Start with a question' });
    const aiState = run('styles suggest test', input);
    assert.equal(aiState.draft.reviewed, false);
    assert.match(run('styles suggest test', input, true), /changed/);
    run('styles review test', {
      rules: { pace: 1.5, hook: 'Start with a question' },
      sources: { pace: c.key, hook: c.key },
    });
    const p = run('styles preview test', { topic });
    assert.equal(p.draft.preview.seconds, 8);
    assert.ok(fs.statSync(path(p.draft.preview.file)).size > 1000);
    const v = run('styles approve test --confirmed', { revision: p.revision });
    run('styles purge test --confirmed');
    assert.ok(!fs.existsSync(path(c.sheet)) && !fs.existsSync(path(c.file)));
    assert.ok(fs.existsSync(path(p.draft.preview.file)));
    assert.deepEqual(fs.readFileSync(original), before);
    const project = start({ styleRef: v.ref });
    assert.equal(project.config.styleProfile.rules.hook, 'Start with a question');
    assert.equal(JSON.stringify(project.config).includes('clip test.mp4'), false);
  },
);

test(
  'cancelling a media worker clears partial files and keeps a retryable draft',
  { skip: !media },
  async (t) => {
    const { root, run, path } = fixture(t);
    run('styles create --name Demo');
    run('styles review demo', { rules: { pace: 1 } });
    const w = workspace(root);
    const db = await openStore(w);
    try {
      const job = training(w, db, 'preview', 'demo', { topic });
      assert.ok((await training(w, db, 'show', 'demo')).job);
      await assert.rejects(training(w, db, 'archive', 'demo'), /already running/);
      await training(w, db, 'cancel', 'demo');
      await assert.rejects(job, /Cancelled/);
      assert.equal((await training(w, db, 'show', 'demo')).job, null);
      assert.equal(fs.readdirSync(path('.create-video/styles/demo/previews')).length, 0);
      assert.equal(run('styles preview demo --storyboard', { topic }).draft.preview.shots.length, 8);
    } finally {
      db.close();
    }
  },
);

test('styled storyboard, subtitles, camera, QA, export import and revision impact', { skip: !media }, (t) => {
  const { run, start, makeStyle, path, sample } = fixture(t);
  const source = sample();
  const a = makeStyle('Short', 1, {
    motion: 'push-in',
    captions: 'middle',
    words: 1,
    color: '#226aff',
    size: 'large',
  });
  const b = makeStyle('Wide', 2, { motion: 'pan-left', words: 2 });
  const c = makeStyle('New', 2, { hook: 'Lead with the result' });
  const { slug, folder } = start({ seconds: 2, styleRef: a.ref });
  fs.writeFileSync(path(folder + '/brief.md'), 'Test direction');
  fs.writeFileSync(path(folder + '/script.md'), 'One two. Three four.');
  fs.writeFileSync(
    path(folder + '/scenes.json'),
    JSON.stringify(
      ['One two.', 'Three four.'].map((vo) => ({ ms: 1000, vo, camera: 'Fixed', visual: 'Ball' })),
    ),
  );
  const status = () => run('status ' + slug);
  run('approve-script ' + slug + ' ' + status().revision);
  function board() {
    const result = run('board ' + slug);
    assert.match(fs.readFileSync(path(folder + '/storyboard.md'), 'utf8'), new RegExp(result.styleGuide.ref));
    run('approve-board ' + slug + ' ' + result.revision);
    return result;
  }
  assert.equal(board().styleGuide.timing.length, 2);
  run('attach ' + slug + ' --file raw.wav', { voice, existing: true });
  const prep = run('prepare ' + slug);
  assert.equal(prep.captions, 4);
  assert.equal(JSON.parse(fs.readFileSync(path(prep.plan))).styleGuide.ref, a.ref);
  const scene = (n) => run(['scene', slug, String(n), '--file', 'clip test.mp4']);
  scene(1);
  scene(2);
  const render = run('render ' + slug);
  assert.equal(render.qa.frames, 24);
  assert.equal(render.qa.style.ref, a.ref);
  assert.equal(render.qa.style.maxWordsPerCue, 1);
  assert.equal(render.qa.style.placement, 'middle');
  assert.ok(Array.isArray(render.qa.style.estimatedCuts));
  const exp = run('publish ' + slug + ' ' + render.reviewId);
  const oldMovie = path(exp.files.find((f) => f.endsWith('.mp4')));
  run('styles create --name Export');
  const imported = run('styles add export --project ' + slug);
  assert.equal(imported.clips[0].duration, 2);
  run('styles delete export --confirmed');
  assert.ok(fs.existsSync(oldMovie) && fs.existsSync(source));
  const request = 'styles apply ' + b.ref + ' --project ' + slug;
  assert.equal(run(request).changed, false);
  assert.equal(status().stage, 'exported');
  assert.equal(run(request + ' --confirmed').review, 'storyboard');
  assert.equal(status().stage, 'build-board');
  assert.equal(board().styleGuide.deviations.length, 2);
  assert.equal(status().stage, 'prepare-media');
  assert.equal(run('prepare ' + slug).captions, 2);
  assert.equal(status().todo.length, 2);
  scene(1);
  scene(2);
  assert.equal(run('render ' + slug).qa.style.shotDeviations.length, 2);
  run('styles apply ' + c.ref + ' --project ' + slug + ' --confirmed');
  assert.equal(status().stage, 'review-script');
  assert.ok(fs.existsSync(oldMovie));
});

test('localhost upload is bounded, origin checked and shared with the CLI', { skip: !media }, async (t) => {
  const { run, sample, root, env, path } = fixture(t);
  const source = fs.readFileSync(sample());
  const url = execFileSync(
    process.execPath,
    [join(dir, 'dashboard.mjs'), '--root', root, '--port', '0', '--background', '--page', 'training'],
    { encoding: 'utf8', env },
  ).trim();
  assert.match(url, /\/#training$/);
  const host = new URL(url).origin;
  const headers = { 'X-Studio': '1', Origin: host, 'Content-Type': 'application/json' };
  const call = async (op, id, value, confirmed = false) => {
    const response = await fetch(host + '/api/action', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'style', op, id, value, confirmed }),
    });
    const body = await response.json();
    assert.equal(response.status, 200, body.error);
    return body;
  };
  try {
    for (const name of ['training.js', 'training.css'])
      assert.equal((await fetch(host + '/' + name)).status, 200);
    const entry = await call('create', null, { name: 'Local browser' });
    const { id, revision } = entry;
    const upload = (body, origin = host) =>
      fetch(host + '/api/reference', {
        method: 'POST',
        headers: {
          ...headers,
          Origin: origin,
          'Content-Type': 'application/octet-stream',
          'X-Reference': encodeURIComponent(
            JSON.stringify({ id, revision, name: 'Blue • clip.mp4', start: 1, end: 3 }),
          ),
        },
        body,
      });
    assert.equal((await upload(source, 'https://unrelated.invalid')).status, 403);
    assert.equal((await upload(Buffer.from('bad'))).status, 400);
    assert.equal((await upload(source)).status, 200);
    assert.ok(!fs.readdirSync(path('.create-video/requests')).some((f) => f.startsWith('reference-')));
    const state = run('styles show ' + id);
    assert.equal(state.clips[0].duration, 2);
    await call('analyse', id, { revision: state.revision });
    const data = await call('show', id);
    assert.ok(data.clips[0].file.startsWith('/media/'));
    assert.equal((await fetch(host + data.clips[0].file, { headers: { Range: 'bytes=0-4' } })).status, 206);
    assert.equal((await fetch(host + data.clips[0].sheet)).status, 200);
    await call('review', id, { revision: data.revision, rules: { pace: 2 } });
    const v = await call('preview', id, { topic });
    await call('approve', id, { revision: v.revision }, true);
    assert.equal(run('styles list')[0].current, 1);
    await call('purge', id, {}, true);
    assert.equal((await fetch(host + data.clips[0].file)).status, 404);
    assert.equal((await fetch(host + data.clips[0].sheet)).status, 404);
  } finally {
    run('settings gui off');
  }
});
