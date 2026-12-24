import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const { values } = parseArgs({
  options: { dest: { type: 'string' }, root: { type: 'string' }, update: { type: 'boolean' } },
});
const source = fileURLToPath(new URL('./.agents/skills/buat-video/', import.meta.url));
const dest = resolve(
  values.dest || join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'skills', 'buat-video'),
);
const manifest = [
  'SKILL.md',
  'scripts/dashboard.mjs',
  'scripts/gui.mjs',
  ...['index.html', 'app.js', 'icons.js', 'wave.js', 'style.css'].map((name) => 'dashboard/' + name),
  'agents/openai.yaml',
  ...['setup', 'ideas', 'memory', 'production', 'online'].map((name) => 'references/' + name + '.md'),
  ...[
    'studio',
    'workspace',
    'store',
    'story',
    'runtime',
    'production',
    'narration',
    'elevenlabs',
    'online',
  ].map((name) => 'scripts/' + name + '.mjs'),
  'scripts/render.py',
  'scripts/animator.py',
  'scripts/requirements.txt',
];

function install() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw Error('Use Node.js 22.13+.');
  if (resolve(source) === dest) throw Error('The skill is already available in this clone.');
  const exists = fs.lstatSync(dest, { throwIfNoEntry: false });
  if (
    exists &&
    (!exists.isDirectory() ||
      !values.update ||
      !/^name:\s*buat-video\s*$/m.test(fs.readFileSync(join(dest, 'SKILL.md'), 'utf8')))
  ) {
    throw Error('Destination already exists. Use --update to upgrade an installed copy.');
  }
  const id = randomUUID();
  const temp = dest + '.install-' + id;
  const backup = join(dirname(dirname(dest)), 'buat-video-backups', id);
  fs.mkdirSync(temp, { recursive: true });
  try {
    for (const rel of manifest) {
      if (!fs.lstatSync(join(source, rel)).isFile()) throw Error('Check file ' + rel);
      fs.mkdirSync(dirname(join(temp, rel)), { recursive: true });
      fs.copyFileSync(join(source, rel), join(temp, rel), fs.constants.COPYFILE_EXCL);
    }
    if (exists) {
      fs.mkdirSync(dirname(backup), { recursive: true });
      fs.renameSync(dest, backup);
    }
    try {
      fs.renameSync(temp, dest);
    } catch (error) {
      if (exists) fs.renameSync(backup, dest);
      throw error;
    }
    console.log('Installed skill in ' + dest);
    if (exists) console.log('Previous version backed up in ' + backup);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  if (values.root) {
    execFileSync(
      process.execPath,
      [join(dest, 'scripts', 'studio.mjs'), 'setup', '--root', resolve(values.root)],
      { stdio: 'inherit' },
    );
  }
  console.log('Open your studio folder in a new Codex session and type $buat-video setup.');
}
try {
  install();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
