import fs from 'node:fs';
import { check, field, hash, media, slugify, source } from './workspace.mjs';
import { validate } from './store.mjs';

export function start(w, store, input) {
  const { topic, angle, seconds, duration, ...overrides } = input;
  const title = field(topic, 'topic');
  const config = validate({ ...store.settings(), ...overrides }, w);
  check(config.mode !== 'ask', 'Pilih approval atau persistence.');
  check(config.voice, 'Pilih suara dahulu.');
  const choice = duration ?? config.duration;
  const length = seconds ?? (typeof choice === 'number' ? choice : null);
  check(
    choice === 'best' || choice === 'custom' || (Number.isSafeInteger(choice) && choice === length),
    'Semak durasi.',
  );
  check(
    Number.isSafeInteger(length) && length > 0 && Number.isSafeInteger(length * 1000),
    'Masukkan sasaran dalam saat bulat positif.',
  );
  const brief = {
    topic: title,
    duration: typeof choice === 'number' && ![30, 60].includes(choice) ? 'custom' : choice,
    seconds: length,
    platform: config.platform,
    language: config.language,
    voice: config.voice,
    ...(angle ? { angle: field(angle, 'angle') } : {}),
  };
  config.duration = typeof choice === 'number' ? choice : choice === 'best' ? 'best' : length;
  const base = slugify(title),
    snapshot = store.snapshot(config);
  let slug = base;
  for (
    let n = 2;
    w.has(source + '/' + slug) ||
    w.has(media + '/' + slug) ||
    store.get('SELECT slug FROM projects WHERE slug=?', slug);
    n++
  )
    slug = base + '-' + n;
  const folder = source + '/' + slug;
  store.register(slug, brief, snapshot);
  fs.mkdirSync(w.path(folder));
  fs.mkdirSync(w.path(media + '/' + slug));
  w.write(folder + '/project.json', brief);
  return { slug, folder, brief, config: snapshot, stage: 'draft-script' };
}

function renderBoard(brief, script, scenes) {
  check(Array.isArray(scenes) && scenes.length, 'Masukkan sekurang-kurangnya satu babak.');
  const clean = (text) => text.replace(/\s+/gu, ' ').trim();
  const cell = (text) => text.replaceAll('|', '\\|');
  const words = [];
  const rows = [];
  let elapsed = 0;
  for (const [index, scene] of scenes.entries()) {
    const label = `Babak ${index + 1}`;
    check(Number.isSafeInteger(scene?.ms) && scene.ms > 0, `${label} perlukan ms positif.`);
    const vo = scene.vo === '' ? '' : field(scene.vo, `${label} VO`);
    const visual = field(scene.visual, `${label} visual`);
    const camera = field(scene.camera, `${label} kamera`);
    words.push(vo);
    const from = elapsed;
    elapsed += scene.ms;
    rows.push(
      `| ${index + 1} | ${from / 1000}–${elapsed / 1000} | ${cell(vo) || '—'} | ${cell(visual)} | ${cell(camera)} |`,
    );
  }
  check(elapsed === brief.seconds * 1000, `Jumlah babak ${elapsed / 1000}s. Sasaran ${brief.seconds}s.`);
  check(
    clean(words.join(' ')) === clean(script),
    'VO mesti sama dengan skrip yang diluluskan, ikut urutan.',
  );
  return [
    `# ${brief.topic}`,
    '',
    `${brief.seconds} saat · ${brief.platform} · ${brief.language} · ${brief.voice.name}`,
    '',
    '| Babak | Saat | Suara latar | Visual dan aksi | Kamera |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

export function story(w, store, slug, action = 'status', revision) {
  const config = store.project(slug);
  const folder = source + '/' + slug,
    brief = w.json(folder + '/project.json');
  const file = folder + '/reviews.json',
    board = folder + '/storyboard.md',
    scenes = folder + '/scenes.json';
  const state = w.has(file) ? w.json(file) : {};
  const facts = w.read(folder + '/brief.md')?.trim(),
    script = w.read(folder + '/script.md')?.trim();
  const auto = config.mode === 'persistence';
  const result = { slug, folder, mode: config.mode };
  const stop = (stage, message, rev) => {
    check(action === 'status' || (action === 'board' && stage === 'review-board'), message);
    return { ...result, stage, revision: rev };
  };
  const allowed = (kind, id) =>
    store.get('SELECT decision FROM reviews WHERE slug=? AND kind=? AND revision=?', slug, kind, id)
      ?.decision;
  function decide(kind, id) {
    const decision = auto ? 'automatic' : 'human';
    check(action === (auto ? 'auto-' : 'approve-') + kind, 'Mod semakan tidak sepadan dengan projek.');
    check(id === revision, 'Revisi berubah. Semak versi terkini dahulu.');
    store.review(slug, kind, id, decision);
    state[kind] = id;
    state[kind + 'By'] = decision;
    w.write(file, state);
  }
  if (!facts || !script) return stop('draft-script', 'Lengkapkan brief dan skrip dahulu.');
  const scriptId = hash(brief, facts, script);
  if (['approve-script', 'auto-script'].includes(action)) {
    if (state.script !== scriptId) {
      delete state.board;
      delete state.boardBy;
      delete state.builtFor;
    }
    decide('script', scriptId);
    return { ...result, stage: 'build-board', scriptId };
  }
  if (state.script !== scriptId || !allowed('script', scriptId))
    return stop('review-script', 'Semak skrip terkini dahulu.', scriptId);
  result.scriptId = scriptId;
  if (action === 'board') {
    const content = renderBoard(brief, script, w.json(scenes)),
      previous = w.read(board);
    check(
      previous === null || previous === content || hash(previous) === state.generated,
      'Storyboard diubah. Arkib dan selaraskan suntingan dalam scenes.json dahulu.',
    );
    if (state.generated !== hash(content)) {
      delete state.board;
      delete state.boardBy;
    }
    w.write(board, content);
    state.generated = hash(content);
    state.builtFor = scriptId;
    w.write(file, state);
  }
  const content = w.read(board);
  if (
    state.builtFor !== scriptId ||
    !content ||
    !w.has(scenes) ||
    state.generated !== hash(content) ||
    content !== renderBoard(brief, script, w.json(scenes))
  )
    return stop('build-board', 'Bina dan semak storyboard terkini dahulu.');
  const boardId = hash(scriptId, content);
  if (['approve-board', 'auto-board'].includes(action)) decide('board', boardId);
  if (state.board !== boardId || !allowed('board', boardId))
    return stop('review-board', 'Semak storyboard dahulu.', boardId);
  return {
    ...result,
    revision: boardId,
    stage: 'approved',
    scriptDecision: allowed('script', scriptId),
    boardDecision: allowed('board', boardId),
  };
}
