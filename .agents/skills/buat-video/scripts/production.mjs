import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { check, checksum, fileTitle, hash, home, media, now, voice } from './workspace.mjs';
import { recordingKey } from './narration.mjs';
import { render } from './runtime.mjs';
import { story } from './story.mjs';
import { directions } from './style-profile.mjs';

export function context(w, store, slug, review = story(w, store, slug)) {
  check(review.stage === 'approved', 'Review the latest script and storyboard first.');
  const { folder, revision } = review;
  const brief = w.json(folder + '/project.json'),
    config = store.project(slug);
  config.voice = voice(brief.voice);
  const script = w.read(folder + '/script.md').trim(),
    id = recordingKey(config, script);
  const mediaDir = media + '/' + slug,
    work = mediaDir + '/production';
  const scenes = w.json(folder + '/scenes.json');
  let ms = 0,
    last = 0;
  const frames = scenes.map((scene) => {
    ms += scene.ms;
    const next = Math.round((ms * config.fps) / 1000),
      count = next - last;
    last = next;
    return count;
  });
  const recording = store.get('SELECT * FROM recordings WHERE slug=? AND id=?', slug, id);
  const params = { config, seconds: brief.seconds, frames, scenes };
  return {
    w,
    store,
    slug,
    folder,
    work,
    mediaDir,
    review,
    config,
    brief,
    script,
    revision,
    frames,
    scenes,
    recording,
    id,
    params,
  };
}

function checkpoint(ctx, step, revision, file) {
  const { w, store, slug } = ctx;
  const digest = checksum(w.path(file));
  store.run('INSERT OR REPLACE INTO checkpoints VALUES(?,?,?,?,?)', slug, step, revision, file, digest);
}
function matches(ctx, step, revision) {
  const { w, store, slug } = ctx;
  const c = store.get('SELECT * FROM checkpoints WHERE slug=? AND step=?', slug, step);
  return Boolean(c && c.revision === revision && w.has(c.file) && checksum(w.path(c.file)) === c.digest);
}
function audioKey(ctx) {
  const { recording, w, scenes } = ctx;
  if (!recording?.file) return null;
  return hash(
    recording.digest,
    w.read(recording.file + '.json'),
    scenes.map((s) => [s.ms, s.vo]),
    ...(ctx.config.styleProfile ? [ctx.config.styleProfile.rules.words ?? 5] : []),
  );
}
function sceneKey(ctx, n) {
  const { config, recording, scenes, frames } = ctx;
  return hash(
    scenes[n - 1],
    frames[n - 1],
    recording?.digest,
    config.actor,
    config.width,
    config.height,
    config.fps,
    ...(config.styleProfile ? [config.styleProfile] : []),
  );
}
function jobPath(ctx) {
  return home + '/work/' + ctx.slug + '-' + ctx.revision;
}
function reviewManifest(ctx) {
  return jobPath(ctx) + '/review.json';
}

export function status(w, store, slug) {
  const review = story(w, store, slug);
  if (review.stage !== 'approved') return review;
  const ctx = context(w, store, slug, review);
  const { recording, revision, frames, config } = ctx;
  const run = store.get('SELECT * FROM runs WHERE slug=? AND revision=?', slug, revision);
  const base = {
    ...review,
    storyboard: 'approved',
    voice: config.voice,
    actualVoice: recording?.voice,
    character: config.actor?.name ?? null,
  };
  if (run?.state === 'exported') {
    const files = store.all('SELECT file,bytes FROM artifacts WHERE slug=? AND revision=?', slug, revision);
    const missing = files.filter((f) => !w.has(f.file) || fs.statSync(w.path(f.file)).size !== f.bytes);
    return {
      ...base,
      stage: missing.length ? 'repair-export' : 'exported',
      output: run.folder,
      actualVoice: run.actualVoice,
      files: files.map((f) => f.file),
      missing,
    };
  }
  if (run?.state === 'publishing') return { ...base, stage: 'publishing', output: run.folder };
  const pending = store.get("SELECT id FROM recordings WHERE slug=? AND state='pending'", slug);
  if (pending) return { ...base, stage: 'recording-pending', recording: pending.id };
  if (!recording) return { ...base, stage: 'ready-to-produce', characters: Array.from(ctx.script).length };
  if (!w.has(recording.file) || checksum(w.path(recording.file)) !== recording.digest)
    return { ...base, stage: 'repair-audio', file: recording.file };
  const key = audioKey(ctx);
  if (!matches(ctx, 'voice', key) || !matches(ctx, 'subtitles', key) || !matches(ctx, 'plan', revision))
    return { ...base, stage: 'prepare-media' };
  const todo = frames
    .map((count, i) => ({ scene: i + 1, frames: count }))
    .filter((c) => !matches(ctx, 'scene-' + c.scene, sceneKey(ctx, c.scene)));
  if (todo.length) return { ...base, stage: 'render-scenes', todo };
  if (w.has(reviewManifest(ctx))) {
    const preview = w.json(reviewManifest(ctx));
    if (preview.inputs === inputDigest(ctx))
      return { ...base, stage: 'inspect', reviewId: preview.reviewId, qa: preview.qa };
  }
  return { ...base, stage: 'ready-to-render' };
}
function inputDigest(ctx) {
  const { w, store, slug, revision, mediaDir, folder, config } = ctx;
  const paths = [
    folder + '/caption.md',
    mediaDir + '/cover.png',
    mediaDir + '/music.wav',
    mediaDir + '/sfx.wav',
    config.watermark,
    config.font,
  ];
  return hash(
    revision,
    store.all('SELECT * FROM checkpoints WHERE slug=? ORDER BY step', slug),
    paths.map((p) => (p && w.has(p) ? checksum(w.path(p)) : null)),
  );
}

