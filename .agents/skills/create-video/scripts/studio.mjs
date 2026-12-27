import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import {
  check,
  checksum,
  media,
  now,
  preflight,
  resolveRoot,
  voice,
  workspace,
} from './workspace.mjs';
import { defaults, openStore } from './store.mjs';
import { hasDesktop, openDashboard, stopDashboards } from './gui.mjs';
import { updateSkill } from './update.mjs';
import { start, story } from './story.mjs';
import { readEdits } from './edits.mjs';
import { readAttachments } from './attachments.mjs';
import { training } from './training.mjs';
import { installRuntime, probe } from './runtime.mjs';
import { attach, attachOnline, begin, generate, requireElevenLabs, verifyAPI } from './narration.mjs';
import { defaultNarrator, onlineCatalog, onlinePlan, onlineVoices } from './online.mjs';
import { mcpSpeech, searchVoices } from './elevenlabs.mjs';
import { context, makeExport, prepare, publish, saveScene, status } from './production.mjs';

const options = Object.fromEntries(
  [
    'root',
    'input',
    'file',
    'credits',
    'alignment',
    'srt',
    'name',
    'topic',
    'start',
    'end',
    'revision',
    'project',
    'use',
    'version',
    'clip',
    'rules',
    'notes',
    'note',
    'primary',
  ].map((k) => [k, { type: 'string' }]),
);
options.storyboard = { type: 'boolean' };
options.confirmed = { type: 'boolean' };
options.cli = { type: 'boolean' };
options.gui = { type: 'boolean' };
options.check = { type: 'boolean' };
const production = ['Create video', 'Resume project'];
const menus = {
  home: [...production, 'Project history', 'Characters', 'Memory', 'Settings', 'Open dashboard (localhost)'],
  new: ['Enter my topic', 'Find topics', 'Saved ideas'],
  topics: ['Trending in Malaysia', 'By category', 'Evergreen questions', 'Follow-ups to past videos'],
  trend: ['Today', '7 days', '30 days'],
  mode: ['Approval', 'Persistence'],
  settings: [
    'Video defaults',
    'Visual style',
    'Voice & audio',
    'Production & exports',
    'Local studio',
    'GUI (localhost)',
    'Update skill',
  ],
  gui: ['Open dashboard once', 'Enable GUI', 'Disable GUI'],
  style: ['Art direction', 'My styles', 'Brand & colors', 'Font & watermark', 'Closing line'],
  training: ['New style', 'List my styles', 'Review draft', 'Preview style', 'Use style', 'Manage versions'],
  voice: [
    'Narration source',
    'Online voice & video language',
    'Choose narrator',
    'Verify access',
    'Model & tone',
    'Music & effects',
  ],
  characters: ['Create character', 'View or edit', 'Select default', 'Clear default'],
  memory: ['Preferences', 'Saved ideas', 'Export memory', 'Reset category'],
  history: ['All projects', 'Unfinished', 'Exported'],
};
menus.setup = menus.settings;

