import { parseArgs } from 'node:util';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { installPackage, previousSkill, readPackage } from './.agents/skills/create-video/scripts/package.mjs';
import { sourceRevision } from './.agents/skills/create-video/scripts/update.mjs';

const { values } = parseArgs({
  options: { dest: { type: 'string' }, root: { type: 'string' }, update: { type: 'boolean' } },
});
const source = fileURLToPath(new URL('./.agents/skills/create-video/', import.meta.url));
const skills = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'skills');
const dest = resolve(values.dest || join(skills, 'create-video'));

function previousInstall() {
  if (values.dest || existsSync(dest) || !existsSync(skills)) return dest;
  const matches = readdirSync(skills, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^[a-z]+-video$/.test(entry.name))
    .filter((entry) => previousSkill(join(skills, entry.name)) === entry.name);
  if (matches.length > 1) throw Error('Multiple older copies found. Choose one with --dest.');
  return matches.length ? join(skills, matches[0].name) : dest;
}

function install() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw Error('Use Node.js 22.13+.');
  if (resolve(source) === dest) throw Error('The skill is already available in this clone.');
  const backup = installPackage(readPackage(source), dest, sourceRevision(), values.update, previousInstall());
  console.log('Installed skill in ' + dest);
  if (backup) console.log('Previous version backed up in ' + backup);
  if (values.root) {
    execFileSync(
      process.execPath,
      [join(dest, 'scripts', 'studio.mjs'), 'setup', '--root', resolve(values.root)],
      { stdio: 'inherit' },
    );
  }
  console.log('Open your studio folder in a new Codex session.');
  console.log('Type $create-video start for the dashboard or $create-video cli for chat.');
}
try {
  install();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
