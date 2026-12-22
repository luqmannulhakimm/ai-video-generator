import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import {
  check,
  checksum,
  dbFile,
  field,
  fileTitle,
  home,
  isSlug,
  now,
  slugify,
  source,
  voice,
} from './workspace.mjs';

export const defaults = {
  language: 'BM Malaysia',
  platform: 'TikTok 9:16',
  duration: 'best',
  mode: 'ask',
  character: null,
  width: 1080,
  height: 1920,
  fps: 30,
  style: 'Animasi penerangan',
  renderer: 'auto',
  voice: null,
  model: null,
  tone: 'Santai',
  creditLimit: null,
  subtitle: 'burn',
  music: false,
  sfx: false,
  brand: '',
  palette: '',
  font: '',
  watermark: '',
  cta: '',
  saveWav: true,
  saveSrt: true,
  saveCover: true,
  saveCaption: true,
  output: 'output',
};

export function validate(config, w, requireAssets = true) {
  for (const key of Object.keys(config))
    check(Object.hasOwn(defaults, key), 'Tetapan tidak dikenali: ' + key);
  for (const key of ['width', 'height'])
    check(
      Number.isSafeInteger(config[key]) && config[key] >= 64 && config[key] % 2 === 0,
      'Resolusi perlu nombor genap >=64.',
    );
  check(Number.isInteger(config.fps) && config.fps > 0 && config.fps <= 120, 'Semak fps.');
  check(['ask', 'approval', 'persistence'].includes(config.mode), 'Pilih ask, approval atau persistence.');
  check(['burn', 'sidecar', 'off'].includes(config.subtitle), 'Pilih burn, sidecar atau off.');
  check(
    config.duration === 'best' || (Number.isSafeInteger(config.duration) && config.duration > 0),
    'Gunakan best atau bilangan saat.',
  );
  check(
    config.creditLimit === null || (Number.isSafeInteger(config.creditLimit) && config.creditLimit >= 0),
    'Semak had kredit.',
  );
  for (const [key, value] of Object.entries(defaults)) {
    if (typeof value === 'boolean') check(typeof config[key] === 'boolean', 'Semak ' + key);
    if (typeof value === 'string' && (value || config[key] !== '')) field(config[key], key);
  }
  if (config.voice !== null) config.voice = voice(config.voice);
  if (config.model !== null) field(config.model, 'model');
  if (config.character !== null) check(isSlug(config.character), 'Gunakan ID watak.');
  check(
    !/^(?:studio|\.|tests|node_modules)(?:$|\/)|^\./i.test(config.output),
    'Pilih folder hasil tersendiri.',
  );
  w.path(config.output);
  for (const k of ['watermark', 'font'])
    if (config[k]) {
      check(
        config[k].startsWith(home + '/brand/') && (!requireAssets || w.has(config[k])),
        'Letak aset ' + k + ' di .buat-video/brand dahulu.',
      );
    }
  return config;
}