export function prepare(ctx) {
  const { w, work, params, recording } = ctx;
  check(
    recording?.state === 'ready' && checksum(w.path(recording.file)) === recording.digest,
    'Attach a valid recording.',
  );
  const key = audioKey(ctx);
  w.mkdir(work);
  for (const f of ['raw.wav', 'voice.wav', 'subs.srt']) w.path(work + '/' + f);
  const result =
    matches(ctx, 'voice', key) && matches(ctx, 'subtitles', key)
      ? { reused: true }
      : render(w, 'prepare', {
          ...params,
          work: w.path(work),
          audio: w.path(recording.file),
          alignment: w.has(recording.file + '.json') ? w.json(recording.file + '.json') : null,
        });
  checkpoint(ctx, 'voice', key, work + '/voice.wav');
  checkpoint(ctx, 'subtitles', key, work + '/subs.srt');
  const { width, height, fps, style, actor } = ctx.config;
  const plan = work + '/shots.json';
  w.write(plan, {
    width,
    height,
    fps,
    style: ctx.config.styleProfile?.name || style,
    styleGuide: directions(ctx.config, ctx.brief.seconds, ctx.scenes),
    actor,
    shots: ctx.scenes.map((s, i) => ({
      ...s,
      frames: ctx.frames[i],
      styleRules: ctx.config.styleProfile?.rules,
    })),
  });
  checkpoint(ctx, 'plan', ctx.revision, plan);
  return { ...result, work, frames: ctx.frames, plan };
}
export function saveScene(ctx, n, file) {
  const { w, work, frames, config } = ctx;
  check(matches(ctx, 'voice', audioKey(ctx)) && matches(ctx, 'plan', ctx.revision), 'Run prepare first.');
  check(Number.isSafeInteger(n) && frames[n - 1] > 0, 'Check scene number and duration.');
  const step = 'scene-' + n,
    target = work + '/' + step + '.mp4',
    temp = work + '/' + randomUUID() + '.mp4';
  check(w.path(file) !== w.path(target), 'Select a separate source clip.');
  try {
    const info = render(w, 'scene', {
      config,
      source: w.path(file),
      frames: frames[n - 1],
      destination: w.path(temp),
    });
    fs.renameSync(w.path(temp), w.path(target));
    checkpoint(ctx, step, sceneKey(ctx, n), target);
    return { step, file: target, ...info };
  } finally {
    fs.rmSync(w.path(temp), { force: true });
  }
}

function folderName(ctx) {
  const { w, store, config, brief } = ctx;
  const name = fileTitle(brief.topic);
  w.mkdir(config.output);
  const occupied = new Set(
    [
      ...fs.readdirSync(w.path(config.output)).map((n) => config.output + '/' + n),
      ...store.all('SELECT folder FROM runs').map((r) => r.folder),
    ].map((x) => x.normalize('NFC').toLowerCase()),
  );
  let target = name;
  for (let i = 2; occupied.has((config.output + '/' + target).toLowerCase()); i++)
    target = name + ' (v' + i + ')';
  return target;
}
function stagedFiles(w, dir) {
  return fs
    .readdirSync(w.path(dir))
    .filter((name) => name !== '.DS_Store')
    .sort()
    .map((name) => ({ name, digest: checksum(w.path(dir + '/' + name)) }));
}

