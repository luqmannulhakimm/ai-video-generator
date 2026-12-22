import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import {
  check,
  checksum,
  dbFile,
  home,
  media,
  now,
  preflight,
  resolveRoot,
  voice,
  workspace,
} from './workspace.mjs';
import { defaults, openStore } from './store.mjs';
import { start, story } from './story.mjs';
import { installRuntime, probe } from './runtime.mjs';
import { attach, begin, generate, verifyAPI } from './narration.mjs';
import { mcpSpeech, searchVoices } from './elevenlabs.mjs';
import { context, makeExport, prepare, publish, saveScene, status } from './production.mjs';

const options = Object.fromEntries(
  ['root', 'input', 'file', 'credits', 'alignment'].map((k) => [k, { type: 'string' }]),
);
options.confirmed = { type: 'boolean' };
const menus = {
  home: ['Buat video', 'Sambung projek', 'Watak', 'Setup', 'Memori', 'Sejarah & output'],
  new: ['Masukkan topik sendiri', 'Cari topik', 'Idea tersimpan'],
  topics: ['Hangat di Malaysia', 'Ikut kategori', 'Soalan evergreen', 'Sambungan video lama'],
  trend: ['Hari ini', '7 hari', '30 hari'],
  mode: ['Approval', 'Persistence'],
  setup: [
    'Status dan folder root',
    'ElevenLabs dan suara',
    'Watak default',
    'Platform, bahasa dan durasi',
    'Gaya, jenama dan audio',
    'Mod, kredit dan eksport',
    'Sandaran dan pemulihan',
  ],
};
function history(w, store) {
  return store.all('SELECT slug,topic,created FROM projects ORDER BY created DESC').map((p) => {
    try {
      const state = status(w, store, p.slug);
      return {
        ...p,
        stage: state.stage,
        revision: state.revision,
        output: state.output,
        actualVoice: state.actualVoice,
        angle: w.json('studio/src/videos/' + p.slug + '/project.json').angle,
      };
    } catch (e) {
      return { ...p, stage: 'needs-attention', reason: e.message };
    }
  });
}