export async function openStore(w) {
  let sqlite;
  try {
    sqlite = await import('node:sqlite');
  } catch {
    throw Error('SQLite tiada. Gunakan Node.js LTS 22.13+ dengan node:sqlite.');
  }
  for (const suffix of ['-wal', '-shm', '-journal']) w.path(dbFile + suffix);
  const db = new sqlite.DatabaseSync(w.path(dbFile));
  const get = (q, ...v) => db.prepare(q).get(...v);
  const all = (q, ...v) => db.prepare(q).all(...v);
  const run = (q, ...v) => db.prepare(q).run(...v);
  const transaction = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };
  db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF');
  const version = get('PRAGMA user_version').user_version;
  check(
    version === 0 || version === 2,
    'Versi SQLite studio tidak dikenali. Simpan sandaran sebelum naik taraf.',
  );
  if (!version)
    transaction(() =>
      db.exec(`
    CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id=1), value TEXT NOT NULL);
    CREATE TABLE voices (id TEXT PRIMARY KEY, name TEXT NOT NULL, verified TEXT, via TEXT);
    CREATE TABLE preferences (id TEXT PRIMARY KEY, value TEXT NOT NULL, updated TEXT NOT NULL);
    CREATE TABLE ideas (id TEXT PRIMARY KEY, value TEXT NOT NULL, updated TEXT NOT NULL);
    CREATE TABLE characters (id TEXT PRIMARY KEY, name TEXT NOT NULL, current INTEGER NOT NULL);
    CREATE TABLE character_versions (id TEXT, version INTEGER, value TEXT NOT NULL, PRIMARY KEY(id,version));
    CREATE TABLE projects (slug TEXT PRIMARY KEY, topic TEXT NOT NULL, config TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE reviews (slug TEXT, kind TEXT, revision TEXT, decision TEXT, stamp TEXT, PRIMARY KEY(slug,kind,revision));
    CREATE TABLE runs (slug TEXT, revision TEXT, folder TEXT UNIQUE COLLATE NOCASE, state TEXT, actualVoice TEXT, stamp TEXT, PRIMARY KEY(slug,revision));
    CREATE TABLE checkpoints (slug TEXT, step TEXT, revision TEXT, file TEXT, digest TEXT, PRIMARY KEY(slug,step));
    CREATE TABLE artifacts (slug TEXT, revision TEXT, file TEXT, digest TEXT, bytes INTEGER, PRIMARY KEY(slug,revision,file));
    CREATE TABLE recordings (slug TEXT, id TEXT, state TEXT, file TEXT, digest TEXT, voice TEXT, estimate INTEGER, stamp TEXT, PRIMARY KEY(slug,id));
    PRAGMA user_version=2;
  `),
    );
  const settings = () =>
    validate(
      { ...defaults, ...JSON.parse(get('SELECT value FROM settings WHERE id=1')?.value ?? '{}') },
      w,
      false,
    );
  function recordVoice(v, via = null) {
    const { voice_id, name } = voice(v);
    run(
      `INSERT INTO voices VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,
      verified=coalesce(excluded.verified,voices.verified), via=coalesce(excluded.via,voices.via)`,
      voice_id,
      name,
      via ? now() : null,
      via,
    );
  }
  function character(id, version) {
    if (!id) return null;
    const row = get('SELECT * FROM characters WHERE id=?', id);
    check(row, 'Watak tidak wujud: ' + id);
    const data = get(
      'SELECT value FROM character_versions WHERE id=? AND version=?',
      id,
      version ?? row.current,
    );
    check(data, 'Versi watak tidak wujud.');
    return JSON.parse(data.value);
  }
  function snapshot(config) {
    return { ...config, actor: character(config.character), preferences: list('preferences') };
  }
  function configure(input) {
    const config = validate({ ...settings(), ...input }, w);
    if (config.character) character(config.character);
    w.mkdir(config.output);
    if (config.voice) recordVoice(config.voice);
    run('INSERT OR REPLACE INTO settings VALUES(1,?)', JSON.stringify(config));
    return config;
  }
  function saveActor(input) {
    const name = field(input.name, 'name'),
      id = input.id ?? slugify(name);
    check(isSlug(id), 'ID watak tidak sah.');
    const old = get('SELECT * FROM characters WHERE id=?', id);
    check(!old || input.id, 'Watak sudah ada. Nyatakan id untuk versi baharu.');
    const next = (old?.current ?? 0) + 1,
      dir = home + '/characters/' + id + '/v' + next;
    const before = old ? character(id) : {};
    const item = { ...before, id, name, version: next, dir };
    for (const k of ['appearance', 'outfit', 'personality', 'movement', 'palette', 'notes']) {
      if (input[k]) item[k] = field(input[k], k);
    }
    if (Object.hasOwn(input, 'dialogueVoice'))
      item.dialogueVoice = input.dialogueVoice ? voice(input.dialogueVoice) : null;
    check(item.appearance || input.references?.length, 'Nyatakan rupa atau rujukan watak.');
    const refs = input.references ?? before.references ?? [];
    check(Array.isArray(refs), 'references perlu senarai laluan relatif.');
    const files = refs.map((f) => {
      check(
        /\.(jpe?g|png|webp|blend|glb|gltf|svg|py|obj)$/i.test(f) && fs.statSync(w.path(f)).isFile(),
        'Semak aset watak.',
      );
      return f;
    });
    w.mkdir(dir);
    item.references = files.map((f, i) => {
      const target = dir + '/ref-' + (i + 1) + extname(f);
      if (w.has(target))
        check(checksum(w.path(target)) === checksum(w.path(f)), 'Aset sedia ada berlainan.');
      else fs.copyFileSync(w.path(f), w.path(target), fs.constants.COPYFILE_EXCL);
      return target;
    });
    w.write(dir + '/profile.json', item);
    run('INSERT INTO character_versions VALUES(?,?,?)', id, next, JSON.stringify(item));
    run('INSERT OR REPLACE INTO characters VALUES(?,?,?)', id, name, next);
    if (input.makeDefault) configure({ character: id });
    return item;
  }
  function list(table) {
    check(['ideas', 'preferences'].includes(table), 'Kategori memori tidak sah.');
    return all('SELECT * FROM ' + table + ' ORDER BY updated DESC').map((r) => ({
      id: r.id,
      updated: r.updated,
      ...JSON.parse(r.value),
    }));
  }
  function memory(table, action, id, input) {
    const rows = list(table);
    if (action === 'list') return rows;
    if (action === 'reset') {
      run('DELETE FROM ' + table);
      return { removed: rows.length };
    }
    if (id)
      check(
        rows.some((r) => r.id === id),
        'ID memori tiada.',
      );
    if (action === 'forget' && id) {
      run('DELETE FROM ' + table + ' WHERE id=?', id);
      return { removed: id };
    }
    check(action === 'save', 'Gunakan list, save, forget ID atau reset.');
    const row = {};
    const required = table === 'ideas' ? 'topic' : 'text';
    row[required] = field(input[required], required);
    if (table === 'ideas')
      for (const k of ['angle', 'hook', 'visual', 'date', 'source', 'reason', 'seconds']) {
        if (input[k] != null) row[k] = k === 'seconds' ? Number(input[k]) : field(input[k], k);
      }
    const key = id || randomUUID();
    run('INSERT OR REPLACE INTO ' + table + ' VALUES(?,?,?)', key, JSON.stringify(row), now());
    return { id: key, ...row };
  }
  function register(slug, brief, config) {
    check(isSlug(slug), 'Slug tidak sah.');
    run(
      'INSERT INTO projects VALUES(?,?,?,?)',
      slug,
      field(brief.topic, 'topic'),
      JSON.stringify(config),
      now(),
    );
  }
  function project(slug) {
    check(isSlug(slug), 'Gunakan slug daripada start.');
    const p = get('SELECT * FROM projects WHERE slug=?', slug);
    check(p, 'Projek tidak ditemui. Jalankan setup untuk import projek lama.');
    return JSON.parse(p.config);
  }
  function review(slug, kind, revision, decision) {
    run('INSERT OR IGNORE INTO reviews VALUES(?,?,?,?,?)', slug, kind, revision, decision, now());
  }
  function finish(slug, revision, folder, actualVoice) {
    const files = fs.readdirSync(w.path(folder));
    const allFiles = [];
    for (const file of files) {
      const rel = folder + '/' + file,
        full = w.path(rel);
      if (file.startsWith('.') || !fs.statSync(full).isFile()) continue;
      allFiles.push([rel, checksum(full), fs.statSync(full).size]);
    }
    check(
      allFiles.some(([name, , size]) => name.endsWith('.mp4') && size > 0),
      'MP4 tiada.',
    );
    run(
      'INSERT OR REPLACE INTO runs VALUES(?,?,?,?,?,?)',
      slug,
      revision,
      folder,
      'exported',
      actualVoice,
      now(),
    );
    for (const values of allFiles)
      run('INSERT OR REPLACE INTO artifacts VALUES(?,?,?,?,?)', slug, revision, ...values);
    return { folder, files: allFiles.map((x) => x[0]), actualVoice };
  }
  function importLegacy() {
    const added = [];
    if (!get('SELECT id FROM settings')) {
      const file = 'studio/voices.json';
      let selected = null;
      if (w.has(file)) {
        const data = w.json(file);
        check(
          data.format === 'buat-video/v1' && Array.isArray(data.voices),
          'Semak format katalog suara lama.',
        );
        data.voices.forEach((v) => recordVoice(v));
        selected = voice(data.voices.find((v) => v.voice_id === data.defaultVoiceId));
      }
      configure({ voice: selected });
    }
    for (const slug of w.projects()) {
      if (get('SELECT slug FROM projects WHERE slug=?', slug)) continue;
      const dir = source + '/' + slug,
        b = w.json(dir + '/project.json');
      const config = snapshot({
        ...settings(),
        mode: 'approval',
        platform: b.platform,
        language: b.language,
        voice: voice(b.voice),
        character: null,
      });
      register(slug, b, config);
      const r = w.has(dir + '/reviews.json') ? w.json(dir + '/reviews.json') : {};
      for (const kind of ['script', 'board']) if (r[kind]) review(slug, kind, r[kind], 'legacy');
      const name = fileTitle(b.topic),
        folder = 'output/' + name;
      if (
        r.board &&
        w.has(folder + '/' + name + '.mp4') &&
        !get('SELECT slug FROM runs WHERE folder=?', folder)
      ) {
        const wav = fs.readdirSync(w.path(folder)).find((f) => f.endsWith(' - ' + name + '.wav'));
        finish(slug, r.board, folder, wav ? basename(wav).slice(0, -(' - ' + name + '.wav').length) : null);
      }
      added.push(slug);
    }
    return added;
  }
  function backup() {
    const file = home + '/backups/studio-' + randomUUID() + '.sqlite';
    run('VACUUM INTO ?', w.path(file));
    return file;
  }
  return {
    get,
    all,
    run,
    transaction,
    settings,
    configure,
    recordVoice,
    character,
    saveActor,
    snapshot,
    register,
    project,
    review,
    memory,
    list,
    importLegacy,
    finish,
    backup,
    close: () => db.close(),
  };
}
