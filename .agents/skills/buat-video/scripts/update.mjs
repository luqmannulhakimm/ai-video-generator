import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, workspace } from './workspace.mjs';
import { installPackage, packageFiles, readPackage, receipt } from './package.mjs';

const remote = 'https://github.com/luqmannulhakimm/ai-video-generator.git';
const branch = 'refs/heads/main';
const path = '.agents/skills/buat-video';
// Resolve the running copy, even when the studio belongs to a different Git repository.
const skill = resolve(fileURLToPath(new URL('../', import.meta.url)));
const repo = resolve(skill, '../../..');
const bundled = join(repo, path) === skill && fs.existsSync(join(repo, '.git'));

function git(cwd, args, message = 'Could not read the skill repository.') {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) delete env[key];
  const result = spawnSync('git', args, {
    cwd,
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  check(result.error?.code !== 'ENOENT', 'Install Git to check for skill updates.');
  // Git stderr can include credentials from a configured remote.
  check(result.status === 0, message);
  return result.stdout.trim();
}

const head = (cwd) => git(cwd, ['rev-parse', 'HEAD']);
const changes = (cwd, ...paths) => git(cwd, ['status', '--porcelain', '--', ...paths]);

export function sourceRevision() {
  // The installer also supports a source archive or a local development copy.
  if (bundled) {
    try {
      if (!changes(repo, path)) return head(repo);
    } catch {
      return null;
    }
  }
  return null;
}

function checkClone() {
  const origin = git(repo, ['config', '--get', 'remote.origin.url'], 'Missing GitHub origin.');
  check(
    /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)luqmannulhakimm\/ai-video-generator(?:\.git)?\/?$/i.test(
      origin,
    ),
    'This project has a different origin. No repository was changed.',
  );
  check(
    git(repo, ['branch', '--show-current']) === 'main',
    'Switch the skill checkout to main before updating.',
  );
  check(!changes(repo), 'Local changes in the skill checkout. Save them before updating.');
}

function requireAncestor(cwd, previous, latest) {
  git(
    cwd,
    ['merge-base', '--is-ancestor', previous, latest],
    'The current version has local commits or different history. Automatic updates only fast-forward.',
  );
}

async function updateClone(previous, latest, beforeApply) {
  checkClone();
  git(
    repo,
    ['fetch', '--no-tags', '--no-recurse-submodules', remote, branch + ':refs/remotes/origin/main'],
    'Could not fetch the latest main branch. Check your GitHub connection.',
  );
  check(git(repo, ['rev-parse', 'refs/remotes/origin/main']) === latest, 'GitHub changed. Try update again.');
  requireAncestor(repo, previous, latest);
  const tree = latest + ':' + path;
  const manifest = JSON.parse(
    git(repo, ['show', tree + '/manifest.json'], 'Missing skill manifest on GitHub.'),
  );
  const files = packageFiles(manifest, git(repo, ['show', tree + '/SKILL.md']));
  const regular = new Set(
    git(repo, ['ls-tree', '-r', tree])
      .split('\n')
      .filter((entry) => entry.startsWith('100'))
      .map((entry) => entry.split('\t')[1]),
  );
  for (const file of files) check(regular.has(file), 'Incomplete skill on GitHub. Check ' + file);
  check(
    !git(repo, ['diff', '--name-only', previous, latest, '--', '.buat-video', 'studio', 'output']),
    'Update would touch studio data.',
  );
  await beforeApply();
  checkClone();
  check(head(repo) === previous, 'The checkout changed. Try update again.');
  git(
    repo,
    ['merge', '--ff-only', '--no-overwrite-ignore', latest],
    'Could not fast-forward the skill checkout. Check for conflicting files.',
  );
  check(head(repo) === latest, 'Could not verify the updated checkout.');
}

async function updateInstalled(previous, latest, checkOnly, beforeApply) {
  const temp = fs.mkdtempSync(join(tmpdir(), 'buat-video-update-'));
  try {
    // No original clone is needed. Never execute the downloaded installer.
    git(
      temp,
      ['clone', '--quiet', '--single-branch', '--no-tags', '--branch', 'main', remote, '.'],
      'Could not download the update. Check your GitHub connection.',
    );
    check(head(temp) === latest, 'GitHub changed. Try update again.');
    const current = readPackage(skill);
    const next = readPackage(join(temp, path), { standalone: current.standalone });
    if (next.digest === current.digest) return { status: 'current' };
    if (checkOnly) return { status: 'available' };
    if (previous?.revision) requireAncestor(temp, previous.revision, latest);
    check(
      !previous || current.digest === previous.digest,
      'The installed skill was edited. Local changes were preserved.',
    );
    await beforeApply();
    check(readPackage(skill).digest === current.digest, 'The installed copy changed. Try update again.');
    const backup = installPackage(next, skill, latest, true);
    return { status: 'updated', backup };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

export async function updateSkill(checkOnly, beforeApply) {
  const active = workspace(skill);
  const previous = bundled ? { revision: head(repo) } : active.has(receipt) ? active.json(receipt) : null;
  check(previous?.revision == null || /^[a-f0-9]{40}$/.test(previous.revision), 'Invalid installed version.');
  const latest = git(
    tmpdir(),
    ['ls-remote', '--exit-code', remote, branch],
    'Could not check GitHub main. Check your connection and try again.',
  ).split(/\s/)[0];
  check(/^[a-f0-9]{40}$/.test(latest), 'Unexpected version from GitHub.');
  const result = {
    target: bundled ? 'checkout' : 'installed',
    path: skill,
    previous: previous?.revision ?? null,
    latest,
  };
  if (latest === previous?.revision) return { ...result, status: 'current' };
  if (!bundled) return { ...result, ...(await updateInstalled(previous, latest, checkOnly, beforeApply)) };
  if (!checkOnly) await updateClone(previous.revision, latest, beforeApply);
  return { ...result, status: checkOnly ? 'available' : 'updated' };
}
