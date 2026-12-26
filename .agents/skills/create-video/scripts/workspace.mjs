import fs from 'node:fs';
import { dirname, join, resolve, parse } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';

export const source = 'studio/src/videos',
  media = 'studio/public/videos';
const defaultHome = '.create-video';

// Reuse an existing studio in place. Asset paths and Python environments
// can refer to its original directory, even after the skill itself is renamed.
function studioDirectory(root) {
  if (fs.existsSync(join(root, defaultHome, 'studio.sqlite')) || !fs.existsSync(root)) return defaultHome;
  const matches = fs.readdirSync(root, { withFileTypes: true }).filter(
    (entry) =>
      entry.isDirectory() &&
      /^\.[a-z]+-video$/.test(entry.name) &&
      fs.lstatSync(join(root, entry.name, 'studio.sqlite'), { throwIfNoEntry: false })?.isFile(),
  );
  check(matches.length < 2, 'Multiple studio databases found. Choose a folder with one studio.');
  return matches[0]?.name ?? defaultHome;
}

export const now = () => new Date().toISOString();
export const hash = (...parts) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
export const check = (ok, message) => {
  if (!ok) throw Error(message);
};
export const isSlug = (key) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key ?? '');
export function field(value, key) {
  check(typeof value === 'string' && value.trim() && !/[\x00-\x1f]/.test(value), 'Check field ' + key);
  return value.trim();
}
export function voice(value) {
  const voice_id = field(value?.voice_id, 'voice_id');
  check(/^[a-zA-Z0-9_-]+$/.test(voice_id), 'Invalid voice ID.');
  return { name: field(value?.name, 'name'), voice_id };
}
const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;
export function slugify(text) {
  let key = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 55)
    .replace(/^-|-$/g, '');
  if (!key) key = 'video-' + hash(text).slice(0, 8);
  return reserved.test(key) ? 'video-' + key : key;
}
export function fileTitle(topic) {
  let name = field(topic, 'topic')
    .normalize('NFC')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  while (Buffer.byteLength(name) > 150) name = Array.from(name).slice(0, -1).join('');
  name = name.replace(/^[. ]+|[. ]+$/g, '');
  if (!name) name = slugify(topic);
  return reserved.test(name) ? 'Video ' + name : name;
}
export function checksum(path) {
  const h = createHash('sha256'),
    buf = Buffer.alloc(1024 * 1024),
    fd = fs.openSync(path, 'r');
  try {
    for (let n; (n = fs.readSync(fd, buf)) > 0;) h.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex');
}
export function preflight() {
  const git = spawnSync('git', ['--version'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
  const [major, minor] = process.versions.node.split('.').map(Number);
  return {
    os: process.platform,
    node: process.version,
    nodeOK: major > 22 || (major === 22 && minor >= 13),
    git: git.status === 0 ? git.stdout.trim() : null,
    apiKeyPresent: Boolean(process.env.ELEVENLABS_API_KEY),
  };
}

export function resolveRoot(requested) {
  if (requested)
    return resolve(
      requested === '~'
        ? homedir()
        : requested.startsWith('~/')
          ? join(homedir(), requested.slice(2))
          : requested,
    );
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    if (
      fs.existsSync(join(dir, defaultHome, 'studio.sqlite')) ||
      fs.existsSync(join(dir, 'studio', 'voices.json')) ||
      (fs.existsSync(join(dir, 'studio')) && studioDirectory(dir) !== defaultHome)
    )
      return dir;
    if (dirname(dir) === dir) return process.cwd();
  }
}

export function workspace(root) {
  check(root !== parse(root).root, 'Choose a studio folder below the drive root.');
  check(
    !fs.lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink(),
    'Select the actual root directory.',
  );
  const home = studioDirectory(root);
  const dbFile = home + '/studio.sqlite';
  const folders = [
    source,
    media,
    'output',
    home,
    ...['backups', 'characters', 'brand', 'requests', 'work'].map((n) => home + '/' + n),
  ];
  function path(rel) {
    let dest = root;
    for (const part of rel.split('/')) {
      check(
        part &&
          part !== '.' &&
          part !== '..' &&
          !/[\\:\0]/.test(part) &&
          !reserved.test(part) &&
          !/[. ]$/.test(part),
        'Invalid path: ' + rel,
      );
      dest = join(dest, part);
      check(
        !fs.lstatSync(dest, { throwIfNoEntry: false })?.isSymbolicLink(),
        'Symbolic link inside project: ' + rel,
      );
    }
    return dest;
  }
  const has = (rel) => fs.existsSync(path(rel));
  const read = (rel) => (has(rel) ? fs.readFileSync(path(rel), 'utf8').replace(/^\uFEFF/, '') : null);
  const json = (rel) => {
    const data = read(rel);
    check(data, 'Required file: ' + rel);
    try {
      return JSON.parse(data);
    } catch {
      throw Error('Correct JSON in ' + rel);
    }
  };
  function write(rel, value) {
    const dest = path(rel),
      tmp = dest + '.' + randomUUID() + '.tmp';
    try {
      fs.writeFileSync(
        tmp,
        Buffer.isBuffer(value) || typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n',
        { flag: 'wx', mode: 0o600 },
      );
      fs.renameSync(tmp, dest);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  const mkdir = (rel) => fs.mkdirSync(path(rel), { recursive: true });
  const missing = () =>
    folders.filter((f) => !fs.statSync(path(f), { throwIfNoEntry: false })?.isDirectory());
  function ensure() {
    for (const dir of folders) mkdir(dir);
    for (const dir of [source, media, home, 'output']) {
      const test = path(dir + '/.test-' + randomUUID());
      fs.writeFileSync(test, '', { flag: 'wx' });
      fs.unlinkSync(test);
    }
  }
  function projects() {
    return !has(source)
      ? []
      : fs
          .readdirSync(path(source), { withFileTypes: true })
          .filter((e) => e.isDirectory() && isSlug(e.name) && has(source + '/' + e.name + '/project.json'))
          .map((e) => e.name)
          .sort();
  }
  return { root, home, dbFile, path, has, read, write, json, mkdir, missing, ensure, projects };
}