async function main() {
  const {
    values: flags,
    positionals: [action = 'menu', key, arg],
  } = parseArgs({ options, allowPositionals: true });
  const root = resolveRoot(flags.root),
    w = workspace(root),
    info = preflight();
  check(info.nodeOK, 'Pasang Node.js 22.13+ dengan node:sqlite.');
  const mode = action === 'menu' ? (key ?? 'home') : null;
  if (mode) check(Object.hasOwn(menus, mode), 'Menu tidak dikenali.');
  const readInput = () => {
    check(flags.input, 'Berikan --input .buat-video/requests/<id>.json');
    return flags.input === '-' ? JSON.parse(fs.readFileSync(0, 'utf8')) : w.json(flags.input);
  };
  if (action === 'setup') {
    check(flags.root?.trim(), 'Setup memerlukan --root <folder projek>.');
    w.ensure();
  } else if (!w.has(dbFile)) {
    check(['check', 'menu'].includes(action), 'Setup dahulu dengan --root <folder projek>.');
    return {
      ...info,
      root,
      setupRequired: true,
      missingFolders: w.missing(),
      projects: w.projects(),
      choices: menus[mode ?? 'home'],
      legacy: w.has('studio/voices.json'),
    };
  }
  const store = await openStore(w);
  try {
    const tx = store.transaction;
    const summary = () => {
      const settings = store.settings();
      const selected = settings.voice;
      const verification = selected
        ? store.get('SELECT verified,via FROM voices WHERE id=?', selected.voice_id)
        : null;
      const projects = history(w, store);
      const missingFolders = w.missing();
      if (!w.has(settings.output) && !missingFolders.includes(settings.output))
        missingFolders.push(settings.output);
      return {
        root,
        setupRequired: false,
        missingFolders,
        missingAssets: [settings.font, settings.watermark].filter((f) => f && !w.has(f)),
        settings,
        selected,
        verification,
        projects: projects.map((p) => p.slug),
        unfinished: projects.filter((p) => p.stage !== 'exported'),
        exported: projects.filter((p) => p.stage === 'exported').length,
        characters: store.all('SELECT * FROM characters'),
        preferences: store.list('preferences'),
        savedIdeas: store.list('ideas').length,
      };
    };
    if (action === 'setup') {
      const added = tx(() => {
        const slugs = store.importLegacy();
        if (flags.input) store.configure(readInput());
        else w.mkdir(store.settings().output);
        for (const slug of w.projects()) w.mkdir(media + '/' + slug);
        return slugs;
      });
      return { ...summary(), added, render: probe(w) };
    }
    if (action === 'menu') return { ...summary(), choices: menus[mode] };
    if (action === 'check')
      return {
        ...info,
        ...summary(),
        render: probe(w),
        sqlite: store.get('SELECT sqlite_version() AS version').version,
      };
    if (action === 'runtime') return installRuntime(w);
    if (action === 'history') return history(w, store);
    if (action === 'project') return store.project(key);
    if (action === 'settings')
      return flags.input ? tx(() => store.configure(readInput())) : store.settings();
    if (action === 'backup') return { backup: store.backup() };
    if (action === 'reset-settings') {
      check(flags.confirmed, 'Sahkan kategori tetapan sebelum reset.');
      const patch = {};
      for (const field of readInput().fields) {
        check(Object.hasOwn(defaults, field), 'Medan tidak sah.');
        patch[field] = defaults[field];
      }
      const backup = store.backup();
      return { backup, settings: tx(() => store.configure(patch)) };
    }
    if (action === 'restore-settings') {
      check(flags.confirmed, 'Sahkan sebelum memulihkan tetapan.');
      const input = readInput();
      const backup = store.backup();
      return { backup, settings: tx(() => store.configure(input.settings)) };
    }
    if (action === 'export-memory') {
      const file = home + '/backups/memory-' + randomUUID() + '.json';
      w.write(file, {
        settings: store.settings(),
        preferences: store.list('preferences'),
        ideas: store.list('ideas'),
        created: now(),
      });
      return { file };
    }
    if (action === 'ideas' || action === 'preferences') {
      let backup;
      if (key === 'reset') {
        check(flags.confirmed, 'Sahkan kategori memori sebelum reset.');
        backup = store.backup();
      }
      const value = tx(() => store.memory(action, key ?? 'list', arg, key === 'save' ? readInput() : null));
      return backup ? { ...value, backup } : value;
    }
    if (action === 'characters') {
      if (key === 'save') return tx(() => store.saveActor(readInput()));
      if (key === 'list' || !key) return store.all('SELECT * FROM characters ORDER BY name');
      return store.character(key, arg ? Number(arg) : null);
    }
    if (action === 'voices') return store.all('SELECT * FROM voices');
    if (action === 'mcp-search') return searchVoices(readInput().search);
    if (['voice-verified', 'api-verify', 'mcp-verify'].includes(action)) {
      const selected = flags.input
        ? voice(readInput())
        : key
          ? store.project(key).voice
          : store.settings().voice;
      check(selected, 'Pilih suara dahulu.');
      if (action === 'api-verify') return verifyAPI(store, selected);
      if (action === 'voice-verified') check(flags.input, 'Rekod hasil sebenar MCP menggunakan --input.');
      const actual =
        action === 'mcp-verify'
          ? await searchVoices(selected.name.split(/ [-–—] /)[0], selected)
          : selected;
      store.recordVoice(actual, 'mcp');
      return { verified: actual, at: now() };
    }
    if (action === 'start') {
      const input = readInput();
      return tx(() => start(w, store, input));
    }
    if (action === 'status') return status(w, store, key);
    if (action === 'reviews') return store.all('SELECT * FROM reviews WHERE slug=? ORDER BY stamp', key);
    if (['approve-script', 'approve-board', 'auto-script', 'auto-board', 'board'].includes(action))
      return tx(() => story(w, store, key, action, arg));
    if (action === 'verify-output') {
      const files = store.all('SELECT file,digest FROM artifacts WHERE slug=?', key);
      check(files.length, 'Tiada eksport direkodkan.');
      const invalid = files
        .filter((r) => !w.has(r.file) || checksum(w.path(r.file)) !== r.digest)
        .map((r) => r.file);
      check(!invalid.length, 'Fail berubah atau hilang: ' + invalid.join(', '));
      return { verified: files.length };
    }
    const ctx = context(w, store, key);
    const estimate = flags.credits != null ? Number(flags.credits) : null;
    const current = store.get('SELECT * FROM runs WHERE slug=? AND revision=?', key, ctx.revision);
    if (current && action !== 'publish' && action !== 'render')
      throw Error('Eksport telah bermula. Sambung publish atau cipta versi baharu.');
    if (action === 'voice-begin') return begin(ctx, estimate);
    if (action === 'voice-clear') {
      check(flags.confirmed && arg, 'Semak status caj dan ID rakaman sebelum membuka semula.');
      const row = store.run("DELETE FROM recordings WHERE slug=? AND id=? AND state='pending'", key, arg);
      check(row.changes === 1, 'ID belum selesai tidak ditemui.');
      return { cleared: arg };
    }
    if (action === 'tts') return await generate(ctx, estimate);
    if (['mcp-estimate', 'mcp-speak', 'mcp-status'].includes(action))
      return await mcpSpeech(ctx, action, estimate);
    if (action === 'attach')
      return attach(ctx, flags.file, readInput(), flags.alignment ? w.json(flags.alignment) : null);
    if (action === 'prepare') return prepare(ctx);
    if (action === 'scene') return saveScene(ctx, Number(arg), flags.file);
    if (action === 'render') return makeExport(ctx);
    if (action === 'publish') return publish(ctx, arg);
    throw Error('Arahan tidak dikenali. Cuba menu atau check.');
  } finally {
    store.close();
  }
}

try {
  const result = await main();
  console.log(JSON.stringify(result, null, 2));
  if (result?.ok === false) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
