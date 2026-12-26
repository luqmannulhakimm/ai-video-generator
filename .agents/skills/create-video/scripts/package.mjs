import fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { check, workspace } from './workspace.mjs';

export const remote = 'https://github.com/luqmannulhakimm/ai-video-generator.git';
export const receipt = '.installation.json';
const name = /^---\r?\nname:[ \t]*create-video[ \t]*\r?\n/;

// Validate the incoming list as data. An older updater can install newly added files.
export function packageFiles(manifest, description) {
  check(name.test(description), 'Unexpected skill name.');
  check(
    Array.isArray(manifest) &&
      [
        'SKILL.md',
        'scripts/studio.mjs',
        'scripts/update.mjs',
        'scripts/package.mjs',
        'scripts/workspace.mjs',
      ].every((p) => manifest.includes(p)),
    'Incomplete create-video package.',
  );
  const names = new Set(['manifest.json']);
  for (const file of manifest) {
    check(
      typeof file === 'string' &&
        /^(?:SKILL\.md|(?:agents|dashboard|references|scripts)\/[\w-]+\.\w+)$/.test(file) &&
        !names.has(file),
      'Invalid package path.',
    );
    names.add(file);
  }
  return names;
}

export function readPackage(dir) {
  const source = workspace(dir);
  const files = new Map();
  for (const file of packageFiles(source.json('manifest.json'), source.read('SKILL.md'))) {
    const path = source.path(file);
    check(fs.lstatSync(path).isFile(), 'Check file ' + file);
    files.set(file, fs.readFileSync(path));
  }
  const digest = createHash('sha256');
  for (const [file, data] of files) {
    digest.update(JSON.stringify([file, data.length])).update(data);
  }
  return { files, digest: digest.digest('hex') };
}

// Older installations used a different name and sometimes a nested entry point.
// Identify them by their package contents without executing any installed code.
export function previousSkill(dir) {
  const copy = workspace(dir);
  const description = copy.read('SKILL.md') ?? '';
  const match = /^---\r?\nname: ([a-z]+-video)\r?\n/.exec(description);
  if (!match || name.test(description)) return null;
  if (!copy.has('scripts/studio.mjs') || !copy.has('scripts/workspace.mjs')) return null;
  const updater = copy.read('scripts/update.mjs');
  if (updater && !updater.includes(remote)) return null;
  if (!description.includes('# AI Video Generator') && !name.test(copy.read('references/SKILL.md')))
    return null;
  return match[1];
}

export function installPackage(pkg, dest, revision, update, previous = dest) {
  const exists = fs.lstatSync(previous, { throwIfNoEntry: false });
  if (dest !== previous)
    check(exists && !fs.lstatSync(dest, { throwIfNoEntry: false }), 'Installation changed. Try again.');
  if (exists) {
    check(
      exists.isDirectory() &&
        update &&
        (name.test(workspace(previous).read('SKILL.md')) || previousSkill(previous)),
      'Destination already exists. Use --update to upgrade an installed copy.',
    );
    check(
      !['.git', workspace(previous).home, 'studio', 'output'].some((p) => fs.existsSync(join(previous, p))),
      'Keep the skill separate from repositories and studio data.',
    );
  }
  const id = randomUUID();
  const temp = dest + '.install-' + id;
  const backup = join(dirname(dirname(dest)), 'create-video-backups', id);
  fs.mkdirSync(temp, { recursive: true });
  try {
    for (const [rel, data] of pkg.files) {
      fs.mkdirSync(dirname(join(temp, rel)), { recursive: true });
      fs.writeFileSync(join(temp, rel), data, { flag: 'wx' });
    }
    fs.writeFileSync(join(temp, receipt), JSON.stringify({ revision, digest: pkg.digest }) + '\n');
    check(readPackage(temp).digest === pkg.digest, 'Could not verify the staged skill.');
    if (exists) {
      fs.mkdirSync(dirname(backup), { recursive: true });
      fs.renameSync(previous, backup);
    }
    try {
      fs.renameSync(temp, dest);
    } catch (error) {
      if (exists) fs.renameSync(backup, previous);
      throw error;
    }
    return exists ? backup : null;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