function openHome(w, settings, page, flags) {
  const chat = { interface: 'chat', choices: menus[page === 'overview' ? 'home' : page] };
  if (flags.cli || (!flags.gui && (!settings.gui || !hasDesktop()))) return chat;
  try {
    const url = openDashboard(w, page, flags.gui);
    return { interface: 'dashboard', url, choices: production };
  } catch (error) {
    return { ...chat, warning: error.stderr?.trim() || error.message };
  }
}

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
        styleRef: store.project(p.slug).styleRef,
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
  if (action === 'update') {
    check(
      key == null && Object.keys(flags).every((k) => ['check', 'root'].includes(k)),
      'Use update [--check].',
    );
    return updateSkill(flags.check, async () => {
      const w = workspace(resolveRoot(flags.root));
      if (w.has(w.dbFile)) await stopDashboards(w);
    });
  }
  check(!flags.check, 'Use --check with update.');
  const root = resolveRoot(flags.root),
    w = workspace(root),
    info = preflight();
  check(info.nodeOK, 'Install Node.js 22.13+ with node:sqlite.');
  const page = key ?? 'overview';
  check(!(flags.cli && flags.gui), 'Choose either --cli or --gui.');
  if (flags.cli || flags.gui) check(action === 'home', 'Use home --cli or home --gui.');
  if (action === 'home')
    check(
      ['overview', 'settings', 'style', 'training', 'voice', 'characters', 'memory', 'history'].includes(
        page,
      ),
      'Unknown page.',
    );
  const mode = action === 'menu' ? (key ?? 'home') : 'home';
  if (action === 'menu') check(Object.hasOwn(menus, mode), 'Unknown menu.');
  const readInput = () => {
    check(flags.input, 'Provide --input ' + w.home + '/requests/<id>.json');
    return flags.input === '-' ? JSON.parse(fs.readFileSync(0, 'utf8')) : w.json(flags.input);
  };
  if (action === 'setup') {
    check(flags.root?.trim(), 'Setup requires --root <project folder>.');
    w.ensure();
  } else if (!w.has(w.dbFile)) {
    check(['check', 'menu', 'home'].includes(action), 'Run setup with --root <project folder> first.');
    return {
      ...info,
      root,
      dataDirectory: w.home,
      setupRequired: true,
      missingFolders: w.missing(),
      projects: w.projects(),
      choices: menus[mode],
      legacy: w.has('studio/voices.json'),
    };
  }
  const store = await openStore(w);
  try {
    const tx = store.transaction;
    const configure = async (patch) => {
      const settings = tx(() => store.configure(patch));
      if (patch.gui === false) await stopDashboards(w);
      return settings;
    };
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
        dataDirectory: w.home,
        setupRequired: false,
        missingFolders,
        missingAssets: [settings.font, settings.watermark].filter((f) => f && !w.has(f)),
        settings,
        selected,
        narrator: defaultNarrator(settings),
        onlineVoices: onlineVoices(settings.language),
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
      const patch = flags.input ? readInput() : null;
      const added = tx(() => {
        const slugs = store.importLegacy();
        if (patch) store.configure(patch);
        else w.mkdir(store.settings().output);
        for (const slug of w.projects()) w.mkdir(media + '/' + slug);
        return slugs;
      });
      if (patch?.gui === false) await stopDashboards(w);
      return { ...summary(), added, render: probe(w) };
    }
    if (action === 'menu') return { ...summary(), choices: menus[mode] };
    if (action === 'home') {
      const state = summary();
      return { ...state, ...openHome(w, state.settings, page, flags) };
    }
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
    if (action === 'attachments') return readAttachments(w, key);
    if (action === 'edits') return readEdits(w, store, key);
    if (action === 'styles') {
      const input = flags.input ? readInput() : {};
      for (const field of ['name', 'topic', 'project', 'clip', 'notes', 'note', 'primary'])
        if (flags[field] != null) input[field] = flags[field];
      for (const field of ['start', 'end', 'version', 'revision'])
        if (flags[field] != null) input[field] = Number(flags[field]);
      if (flags.use) input.use = flags.use.split(',');
      if (flags.rules) input.rules = JSON.parse(flags.rules);
      if (flags.storyboard) input.storyboard = true;
      const result = await training(w, store, key || 'list', arg, input, {
        file: flags.file,
        confirmed: flags.confirmed,
      });
      if (result.id && !['cancel', 'evidence'].includes(key))
        return { ...result, ...(await training(w, store, 'show', result.id)) };
      return result;
    }
    if (action === 'settings') {
      if (key === 'online-voice') {
        check(!flags.input, 'Use settings online-voice [SPEAKER].');
        if (!arg) return { browserVoice: store.settings().browserVoice, choices: onlineCatalog };
        const choice = onlineCatalog.find((v) => v.speaker.toLowerCase() === arg.toLowerCase());
        check(choice, 'Choose an online voice: ' + onlineCatalog.map((v) => v.speaker).join(', '));
        const { language, browserVoice, voiceSource } = await configure({
          language: choice.language,
          browserVoice: choice.speaker,
          voiceSource: 'browser',
        });
        return { language, browserVoice, voiceSource };
      }
      if (key === 'voice-source') {
        check(!flags.input, 'Use settings voice-source [auto|elevenlabs|browser].');
        if (!arg) return { voiceSource: store.settings().voiceSource };
        return { voiceSource: (await configure({ voiceSource: arg })).voiceSource };
      }
      if (key) {
        check(
          key === 'gui' && !flags.input && ['on', 'off', undefined].includes(arg),
          'Use settings gui [on|off].',
        );
        if (!arg) return { gui: store.settings().gui };
        return { gui: (await configure({ gui: arg === 'on' })).gui };
      }
      return flags.input ? await configure(readInput()) : store.settings();
    }
    if (action === 'backup') return { backup: store.backup() };
    if (action === 'reset-settings') {
      check(flags.confirmed, 'Confirm settings before resetting.');
      const patch = {};
      for (const field of readInput().fields) {
        check(Object.hasOwn(defaults, field), 'Invalid field.');
        patch[field] = defaults[field];
      }
      const backup = store.backup();
      return { backup, settings: await configure(patch) };
    }
    if (action === 'restore-settings') {
      check(flags.confirmed, 'Confirm before restoring settings.');
      const input = readInput();
      const backup = store.backup();
      return { backup, settings: await configure(input.settings) };
    }
    if (action === 'export-memory') {
      const file = w.home + '/backups/memory-' + randomUUID() + '.json';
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
        check(flags.confirmed, 'Confirm the memory category before resetting.');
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
      check(selected, 'Select a voice first.');
      requireElevenLabs(selected);
      if (action === 'api-verify') return verifyAPI(store, selected);
      if (action === 'voice-verified') check(flags.input, 'Use --input with the verified MCP result.');
      const actual =
        action === 'mcp-verify' ? await searchVoices(selected.name.split(/ [-–—] /)[0], selected) : selected;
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
      check(files.length, 'No exports recorded.');
      const invalid = files
        .filter((r) => !w.has(r.file) || checksum(w.path(r.file)) !== r.digest)
        .map((r) => r.file);
      check(!invalid.length, 'Changed or missing file: ' + invalid.join(', '));
      return { verified: files.length };
    }
    const ctx = context(w, store, key);
    const estimate = flags.credits != null ? Number(flags.credits) : null;
    const current = store.get('SELECT * FROM runs WHERE slug=? AND revision=?', key, ctx.revision);
    if (current && action !== 'publish' && action !== 'render')
      throw Error('Export started. Resume publish or create a new version.');
    if (action === 'online-plan') return onlinePlan(ctx, arg);
    if (action === 'online-attach') return attachOnline(ctx, arg, flags.file, flags.srt, flags.confirmed);
    if (action === 'voice-begin') return begin(ctx, estimate);
    if (action === 'voice-clear') {
      check(flags.confirmed && arg, 'Check charge status and recording ID before reopening.');
      const row = store.run("DELETE FROM recordings WHERE slug=? AND id=? AND state='pending'", key, arg);
      check(row.changes === 1, 'Pending ID missing.');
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
    throw Error('Unknown command. Try menu or check.');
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
