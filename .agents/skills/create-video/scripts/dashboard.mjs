import fs from 'node:fs';
import http from 'node:http';
import { pipeline } from 'node:stream/promises';
import { diskBudget, listStyles, training } from './training.mjs';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { basename, extname, isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';
import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { workspace, resolveRoot, source, hash, check } from './workspace.mjs';
import { openStore } from './store.mjs';
import { status } from './production.mjs';
import { exportKey, saveEdits, sequence, uploadAttachment } from './edits.mjs';
import {
  attachmentLimit,
  attachmentTypes,
  draftFolder,
  listAttachments,
  projectFolder,
  saveAttachments,
  uploadProjectFile,
} from './attachments.mjs';
import { defaultNarrator, onlineCatalog, onlineVoices } from './online.mjs';
import { defaultPort, identityFor, runningDashboards, trackDashboard } from './gui.mjs';

const { values: opts } = parseArgs({
  options: {
    root: { type: 'string' },
    port: { type: 'string' },
    page: { type: 'string' },
    open: { type: 'boolean' },
    auto: { type: 'boolean' },
    background: { type: 'boolean' },
  },
});
const root = resolveRoot(opts.root),
  w = workspace(root);
const port = Number(opts.port ?? defaultPort);
check(Number.isInteger(port) && port >= 0 && port <= 65535, 'Invalid port.');
check(w.has(w.dbFile) || opts.root?.trim(), 'Choose a studio folder with --root "path".');
const entry = fileURLToPath(new URL('studio.mjs', import.meta.url));
const assets = new Map(
  [
    'index.html',
    'app.js',
    'attachments.js',
    'editor.css',
    'editor.js',
    'markup.js',
    'style.css',
    'training.css',
    'training.js',
    'icons.js',
    'inter-tight.woff2',
    'inter-tight-license.txt',
  ].map((name) => ['/' + name, new URL('../dashboard/' + name, import.meta.url)]),
);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.srt': 'application/octet-stream',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
};
const identity = identityFor(w);
const page = ['history', 'characters', 'memory', 'style', 'training', 'voice', 'settings'].includes(opts.page)
  ? '#' + opts.page
  : '';
