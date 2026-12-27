import fs from 'node:fs';
import { check, field, hash, media, slugify, source } from './workspace.mjs';
import { applySettings } from './store.mjs';
import { directions, describeRules } from './style-profile.mjs';
import { defaultNarrator } from './online.mjs';
import { copyAttachments, readAttachments } from './attachments.mjs';

export function start(w, store, input) {
  const { topic, angle, seconds, duration, styleOverrides, characterVersion, attachmentId, ...overrides } = input;
  const title = field(topic, 'topic');
  if (characterVersion !== undefined)
    check(
      overrides.character && Number.isSafeInteger(characterVersion) && characterVersion > 0,
      'Provide a character ID and a positive integer characterVersion.',
    );
  check(!Object.hasOwn(overrides, 'gui'), 'Use settings gui on or off for this studio.');
  if (overrides.style && !Object.hasOwn(overrides, 'styleRef')) overrides.styleRef = null;
  const config = applySettings(store.settings(), overrides, w);
  check(config.mode !== 'ask', 'Choose approval or persistence.');
  // An explicit recording or narrator for this video takes priority over studio defaults.
  check(
    !(overrides.voice && overrides.voiceSource === 'browser'),
    'Use browserVoice for a browser narrator.',
  );
  if (overrides.voice && !overrides.voiceSource) config.voiceSource = 'auto';
  if (overrides.browserVoice != null) {
    check(!overrides.voice && overrides.voiceSource !== 'elevenlabs', 'Choose only one narrator.');
    config.voiceSource = 'browser';
  }
  config.voice = defaultNarrator(config);
  check(config.voice, 'Select a voice matching the video language.');
  if (config.voice.voice_id.startsWith('oropus_')) {
    config.voiceSource = 'browser';
    config.model = null;
  }
  const choice = duration ?? config.duration;
  const length = seconds ?? (typeof choice === 'number' ? choice : null);
  check(
    choice === 'best' || choice === 'custom' || (Number.isSafeInteger(choice) && choice === length),
    'Check duration.',
  );
  check(
    Number.isSafeInteger(length) && length > 0 && Number.isSafeInteger(length * 1000),
    'Provide a positive integer duration in seconds.',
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
    snapshot = store.snapshot(config, styleOverrides, characterVersion);
  const styleGuide = directions(snapshot, length);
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
  const items = attachmentId == null ? [] : readAttachments(w, attachmentId);
  fs.mkdirSync(w.path(folder));
  try {
    if (items.length) {
      const attachments = copyAttachments(w, slug, items);
      Object.assign(brief, { attachmentId, attachments });
      Object.assign(snapshot, { attachmentId, attachments });
    }
    store.register(slug, brief, snapshot);
    w.write(folder + '/project.json', brief);
    fs.mkdirSync(w.path(media + '/' + slug));
  } catch (error) {
    // This invocation exclusively created the source directory. Never remove a prior project.
    fs.rmSync(w.path(folder), { recursive: true, force: true });
    throw error;
  }
  return { slug, folder, brief, config: snapshot, styleGuide, stage: 'draft-script' };
}

function renderBoard(brief, script, scenes, profile) {
  check(Array.isArray(scenes) && scenes.length, 'Provide at least one scene.');
  const clean = (text) => text.replace(/\s+/gu, ' ').trim();
  const cell = (text) => text.replaceAll('|', '\\|');
  const words = [];
  const rows = [];
  let elapsed = 0;
  for (const [index, scene] of scenes.entries()) {
    const label = `Scene ${index + 1}`;
    check(Number.isSafeInteger(scene?.ms) && scene.ms > 0, `${label} requires positive ms.`);
    const vo = scene.vo === '' ? '' : field(scene.vo, `${label} VO`);
    const visual = field(scene.visual, `${label} visual`);
    const camera = field(scene.camera, `${label} camera`);
    words.push(vo);
    const from = elapsed;
    elapsed += scene.ms;
    rows.push(
      `| ${index + 1} | ${from / 1000}–${elapsed / 1000} | ${cell(vo) || '—'} | ${cell(visual)} | ${cell(camera)} |`,
    );
  }
  check(
    elapsed === brief.seconds * 1000,
    `Total scene duration ${elapsed / 1000}s. Target ${brief.seconds}s.`,
  );
  check(clean(words.join(' ')) === clean(script), 'Narration must match the approved script in order.');
  return [
    `# ${brief.topic}`,
    '',
    `${brief.seconds} seconds · ${brief.platform} · ${brief.language} · ${brief.voice.name}`,
    '',
    ...(profile ? [profile.name + ' [' + profile.ref + '] · ' + describeRules(profile.rules), ''] : []),
    '| Scene | Seconds | Narration | Visuals and action | Camera |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

// An approved board may have localized column headings from a previous release.
// Check the saved hashes first. Every scene and its timing must still match.
function matchesBoard(content, expected, approved) {
  if (content === expected) return true;
  if (!approved) return false;
  const normalize = (board) =>
    board
      .replace(/^(\d+) \p{L}+ · /mu, '$1 seconds · ')
      .replace(/^\|[^\n]+\|\n(?=\| --- \|)/m, '');
  return normalize(content) === normalize(expected);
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
    check(action === (auto ? 'auto-' : 'approve-') + kind, 'Review mode differs from project mode.');
    check(id === revision, 'Revision changed. Review the current version first.');
    store.review(slug, kind, id, decision);
    state[kind] = id;
    state[kind + 'By'] = decision;
    w.write(file, state);
  }
  if (!facts || !script) return stop('draft-script', 'Complete the brief and script first.');
  const hook = config.styleProfile?.rules.hook;
  const scriptId = hook ? hash(brief, facts, script, hook) : hash(brief, facts, script);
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
    return stop('review-script', 'Review the current script first.', scriptId);
  result.scriptId = scriptId;
  if (action === 'board') {
    const content = renderBoard(brief, script, w.json(scenes), config.styleProfile),
      previous = w.read(board);
    check(
      previous === null || previous === content || hash(previous) === state.generated,
      'Storyboard changed. Archive and reconcile edits in scenes.json first.',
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
    !matchesBoard(
      content,
      renderBoard(brief, script, w.json(scenes), config.styleProfile),
      state.board === hash(scriptId, content),
    )
  )
    return stop('build-board', 'Build and review the current storyboard first.');
  if (config.styleProfile) result.styleGuide = directions(config, brief.seconds, w.json(scenes));
  const boardId = hash(scriptId, content);
  if (['approve-board', 'auto-board'].includes(action)) decide('board', boardId);
  if (state.board !== boardId || !allowed('board', boardId))
    return stop('review-board', 'Review the storyboard first.', boardId);
  return {
    ...result,
    revision: boardId,
    stage: 'approved',
    scriptDecision: allowed('script', scriptId),
    boardDecision: allowed('board', boardId),
  };
}
