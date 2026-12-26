import fs from 'node:fs';
import { resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { check, checksum, field, isSlug, now, slugify } from './workspace.mjs';
import { runtimePython } from './runtime.mjs';
import { cleanRules, fields, groups, resolveStyle, shotPlan } from './style-profile.mjs';

export const maxReferenceBytes = 256 * 1024 * 1024;
const worker = fileURLToPath(new URL('training.py', import.meta.url));
const uid = () => randomUUID().replaceAll('-', '');
const text = (value, key, max = 280) => {
  if (value == null || value === '') return '';
  const str = field(value, key);
  check(str.length <= max, 'Shorten ' + key + ' to ' + max + ' characters.');
  return str;
};
const item = (row) => (row ? JSON.parse(row.value) : null);
const folder = (w, id) => w.home + '/styles/' + id;
const clipPath = (w, id, clip) => folder(w, id) + '/clips/' + clip;
const samplePath = (w, id, key) => folder(w, id) + '/previews/' + key;
const defaultDraft = () => ({ stage: 'draft', rules: {}, suggestions: {}, primary: null, notes: '' });
const saveDraft = (db, id, value) =>
  db.run('INSERT OR REPLACE INTO style_drafts VALUES(?,?)', id, JSON.stringify(value));
const saveClip = (db, id, clip) =>
  db.run(
    'INSERT INTO style_clips VALUES(?,?,?) ON CONFLICT(id,clip) DO UPDATE SET value=excluded.value',
    id,
    clip.key,
    JSON.stringify(clip),
  );
const readDraft = (db, id) => item(db.get('SELECT value FROM style_drafts WHERE id=?', id));
const readClips = (db, id) => db.all('SELECT value FROM style_clips WHERE id=? ORDER BY rowid', id).map(item);
const versions = (db, id) =>
  db
    .all('SELECT version,value FROM style_versions WHERE id=? ORDER BY version DESC', id)
    .map((r) => ({ version: r.version, ...item(r) }));
const touch = (db, id) =>
  db.run('UPDATE video_styles SET updated=?,revision=revision+1 WHERE id=?', now(), id);
const checkId = (id) => check(typeof id === 'string' && isSlug(id), 'Choose a valid style ID.');
const getRow = (db, id) => {
  checkId(id);
  const row = db.get('SELECT * FROM video_styles WHERE id=?', id);
  check(row, 'Style not found in this studio.');
  return row;
};
function activeJob(db, id) {
  const job = db.get('SELECT * FROM style_jobs WHERE id=?', id);
  if (!job) return null;
  let alive = Date.now() - Date.parse(job.started) < 20 * 60 * 1000;
  try {
    process.kill(job.pid, 0);
  } catch {
    alive = false;
  }
  if (!alive) {
    db.run('DELETE FROM style_jobs WHERE id=? AND token=?', id, job.token);
    return null;
  }
  return { stage: job.stage, progress: job.progress, started: job.started, cancelled: !!job.cancelled };
}
function available(db, id, revision) {
  const row = getRow(db, id);
  check(revision == null || revision === row.revision, 'Style changed. Refresh and review the latest draft.');
  check(!activeJob(db, id), 'A style job is already running. Wait or cancel it first.');
  return row;
}
function links(w, id, link) {
  const file = (p) => (w.has(p) ? link(p) : null);
  return {
    preview(p) {
      if (!p || !p.key) return p;
      const path = samplePath(w, id, p.key);
      return { ...p, file: file(path + '.mp4'), thumb: file(path + '.jpg') };
    },
    clip(c) {
      const path = clipPath(w, id, c.key);
      return {
        ...c,
        file: file(path + '.mp4'),
        thumb: file(path + '.jpg'),
        sheet: c.analysis ? file(path + '-sheet.jpg') : null,
      };
    },
  };
}
export function listStyles(w, db, link = (p) => p) {
  return db
    .all(
      'SELECT s.*, (SELECT count(*) FROM style_clips c WHERE c.id=s.id) AS clips FROM video_styles s ORDER BY updated DESC',
    )
    .map((row) => {
      const { id, current } = row;
      const draft = readDraft(db, id);
      const job = activeJob(db, id);
      const saved = versions(db, id).map((v) => ({
        version: v.version,
        ref: id + '@' + v.version,
        rules: v.rules,
      }));
      const preview = current
        ? item(db.get('SELECT value FROM style_versions WHERE id=? AND version=?', id, current)).preview
        : draft?.preview;
      const art = links(w, id, link);
      const first = item(db.get('SELECT value FROM style_clips WHERE id=? ORDER BY rowid LIMIT 1', id));
      return {
        ...row,
        archived: !!row.archived,
        draft: draft?.stage || null,
        job,
        stage: row.archived ? 'archived' : job?.stage || draft?.stage || 'ready',
        versions: saved,
        thumb: art.preview(preview)?.thumb || (first && art.clip(first).thumb),
      };
    });
}
export function styleDetail(w, db, id, link = (p) => p) {
  const row = getRow(db, id);
  const art = links(w, id, link);
  const draft = readDraft(db, id);
  if (draft) draft.preview = art.preview(draft.preview);
  return {
    ...row,
    archived: !!row.archived,
    draft,
    fields,
    groups,
    job: activeJob(db, id),
    clips: readClips(db, id).map(art.clip),
    versions: versions(db, id).map((v) => ({
      ...v,
      ref: id + '@' + v.version,
      preview: art.preview(v.preview),
    })),
  };
}
export function diskBudget(w, bytes) {
  check(
    Number.isSafeInteger(bytes) && bytes > 0 && bytes <= maxReferenceBytes,
    'Choose a video up to 256 MB.',
  );
  const stats = fs.statfsSync(w.path(w.home));
  check(stats.bavail * stats.bsize >= bytes + 64 * 1024 * 1024, 'Free more studio disk space for this clip.');
}
function sourceInfo(w, db, input, file) {
  check(!file || !input.project, 'Choose one file or one exported project.');
  if (input.project) {
    const artifact = db.get(
      "SELECT file FROM artifacts WHERE slug=? AND file LIKE '%.mp4' AND (? IS NULL OR revision=?) ORDER BY rowid DESC LIMIT 1",
      input.project,
      input.exportRevision ?? null,
      input.exportRevision ?? null,
    );
    check(artifact, 'No matching exported MP4 in this studio.');
    file = w.path(artifact.file);
  }
  check(typeof file === 'string' && /\.(mp4|mov|webm)$/i.test(file), 'Choose an MP4, MOV or WebM file.');
  const source = resolve(w.root, file);
  const stat = fs.statSync(source, { throwIfNoEntry: false });
  check(stat?.isFile(), 'Reference file is missing.');
  diskBudget(w, stat.size);
  const start = Number(input.start ?? 0);
  const length = input.end == null ? 60 : Number(input.end) - start;
  check(
    Number.isFinite(start) && start >= 0 && length >= 0.5 && length <= 60.00001,
    'Choose a clip range between 0.5 and 60 seconds.',
  );
  const name = text(basename(input.name || file), 'clip name', 255);
  return { source, start, length, name };
}
function choices(input) {
  const list = input.use ?? groups;
  check(
    Array.isArray(list) && list.length && list.every((k) => groups.includes(k)),
    'Choose at least one valid category per clip.',
  );
  return { use: [...new Set(list)], note: text(input.note, 'clip note') };
}
function cleanSample(w, id, preview) {
  if (!preview?.key) return;
  for (const ext of ['.jpg', '.mp4']) fs.rmSync(w.path(samplePath(w, id, preview.key) + ext), { force: true });
}
function resetDraft(draft) {
  return { ...defaultDraft(), primary: draft.primary, notes: draft.notes };
}
function selections(clips, draft, input) {
  check(clips.length, 'Add a reference clip first.');
  const primary = input.primary || draft.primary || clips[0].key;
  check(
    clips.some((c) => c.key === primary),
    'Choose a primary clip.',
  );
  const notes = text(input.notes ?? draft.notes, 'analysis notes');
  if (input.clips != null) {
    check(Array.isArray(input.clips) && input.clips.length <= 5, 'Choose up to five clips.');
    for (const update of input.clips) {
      const clip = clips.find((c) => c.key === update.key);
      check(clip, 'Clip changed. Reload references.');
      Object.assign(clip, choices({ ...clip, ...update }));
    }
  }
  return { primary, notes };
}
function removeClipFiles(w, id, clip) {
  for (const ext of ['.mp4', '.jpg', '-sheet.jpg'])
    fs.rmSync(w.path(clipPath(w, id, clip.key) + ext), { force: true });
}
function newStyle(w, db, input) {
  const name = text(input.name, 'style name', 64);
  check(name, 'Enter a style name.');
  const baseId = slugify(name);
  // A copied prompt must never point at a different style after deletion.
  let id = baseId;
  for (let n = 2; db.get('SELECT 1 FROM retired_styles WHERE id=?', id); n++) id = baseId + '-' + n;
  check(!db.get('SELECT id FROM video_styles WHERE id=?', id), 'Choose a different style name.');
  db.run(
    'INSERT INTO video_styles(id,name,description,platform,updated) VALUES(?,?,?,?,?)',
    id,
    name,
    text(input.description, 'description'),
    text(input.platform || db.settings().platform, 'platform', 80),
    now(),
  );
  saveDraft(db, id, defaultDraft());
  return { id, revision: 1 };
}

// Run outside a transaction. Cancellation is visible across separate CLI and GUI processes.
async function mediaJob(w, db, id, stage, revision, work) {
  const token = uid();
  db.transaction(() => {
    const row = available(db, id, revision);
    check(!row.archived && readDraft(db, id), 'Create or edit a draft first.');
    db.run(
      'INSERT INTO style_jobs(id,token,pid,stage,progress,started) VALUES(?,?,?,?,?,?)',
      id,
      token,
      process.pid,
      stage,
      'Starting',
      now(),
    );
  });
  const current = () =>
    db.get('SELECT cancelled FROM style_jobs WHERE id=? AND token=?', id, token)?.cancelled === 0;
  const assertCurrent = () => check(current(), 'Cancelled. Your saved draft is available.');
  const commit = (fn) =>
    db.transaction(() => {
      assertCurrent();
      const result = fn();
      touch(db, id);
      return result;
    });
  async function execute(progress, job) {
    assertCurrent();
    db.run('UPDATE style_jobs SET progress=? WHERE token=?', progress, token);
    const child = spawn(runtimePython(w), [worker], {
      windowsHide: true,
      detached: process.platform !== 'win32',
      env: { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' },
    });
    const stop = () => {
      try {
        if (process.platform === 'win32') child.kill();
        else if (child.pid) process.kill(-child.pid, 'SIGTERM');
      } catch {
        /* already exited */
      }
    };
    const timer = setInterval(() => {
      if (!current()) stop();
    }, 150);
    const timeout = setTimeout(stop, 150000);
    try {
      let out = '',
        err = '';
      child.stdout.setEncoding('utf8').on('data', (s) => {
        out += s;
      });
      child.stderr.setEncoding('utf8').on('data', (s) => {
        err = (err + s).slice(-1000);
      });
      child.stdin.on('error', () => {});
      const done = new Promise((res, rej) => {
        child.once('error', rej);
        child.once('close', res);
      });
      child.stdin.end(JSON.stringify(job));
      const code = await done;
      assertCurrent();
      check(code === 0, err.trim() || 'Media job interrupted. Check the runtime and retry.');
      return JSON.parse(out);
    } finally {
      clearInterval(timer);
      clearTimeout(timeout);
    }
  }
  try {
    await work({ execute, commit });
  } finally {
    db.run('DELETE FROM style_jobs WHERE id=? AND token=?', id, token);
  }
  return { id, revision: getRow(db, id).revision };
}

async function addClip(w, db, id, input, file) {
  const info = sourceInfo(w, db, input, file);
  const settings = choices(input);
  return mediaJob(w, db, id, 'importing', input.revision, async ({ commit, execute }) => {
    const clips = readClips(db, id);
    check(clips.length < 5, 'Use up to five reference clips per style.');
    const digest = checksum(info.source);
    check(
      !clips.some((c) => c.digest === digest && c.start === info.start && c.length === info.length),
      'This segment is already in the style.',
    );
    const key = uid();
    w.mkdir(folder(w, id) + '/clips');
    const dest = clipPath(w, id, key);
    const destination = w.path(dest + '.mp4'),
      thumb = w.path(dest + '.jpg');
    const draft = readDraft(db, id);
    try {
      const meta = await execute('Trimming ' + info.name, { ...info, op: 'add', destination, thumb });
      check(
        !clips.some((c) => c.digest === digest && c.start === info.start && c.duration === meta.duration),
        'This segment is already in the style.',
      );
      commit(() => {
        saveClip(db, id, {
          key,
          name: info.name,
          start: info.start,
          length: info.length,
          digest,
          ...settings,
          ...meta,
        });
        saveDraft(db, id, { ...resetDraft(draft), primary: draft.primary || key });
      });
    } catch (error) {
      for (const p of [destination, thumb]) fs.rmSync(p, { force: true });
      throw error;
    }
    cleanSample(w, id, draft.preview);
  });
}
function suggestions(clips, primary) {
  const result = {};
  for (const clip of [...clips].sort((a, b) => Number(b.key === primary) - Number(a.key === primary))) {
    for (const [key, value] of Object.entries(clip.analysis.suggestions)) {
      if (!clip.use.includes(fields[key].group)) continue;
      (result[key] ??= []).push({
        clip: clip.key,
        value,
        at: key === 'pace' ? clip.analysis.cuts[0] : 0,
        origin: key === 'motion' ? 'inferred' : 'measured',
      });
    }
  }
  return result;
}
async function analyse(w, db, id, input) {
  return mediaJob(w, db, id, 'analysing', input.revision, async ({ execute, commit }) => {
    const clips = readClips(db, id),
      draft = readDraft(db, id);
    const { primary, notes } = selections(clips, draft, input);
    // Persist clip choices even if an interrupted analysis has to be resumed.
    commit(() => {
      clips.forEach((c) => saveClip(db, id, c));
      saveDraft(db, id, { ...draft, primary, notes });
    });
    for (const [i, c] of clips.entries()) {
      const prefix = clipPath(w, id, c.key);
      const source = w.path(prefix + '.mp4'),
        sheet = w.path(prefix + '-sheet.jpg');
      check(fs.existsSync(source), 'Missing segment for ' + c.name + '. Remove it and add a replacement.');
      if (c.analysis && fs.existsSync(sheet) && !input.retry) continue;
      try {
        c.analysis = await execute('Clip ' + (i + 1) + ' of ' + clips.length + ' · ' + c.name, {
          op: 'analyse',
          source,
          sheet,
          duration: c.duration,
          width: c.width,
          height: c.height,
        });
        commit(() => saveClip(db, id, c));
      } catch (e) {
        fs.rmSync(sheet, { force: true });
        throw Error(c.name + ' · ' + e.message);
      }
    }
    commit(() =>
      saveDraft(db, id, {
        ...defaultDraft(),
        stage: 'review',
        notes,
        primary,
        suggestions: suggestions(clips, primary),
      }),
    );
    cleanSample(w, id, draft.preview);
  });
}
async function preview(w, db, id, input) {
  const row = getRow(db, id);
  const draft = readDraft(db, id);
  check(draft?.reviewed, 'Review and save the rules first.');
  const topic = text(input.topic, 'preview topic', 140);
  check(topic, 'Enter a preview topic.');
  const platform = row.platform;
  const shots = shotPlan(8, draft.rules);
  const sample = { topic, shots, seconds: 8, kind: input.storyboard === true ? 'storyboard' : 'video' };
  return mediaJob(w, db, id, 'previewing', input.revision ?? row.revision, async ({ commit, execute }) => {
    try {
      if (sample.kind === 'video') {
        sample.key = uid();
        w.mkdir(folder(w, id) + '/previews');
        const dest = samplePath(w, id, sample.key);
        const meta = await execute('Rendering 8 seconds', {
          op: 'preview',
          rules: draft.rules,
          topic,
          platform,
          shots,
          destination: w.path(dest + '.mp4'),
          thumb: w.path(dest + '.jpg'),
        });
        Object.assign(sample, meta);
      }
      commit(() => saveDraft(db, id, { ...draft, stage: 'previewed', preview: sample }));
    } catch (e) {
      cleanSample(w, id, sample);
      throw e;
    }
    cleanSample(w, id, draft.preview);
  });
}

function review(w, db, id, input, draft) {
  const rules = cleanRules(input.rules);
  const sources = {};
  check(Object.keys(rules).length, 'Keep or enter at least one style rule.');
  for (const [key, value] of Object.entries(rules)) {
    const proposed = draft.suggestions[key] || [];
    const selected = input.sources?.[key];
    if (selected === 'manual' || !proposed.length) continue;
    const match = proposed.find((p) => p.clip === selected && p.value === value);
    if (match) sources[key] = match;
    else if (selected || new Set(proposed.map((p) => p.value)).size > 1)
      throw Error('Choose a source, edit or ignore ' + fields[key].label + '.');
    else if (proposed[0].value === value) sources[key] = proposed[0];
  }
  saveDraft(db, id, { ...draft, rules, sources, reviewed: true, stage: 'review', preview: null });
}
function suggest(db, id, input, draft) {
  check(
    input.revision != null && draft.stage === 'review',
    'Open the current analysis before adding suggestions.',
  );
  const clips = readClips(db, id);
  check(
    Array.isArray(input.suggestions) && input.suggestions.length > 0 && input.suggestions.length <= 50,
    'Provide up to 50 timestamped suggestions.',
  );
  for (const s of input.suggestions) {
    const c = clips.find((clip) => clip.key === s.clip);
    check(
      c?.analysis && typeof s.at === 'number' && s.at >= 0 && s.at < c.duration,
      'Check the clip and evidence timestamp.',
    );
    const values = cleanRules(s.rules);
    for (const [key, value] of Object.entries(values)) {
      check(c.use.includes(fields[key].group), 'This category is excluded for the clip.');
      const list = (draft.suggestions[key] ??= []);
      const earlier = list.findIndex((p) => p.clip === s.clip);
      if (earlier >= 0) list.splice(earlier, 1);
      list.unshift({ clip: s.clip, value, at: s.at, origin: 'AI inference' });
    }
  }
  saveDraft(db, id, { ...draft, reviewed: false, sources: {}, rules: {} });
}
function applyProfile(db, ref, project, confirmed) {
  const config = db.project(project);
  const profile = resolveStyle(db.get, ref);
  const script = (config.styleProfile?.rules.hook || '') !== (profile.rules.hook || '');
  const impact = {
    project,
    ref,
    review: script ? 'script and storyboard' : 'storyboard',
    rebuild: 'visual scenes',
  };
  if (!confirmed) return { ...impact, changed: false };
  check(
    !db.get("SELECT slug FROM runs WHERE slug=? AND state='publishing'", project),
    'Finish publishing this project first.',
  );
  check(
    !db.get("SELECT slug FROM recordings WHERE slug=? AND state='pending'", project),
    'Resolve pending narration first.',
  );
  const next = { ...config, styleRef: ref, styleProfile: profile };
  db.run('UPDATE projects SET config=? WHERE slug=?', JSON.stringify(next), project);
  return { ...impact, changed: true };
}

// File paths are only accepted from CLI flags or the dashboard's streaming upload handler.
export async function training(w, db, op, id, input = {}, options = {}) {
  const { file, confirmed = false, link } = options;
  check(input && typeof input === 'object' && !Array.isArray(input), 'Provide a style request.');
  if (op === 'list') return listStyles(w, db, link);
  if (op === 'create') return db.transaction(() => newStyle(w, db, input));
  if (op === 'apply') return db.transaction(() => applyProfile(db, id, input.project, confirmed));
  if (op === 'show') return styleDetail(w, db, id, link);
  if (op === 'evidence') {
    check(confirmed, 'Confirm the selected contact sheets before sharing them with your AI agent.');
    const detail = styleDetail(w, db, id);
    check(
      detail.draft?.stage === 'review' && detail.clips.length && detail.clips.every((c) => c.sheet),
      'Analyse clips first.',
    );
    check(detail.revision === input.revision, 'The reference selection changed. Review the new sheets.');
    return {
      id,
      revision: detail.revision,
      notes: detail.draft.notes,
      fields,
      clips: detail.clips.map(({ key, sheet, use, note, analysis, duration }) => ({
        key,
        sheet,
        use,
        note,
        analysis,
        duration,
      })),
    };
  }
  if (op === 'cancel') {
    checkId(id);
    const result = db.run('UPDATE style_jobs SET cancelled=1 WHERE id=?', id);
    return { id, cancelled: !!result.changes };
  }
  if (op === 'add') return addClip(w, db, id, input, file);
  if (op === 'analyse') return analyse(w, db, id, input);
  if (op === 'preview') return preview(w, db, id, input);
  if (op === 'default') {
    return db.transaction(() => {
      const styleRef = id === 'none' ? null : resolveStyle(db.get, id).ref;
      db.configure({ styleRef });
      return { styleRef };
    });
  }
  const cleanup = [];
  const result = db.transaction(() => {
    const row = available(db, id, input.revision);
    const draft = readDraft(db, id);
    const saved = versions(db, id);
    const clips = readClips(db, id);
    const next = saved.length + 1;
    const needDraft = () => check(draft && !row.archived, 'Open a draft before editing.');
    if (['archive', 'delete'].includes(op) && db.settings().styleRef?.startsWith(id + '@')) {
      db.configure({ styleRef: null });
    }
    switch (op) {
      case 'configure': {
        needDraft();
        const selection = selections(clips, draft, input);
        clips.forEach((c) => saveClip(db, id, c));
        saveDraft(db, id, { ...defaultDraft(), ...selection });
        cleanup.push(() => cleanSample(w, id, draft.preview));
        break;
      }
      case 'edit': {
        check(!draft && !row.archived, 'A draft already exists or the style is archived.');
        const version = saved.find((v) => v.version === (input.version ?? row.current));
        check(version, 'Choose an existing version.');
        saveDraft(db, id, {
          ...defaultDraft(),
          stage: 'review',
          rules: version.rules,
          notes: version.notes || '',
          primary: clips.find((c) => c.key === version.primary)?.key || clips[0]?.key || null,
          reviewed: true,
        });
        break;
      }
      case 'review':
        needDraft();
        review(w, db, id, input, draft);
        cleanup.push(() => cleanSample(w, id, draft.preview));
        break;
      case 'suggest':
        needDraft();
        suggest(db, id, input, draft);
        break;
      case 'approve': {
        needDraft();
        check(
          confirmed && input.revision === row.revision,
          'Confirm the current preview and revision before saving.',
        );
        check(
          draft.stage === 'previewed' && draft.reviewed && draft.preview,
          'Preview the current rules first.',
        );
        if (draft.preview.key)
          check(
            w.has(samplePath(w, id, draft.preview.key) + '.mp4'),
            'Preview is missing. Render the sample again.',
          );
        const { rules, sources, notes, primary, preview } = draft;
        db.run(
          'INSERT INTO style_versions VALUES(?,?,?)',
          id,
          next,
          JSON.stringify({ rules, sources, notes, primary, preview, created: now() }),
        );
        db.run('UPDATE video_styles SET current=? WHERE id=?', next, id);
        db.run('DELETE FROM style_drafts WHERE id=?', id);
        break;
      }
      case 'activate':
        check(saved.some((v) => v.version === input.version) && !row.archived, 'Choose a saved version.');
        db.run('UPDATE video_styles SET current=? WHERE id=?', input.version, id);
        break;
      case 'archive':
      case 'restore':
        db.run('UPDATE video_styles SET archived=? WHERE id=?', op === 'archive' ? 1 : 0, id);
        break;
      case 'remove': {
        needDraft();
        const clip = clips.find((c) => c.key === input.clip);
        check(clip, 'Clip is missing.');
        db.run('DELETE FROM style_clips WHERE id=? AND clip=?', id, clip.key);
        saveDraft(db, id, {
          ...resetDraft(draft),
          primary:
            draft.primary === clip.key ? clips.find((c) => c.key !== clip.key)?.key || null : draft.primary,
        });
        cleanup.push(() => {
          cleanSample(w, id, draft.preview);
          removeClipFiles(w, id, clip);
        });
        break;
      }
      case 'purge':
      case 'delete': {
        check(confirmed, 'Confirm removing managed files. Original videos and project snapshots are kept.');
        if (op === 'purge') {
          db.run('DELETE FROM style_clips WHERE id=?', id);
          if (draft) saveDraft(db, id, { ...draft, suggestions: {}, sources: {}, primary: null });
        } else {
          if (saved.length) db.run('INSERT INTO retired_styles(id) VALUES(?)', id);
          db.run('DELETE FROM video_styles WHERE id=?', id);
          cleanup.push(() => {
            cleanSample(w, id, draft?.preview);
            saved.forEach((v) => cleanSample(w, id, v.preview));
          });
        }
        cleanup.push(() => clips.forEach((c) => removeClipFiles(w, id, c)));
        if (op === 'delete') return { removed: id };
        break;
      }
      default:
        throw Error('Unknown style action. Try styles list.');
    }
    touch(db, id);
    return { id, revision: row.revision + 1, ...(op === 'approve' ? { ref: id + '@' + next } : {}) };
  });
  for (const fn of cleanup) fn();
  return result;
}