function openBrowser(url) {
  const [bin, ...args] =
    process.platform === 'win32' && isAbsolute(url)
      ? ['explorer.exe', url]
      : process.platform === 'darwin'
        ? ['open', url]
        : process.platform === 'win32'
          ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
          : ['xdg-open', url];
  const child = spawn(bin, args, { detached: true, stdio: 'ignore' });
  child.unref();
  return new Promise((resolve) => {
    // Some launchers stay attached to a running browser. Only wait for early failures.
    const timer = setTimeout(() => resolve(true), 1000);
    child.once('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}
async function announce(url, reused = false) {
  const link = url + '/' + page;
  if (opts.open || (opts.auto && (!reused || page))) {
    const opened = await openBrowser(link);
    if (!opened && opts.auto) {
      if (!reused) shutdown();
      console.error('Could not open a browser. Continuing in chat.');
      process.exitCode = 1;
      return;
    }
    if (!opened) console.error('Open the printed URL in your browser.');
  }
  console.log(link);
  process.send?.(link);
}
function cli(args, body) {
  return new Promise((resolve, reject) => {
    const p = execFile(
      process.execPath,
      [entry, ...args, '--root', root, ...(body ? ['--input', '-'] : [])],
      { timeout: 180000, maxBuffer: 4 * 1024 * 1024 },
      (err, out, stderr) => {
        if (err) return reject(Error(stderr.trim().slice(-600) || 'Could not complete this action.'));
        try {
          resolve(JSON.parse(out));
        } catch {
          reject(Error('Unexpected studio response.'));
        }
      },
    );
    p.stdin.on('error', () => {});
    p.stdin.end(body ? JSON.stringify(body) : '');
  });
}
let health;
const files = new Map();
const referenceFiles = new Map();
function referenceUrl(file) {
  const key = hash(identity, file);
  referenceFiles.set(key, file);
  return '/media/' + key;
}
function attachmentLinks(folder, names) {
  return listAttachments(w, folder, names).map(({ file, ...item }) =>
    file ? { ...item, url: referenceUrl(file) } : item,
  );
}
function register(file, bytes) {
  const ext = extname(file).toLowerCase();
  if (
    !['.mp4', '.png', '.wav', '.srt', '.md', '.txt', '.jpg', '.jpeg', '.webp'].includes(ext) ||
    !w.has(file)
  )
    return null;
  const id = hash(identity, file);
  files.set(id, file);
  return { url: '/media/' + id, name: basename(file), ext, bytes };
}
async function state() {
  if (!w.has(w.dbFile)) return { setupRequired: true, root };
  if (!health) await healthCheck();
  files.clear();
  const db = await openStore(w);
  try {
    const settings = db.settings();
    const missing = w.missing();
    if (!w.has(settings.output) && !missing.includes(settings.output)) missing.push(settings.output);
    const projects = db.all('SELECT slug,topic,created FROM projects ORDER BY created DESC').map((p) => {
      const dir = source + '/' + p.slug;
      try {
        const brief = w.json(dir + '/project.json');
        const s = status(w, db, p.slug);
        const artifacts = db
          .all('SELECT file,bytes,revision,digest FROM artifacts WHERE slug=? ORDER BY rowid DESC', p.slug)
          .map((x) => {
            const asset = register(x.file, x.bytes);
            if (asset?.ext === '.mp4') {
              asset.key = exportKey(p.slug, x);
              asset.folder = x.file.slice(0, x.file.lastIndexOf('/'));
            }
            return asset && { ...asset, revision: x.revision };
          })
          .filter(Boolean);
        return {
          ...p,
          stage: s.stage,
          sequence: sequence(w, p.slug, s),
          seconds: brief.seconds,
          platform: brief.platform,
          styleRef: db.project(p.slug).styleRef,
          voice: s.actualVoice || brief.voice?.name,
          ...(brief.attachments?.length
            ? {
                attachmentId: brief.attachmentId,
                attachments: attachmentLinks(projectFolder(p.slug), brief.attachments.map((a) => a.name)),
              }
            : {}),
          files: artifacts,
          folder: s.output,
        };
      } catch {
        return { ...p, stage: 'needs-attention', files: [] };
      }
    });
    const actors = db.all('SELECT id,current FROM characters ORDER BY name').map((a) => {
      const items = Array.from({ length: a.current }, (_, i) => db.character(a.id, a.current - i));
      return {
        ...items[0],
        versions: items,
        portrait: items[0].references?.map((f) => register(f)).find((f) => f?.ext.match(/png|webp|jpg|jpeg/))
          ?.url,
      };
    });
    return {
      root,
      settings,
      attachmentTypes,
      attachmentLimit,
      narrator: defaultNarrator(settings),
      onlineCatalog,
      onlineVoices: onlineVoices(settings.language),
      missing,
      projects,
      styles: listStyles(w, db, referenceUrl),
      actors,
      health,
      voices: db.all('SELECT * FROM voices ORDER BY name'),
      ideas: db.list('ideas'),
      preferences: db.list('preferences'),
      revision: hash(settings),
    };
  } finally {
    db.close();
  }
}
async function healthCheck() {
  const { node, git, sqlite, render, apiKeyPresent } = await cli(['check']);
  health = { node, git, sqlite, render, apiKeyPresent };
}
async function styleAction(d, file) {
  const db = await openStore(w);
  try {
    check(
      [
        'list',
        'create',
        'show',
        'add',
        'configure',
        'remove',
        'analyse',
        'review',
        'preview',
        'approve',
        'edit',
        'activate',
        'default',
        'archive',
        'restore',
        'purge',
        'delete',
        'cancel',
        'apply',
      ].includes(d.op),
      'Unknown style action.',
    );
    const result = await training(w, db, d.op, d.id, d.value, {
      link: referenceUrl,
      file,
      confirmed: d.confirmed === true,
    });
    if (['remove', 'purge', 'delete', 'preview', 'review'].includes(d.op))
      for (const [key, path] of referenceFiles) if (!w.has(path)) referenceFiles.delete(key);
    return result;
  } finally {
    db.close();
  }
}
async function uploadReference(req) {
  check(w.has(w.dbFile), 'Set up the studio first.');
  const bytes = Number(req.headers['content-length']);
  diskBudget(w, bytes);
  const { id, revision, name, start, end } = JSON.parse(decodeURIComponent(req.headers['x-reference'] || ''));
  const ext = extname(name).toLowerCase();
  check(['.mp4', '.mov', '.webm'].includes(ext), 'Choose MP4, MOV or WebM.');
  const temp = w.path(w.home + '/requests/reference-' + randomUUID() + ext);
  try {
    await pipeline(req, fs.createWriteStream(temp, { flags: 'wx', mode: 0o600 }));
    check(fs.statSync(temp).size === bytes, 'Incomplete upload. Try again.');
    return await styleAction({ op: 'add', id, value: { revision, name: basename(name), start, end } }, temp);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
async function action(d) {
  switch (d.action) {
    case 'draft-files':
      return attachmentLinks(draftFolder(d.batch), d.names);
    case 'save-attachments':
      return saveAttachments(w, d);
    case 'show-attachments': {
      const folder = d.slug ? projectFolder(d.slug) : draftFolder(d.batch);
      const path = w.path(folder);
      check(fs.statSync(path, { throwIfNoEntry: false })?.isDirectory(), 'Attachment folder missing.');
      check(await openBrowser(path), 'Could not open the attachment folder.');
      return {};
    }
    case 'edits': {
      const db = await openStore(w);
      try {
        return saveEdits(w, db, d);
      } finally {
        db.close();
      }
    }
    case 'style':
      return styleAction(d);
    case 'stop':
      return {};
    case 'switch': {
      check(
        typeof d.root === 'string' && isAbsolute(d.root) && d.trusted === true,
        'Confirm an absolute path to a trusted folder.',
      );
      const next = resolveRoot(d.root);
      check(next !== homedir() && next !== root, 'Choose another studio folder.');
      workspace(next);
      check(!fs.existsSync(next) || fs.statSync(next).isDirectory(), 'Choose a directory.');
      const url = await new Promise((resolve, reject) => {
        execFile(
          process.execPath,
          [fileURLToPath(import.meta.url), '--root', next, '--background'],
          { timeout: 5000 },
          (err, out) => {
            if (err || !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(out.trim()))
              reject(Error('Unable to start the selected studio.'));
            else resolve(out.trim());
          },
        );
      });
      return { url };
    }
    case 'setup': {
      const first = !w.has(w.dbFile);
      await cli(['setup']);
      if (first) trackDashboard(w, server);
      await healthCheck();
      return { root };
    }
    case 'check':
      await healthCheck();
      return health;
    case 'runtime':
      await cli(['runtime']);
      await healthCheck();
      return health;
    case 'settings': {
      const db = await openStore(w);
      try {
        return db.transaction(() => {
          check(
            d.revision === hash(db.settings()),
            'Settings changed in another window. Refresh before saving.',
          );
          check(d.patch && typeof d.patch === 'object' && !Array.isArray(d.patch), 'Expected settings.');
          return db.configure(d.patch);
        });
      } finally {
        db.close();
      }
    }
    case 'backup':
      return cli(['backup']);
    case 'export':
      return cli(['export-memory']);
    case 'verify':
      return cli([d.api ? 'api-verify' : 'mcp-verify']);
    case 'search':
      return cli(['mcp-search'], { search: d.search });
    case 'reveal': {
      const output = (await cli(['settings'])).output;
      const dir = d.folder || output;
      check(
        dir === output ||
          [...files.values()].some((f) => f.slice(0, f.lastIndexOf('/')) === dir && f.endsWith('.mp4')),
        'Choose an export folder.',
      );
      const path = w.path(dir);
      check(fs.statSync(path).isDirectory(), 'Folder missing. Run setup.');
      openBrowser(path);
      return {};
    }
    case 'actor': {
      const actor = d.actor;
      if (actor.references)
        check(
          actor.references.every(
            (f) => f.startsWith(w.home + '/characters/') || f.startsWith(w.home + '/brand/'),
          ),
          'Use images imported through the studio.',
        );
      return cli(['characters', 'save'], actor);
    }
    case 'upload': {
      const ext = String(d.ext).toLowerCase();
      check(
        ['.jpg', '.jpeg', '.png', '.webp', '.otf', '.ttf'].includes(ext),
        'Choose a PNG, JPG, WebP, OTF or TTF file.',
      );
      const data = Buffer.from(d.data, 'base64');
      check(data.length > 0 && data.length <= 8 * 1024 * 1024, 'Choose a file up to 8 MB.');
      const file = w.home + '/brand/' + randomUUID() + ext;
      fs.writeFileSync(w.path(file), data, { flag: 'wx', mode: 0o600 });
      return { file };
    }
    case 'memory': {
      check(
        ['preferences', 'ideas'].includes(d.table) && ['save', 'forget', 'reset'].includes(d.op),
        'Invalid memory action.',
      );
      check(!d.id || /^[a-f0-9-]+$/.test(d.id), 'Invalid record.');
      if (d.op === 'reset') check(d.confirm === d.table, 'Confirm the selected category.');
      return cli(
        [d.table, d.op, ...(d.id ? [d.id] : []), ...(d.op === 'reset' ? ['--confirmed'] : [])],
        d.op === 'save' ? d.value : null,
      );
    }
    default:
      throw Error('Unknown action.');
  }
}
function serveMedia(req, res, id) {
  const file = files.get(id) || referenceFiles.get(id);
  if (!file || !w.has(file)) {
    res.writeHead(404);
    return res.end();
  }
  const path = w.path(file),
    stat = fs.statSync(path);
  check(stat.isFile(), 'File missing.');
  const size = stat.size,
    range = req.headers.range;
  let start = 0,
    end = size - 1;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      if (m[1] && m[2]) end = Math.min(end, Number(m[2]));
    }
    if (!m || start > end || !Number.isSafeInteger(start)) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size });
      return res.end();
    }
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  }
  res.setHeader(
    'Content-Disposition',
    "inline; filename*=UTF-8''" + encodeURIComponent(basename(file)).replaceAll("'", '%27'),
  );
  res.writeHead(range ? 206 : 200, {
    'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
  });
  if (req.method === 'HEAD' || !size) return res.end();
  const stream = fs.createReadStream(path, { start, end });
  res.on('close', () => stream.destroy());
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}
const server = http.createServer(async (req, res) => {
  const json = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
  );
  const host = req.headers.host,
    p = server.address().port;
  if (
    !['127.0.0.1:' + p, 'localhost:' + p].includes(host) ||
    (req.headers.origin && req.headers.origin !== 'http://' + host) ||
    (req.url !== '/' && ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']))
  )
    return json(403, { error: 'Local access only.' });
  const path = req.url === '/' ? '/index.html' : req.url;
  try {
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (assets.has(path)) {
        res.setHeader('Content-Type', types[extname(path)]);
        return res.end(fs.readFileSync(assets.get(path)));
      }
      if (path.startsWith('/media/')) return serveMedia(req, res, path.slice(7));
      if (path === '/identity') return json(200, { identity });
      if (path === '/api/state' && req.headers['x-studio'] === '1') return json(200, await state());
    }
    if (
      req.method === 'POST' &&
      ['/api/reference', '/api/edit-attachment', '/api/project-attachment'].includes(path) &&
      req.headers['x-studio'] === '1' &&
      req.headers.origin === 'http://' + host &&
      req.headers['content-type'] === 'application/octet-stream'
    ) {
      if (path === '/api/reference') return json(200, await uploadReference(req));
      check(w.has(w.dbFile), 'Set up the studio first.');
      if (path === '/api/project-attachment') {
        const item = await uploadProjectFile(w, req);
        const url = referenceUrl(draftFolder(item.batch) + '/' + item.name);
        return json(200, { ...item, url });
      }
      const db = await openStore(w);
      try {
        return json(200, await uploadAttachment(w, db, req));
      } finally {
        db.close();
      }
    }
    if (
      req.method === 'POST' &&
      path === '/api/action' &&
      req.headers['x-studio'] === '1' &&
      req.headers.origin === 'http://' + host &&
      req.headers['content-type'] === 'application/json'
    ) {
      const chunks = [];
      let n = 0;
      for await (const part of req) {
        n += part.length;
        if (n > 12 * 1024 * 1024) return json(413, { error: 'File is too large.' });
        chunks.push(part);
      }
      const d = JSON.parse(Buffer.concat(chunks).toString());
      check(['setup', 'switch', 'stop'].includes(d.action) || w.has(w.dbFile), 'Set up the studio first.');
      const result = await action(d);
      if (d.action === 'stop' || (d.action === 'settings' && d.patch.gui === false)) {
        res.setHeader('Connection', 'close');
        res.once('finish', shutdown);
      }
      return json(200, result);
    }
    return json(404, { error: 'Not found.' });
  } catch (e) {
    if (!res.headersSent) json(400, { error: e.message });
    else res.destroy();
  }
});
function shutdown() {
  server.close();
  server.closeAllConnections();
}
async function launch() {
  const [active] = await runningDashboards(w, opts.port == null ? undefined : port);
  if (active) return announce(active, true);
  if (opts.background) {
    const proc = spawn(
      process.execPath,
      [
        fileURLToPath(import.meta.url),
        '--root',
        root,
        ...(opts.port ? ['--port', String(port)] : []),
        '--page',
        opts.page || '',
        ...(opts.open ? ['--open'] : []),
        ...(opts.auto ? ['--auto'] : []),
      ],
      { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], detached: true, windowsHide: true },
    );
    proc.once('message', (msg) => {
      console.log(msg);
      proc.disconnect();
      proc.unref();
    });
    proc.once('exit', (code) => {
      if (code) {
        console.error(
          opts.auto
            ? 'Dashboard unavailable. Continuing in chat.'
            : 'Could not start the dashboard. Check the port.',
        );
        process.exitCode = code;
      }
    });
    return;
  }
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && !opts.port) server.listen(0, '127.0.0.1');
    else {
      console.error('Port unavailable. Choose another --port.');
      process.exitCode = 1;
    }
  });
  server.once('listening', () => {
    trackDashboard(w, server);
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    const url = 'http://127.0.0.1:' + server.address().port;
    announce(url);
  });
  server.listen(port, '127.0.0.1');
}
await launch();
