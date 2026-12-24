import { parseArgs } from 'node:util';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { installPackage, readPackage } from './.agents/skills/buat-video/scripts/package.mjs';
import { sourceRevision } from './.agents/skills/buat-video/scripts/update.mjs';

const { values } = parseArgs({
  options: { dest: { type: 'string' }, root: { type: 'string' }, update: { type: 'boolean' } },
});
const source = fileURLToPath(new URL('./.agents/skills/buat-video/', import.meta.url));
const dest = resolve(
  values.dest || join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'skills', 'buat-video'),
);

function install() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw Error('Use Node.js 22.13+.');
  if (resolve(source) === dest) throw Error('The skill is already available in this clone.');
  const backup = installPackage(readPackage(source), dest, sourceRevision(), values.update);
  console.log('Installed skill in ' + dest);
  if (backup) console.log('Previous version backed up in ' + backup);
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
