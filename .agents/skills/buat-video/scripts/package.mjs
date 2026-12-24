import fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { check, workspace } from './workspace.mjs';

export const receipt = '.installation.json';
const name = /^name:\s*buat-video\s*$/m;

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
    'Incomplete buat-video package.',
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
  const digest = createHash('sha256');
  for (const file of packageFiles(source.json('manifest.json'), source.read('SKILL.md'))) {
    const path = source.path(file);
    check(fs.lstatSync(path).isFile(), 'Check file ' + file);
    const data = fs.readFileSync(path);
    files.set(file, data);
    digest.update(JSON.stringify([file, data.length])).update(data);
  }
  return { files, digest: digest.digest('hex') };
}

export function installPackage(pkg, dest, revision, update) {
  const exists = fs.lstatSync(dest, { throwIfNoEntry: false });
  if (exists) {
    check(
      exists.isDirectory() && update && name.test(workspace(dest).read('SKILL.md')),
      'Destination already exists. Use --update to upgrade an installed copy.',
    );
    check(
      !['.git', '.buat-video', 'studio', 'output'].some((p) => fs.existsSync(join(dest, p))),
      'Keep the skill separate from repositories and studio data.',
    );
  }
  const id = randomUUID();
  const temp = dest + '.install-' + id;
  const backup = join(dirname(dirname(dest)), 'buat-video-backups', id);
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
      fs.renameSync(dest, backup);
    }
    try {
      fs.renameSync(temp, dest);
    } catch (error) {
      if (exists) fs.renameSync(backup, dest);
      throw error;
    }
    return exists ? backup : null;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