export function makeExport(ctx) {
  const { w, store, slug, work, params, config, mediaDir, folder, recording } = ctx;
  const current = status(w, store, slug);
  if (current.stage === 'exported') return current;
  check(['ready-to-render', 'inspect'].includes(current.stage), 'Current stage: ' + current.stage);
  const inputs = inputDigest(ctx);
  const name = folderName(ctx),
    staging = jobPath(ctx) + '/stage-' + randomUUID();
  const cover = mediaDir + '/cover.png';
  const voiceName = fileTitle(recording.voice.split(/\s+[-–—]\s+/)[0]).slice(0, 22);
  const paths = {};
  for (const k of ['sfx', 'music'])
    if (config[k]) {
      const rel = mediaDir + '/' + k + '.wav';
      check(w.has(rel), 'Provide ' + rel);
      paths[k] = w.path(rel);
    }
  for (const k of ['font', 'watermark']) if (config[k]) paths[k] = w.path(config[k]);
  for (const f of ['clips.txt', 'review.jpg']) w.path(work + '/' + f);
  w.mkdir(staging);
  let qa;
  try {
    qa = render(w, 'export', {
      ...params,
      ...paths,
      stage: w.path(staging),
      work: w.path(work),
      name,
      voice: voiceName,
      cover: w.has(cover) ? w.path(cover) : null,
    });
    if (config.styleProfile) {
      const guide = directions(config, ctx.brief.seconds, ctx.scenes);
      qa.style = { ...qa.style, ref: guide.ref, notes: guide.notes, shotDeviations: guide.deviations };
    }
    if (
      config.saveSrt &&
      w.has(recording.file + '.json') &&
      w.json(recording.file + '.json').type === 'srt'
    ) {
      const suffix = /^(bm|ms|malay|bahasa melayu|bahasa malaysia)/i.test(config.language)
        ? 'Transkrip'
        : 'Transcript';
      w.write(staging + '/' + name + ' - ' + suffix + '.txt', ctx.script + '\n');
    }
    if (config.saveCaption)
      w.write(
        staging +
          '/' +
          name +
          (/^(bm|ms|malay|bahasa melayu)/i.test(config.language) ? ' - Kapsyen.md' : ' - Caption.md'),
        w.read(folder + '/caption.md') ||
          [ctx.brief.topic, ctx.script, config.cta].filter(Boolean).join('\n\n') + '\n',
      );
    check(inputDigest(ctx) === inputs, 'Inputs changed. Render again.');
    const files = stagedFiles(w, staging);
    const reviewId = hash(inputs, files);
    const preview = { inputs, qa, files, reviewId, staging, output: config.output + '/' + name };
    w.write(reviewManifest(ctx), preview);
    return { stage: 'inspect', ...preview };
  } catch (e) {
    fs.rmSync(w.path(staging), { recursive: true, force: true });
    throw e;
  }
}

export function publish(ctx, reviewId) {
  const { w, store, slug, revision, recording } = ctx;
  const current = status(w, store, slug);
  if (current.stage === 'exported') return current;
  check(['inspect', 'publishing'].includes(current.stage), 'Inspect the render first.');
  const preview = w.json(reviewManifest(ctx));
  const { staging, output, inputs, files } = preview;
  check(
    staging.startsWith(jobPath(ctx) + '/stage-') && staging.split('/').length === 4,
    'Invalid staging directory.',
  );
  check(
    output.startsWith(ctx.config.output + '/') &&
      output.split('/').length === ctx.config.output.split('/').length + 1,
    'Invalid target folder.',
  );
  check(
    inputs === inputDigest(ctx) && reviewId === hash(inputs, files) && preview.reviewId === reviewId,
    'Inputs changed. Check the latest render.',
  );
  const moved = !w.has(staging);
  check(!moved || (current.stage === 'publishing' && current.output === output), 'Staging folder missing.');
  check(hash(stagedFiles(w, moved ? output : staging)) === hash(files), 'Export files changed.');
  if (!moved) {
    check(!w.has(output), 'Folder already in use. Render a new version.');
    if (current.stage !== 'publishing') {
      store.run(
        "INSERT INTO runs VALUES(?,?,?,'publishing',?,?)",
        slug,
        revision,
        output,
        recording.voice,
        now(),
      );
    } else check(current.output === output, 'Check the export destination.');
    fs.renameSync(w.path(staging), w.path(output));
  }
  const done = store.transaction(() => store.finish(slug, revision, output, recording.voice));
  return { stage: 'exported', ...done };
}
