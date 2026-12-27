import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readPackage } from '../.agents/skills/create-video/scripts/package.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const folder = '.agents/skills/create-video';
const url = 'https://github.com/luqmannulhakimm/ai-video-generator.git';
const added = 'references/new-file.md';
const read = (file) => fs.readFileSync(file, 'utf8');

function fixture(t) {
  const temp = fs.mkdtempSync(join(tmpdir(), 'create-video update '));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const remote = join(temp, 'upstream'),
    checkout = join(temp, 'local clone');
  const studio = join(temp, 'other project');
  const upstream = join(remote, folder);
  const skill = join(checkout, folder);
  // Redirect only this child process to a local replica. No network or real Git settings.
  const env = {
    ...process.env,
    CODEX_HOME: join(temp, 'codex'),
    GIT_CONFIG_GLOBAL: join(temp, 'empty'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'url.' + pathToFileURL(remote).href + '.insteadOf',
    GIT_CONFIG_VALUE_0: url,
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: 'test@example.invalid',
  };
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  function commit(cwd) {
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-qm', 'Fixture');
    return git(cwd, 'rev-parse', 'HEAD');
  }
  git(temp, 'init', '-q', '-b', 'main', remote);
  git(temp, 'init', '-q', '-b', 'main', studio);
  for (const [file, data] of readPackage(join(repo, folder)).files) {
    fs.mkdirSync(dirname(join(upstream, file)), { recursive: true });
    fs.writeFileSync(join(upstream, file), data);
  }
  for (const name of ['install.mjs', '.gitignore']) fs.copyFileSync(join(repo, name), join(remote, name));
  const initial = commit(remote);
  git(temp, 'clone', '-q', url, checkout);
  function publish() {
    const manifest = join(upstream, 'manifest.json');
    fs.writeFileSync(manifest, JSON.stringify([...JSON.parse(read(manifest)), added]));
    fs.writeFileSync(join(upstream, added), 'New file');
    return commit(remote);
  }
  function install(dest) {
    const args = dest ? ['--dest', dest] : [];
    execFileSync(process.execPath, [join(checkout, 'install.mjs'), ...args], { cwd: studio, env });
    return dest ?? join(env.CODEX_HOME, 'skills', 'create-video');
  }
  function invoke(dir, args, expected) {
    const result = spawnSync(process.execPath, [join(dir, 'scripts/studio.mjs'), ...args], {
      cwd: studio,
      env,
      encoding: 'utf8',
    });
    if (expected) {
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, expected);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  return { temp, remote, checkout, skill, studio, git, commit, initial, publish, install, invoke };
}

test('the checkout and installed package use a single create-video entry point across updates', (t) => {
  const { install, publish, invoke, skill } = fixture(t);
  const dest = install();
  const checkCommand = () => {
    assert.match(read(join(dest, 'SKILL.md')), /^---\r?\nname: create-video\r?\n/);
    assert.match(read(join(dest, 'SKILL.md')), /\]\(references\/production.md\)/);
    assert.match(read(join(dest, 'agents/openai.yaml')), /default_prompt: "\$create-video start"/);
    assert.match(read(join(dest, 'SKILL.md')), /\$create-video start.*`studio home --gui`/);
    assert.equal(fs.existsSync(join(dest, 'references/SKILL.md')), false);
    assert.match(read(join(dest, 'dashboard/app.js')), /\$create-video update/);
    assert.equal(invoke(dest, ['update']).status, 'current');
  };
  checkCommand();
  assert.match(read(join(skill, 'SKILL.md')), /name: create-video/);
  assert.equal(fs.existsSync(join(skill, 'references/SKILL.md')), false);
  assert.equal(readPackage(dest).digest, readPackage(skill).digest);
  publish();
  assert.equal(invoke(dest, ['update']).status, 'updated');
  checkCommand();
});

test('installer moves an older package to create-video and preserves the original in a backup', (t) => {
  const { temp, skill, checkout, invoke, publish } = fixture(t);
  const home = join(temp, 'codex');
  const old = join(home, 'skills', 'previous-video');
  const dest = join(home, 'skills', 'create-video');
  const other = join(home, 'skills', 'other-video');
  fs.cpSync(skill, old, { recursive: true });
  fs.renameSync(join(old, 'SKILL.md'), join(old, 'references/SKILL.md'));
  const description = '---\nname: previous-video\ndescription: Earlier command\n---\n';
  fs.writeFileSync(join(old, 'SKILL.md'), description);
  fs.writeFileSync(join(old, 'scripts/update.mjs'), 'const remote = ' + JSON.stringify(url) + ';\n');
  fs.cpSync(old, other, { recursive: true });
  fs.writeFileSync(join(other, 'SKILL.md'), description.replace('previous-video', 'other-video'));
  fs.writeFileSync(join(other, 'scripts/update.mjs'), '// Different project');
  const upgrade = spawnSync(process.execPath, [join(checkout, 'install.mjs'), '--update'], {
    env: { ...process.env, CODEX_HOME: home },
    encoding: 'utf8',
  });
  assert.equal(upgrade.status, 0, upgrade.stderr);
  assert.equal(fs.existsSync(old), false);
  assert.ok(fs.existsSync(join(other, 'SKILL.md')));
  const backups = join(home, 'create-video-backups');
  const [id] = fs.readdirSync(backups);
  assert.equal(read(join(backups, id, 'SKILL.md')), description);
  assert.equal(readPackage(dest).digest, readPackage(skill).digest);
  publish();
  assert.equal(invoke(dest, ['update']).status, 'updated');
  assert.match(read(join(dest, 'SKILL.md')), /name: create-video/);
  assert.equal(fs.existsSync(join(dest, 'references/SKILL.md')), false);
  assert.equal(invoke(dest, ['update']).status, 'current');
});

test('bundled updater checks without setup, fast-forwards only its own clone and is idempotent', (t) => {
  const { checkout, skill, studio, git, initial, publish, invoke } = fixture(t);
  assert.equal(invoke(skill, ['update']).status, 'current');
  const latest = publish();
  const preview = invoke(skill, ['update', '--check']);
  assert.equal(preview.previous, initial);
  assert.equal(preview.latest, latest);
  assert.equal(preview.status, 'available');
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), initial);
  assert.equal(git(checkout, 'rev-parse', 'origin/main'), initial);
  assert.equal(fs.existsSync(join(skill, added)), false);
  const result = invoke(skill, ['update']);
  assert.equal(result.status, 'updated');
  assert.equal(result.target, 'checkout');
  assert.equal(read(join(skill, added)), 'New file');
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), latest);
  assert.equal(git(checkout, 'status', '--porcelain'), '');
  assert.equal(invoke(skill, ['update']).status, 'current');
  assert.deepEqual(fs.readdirSync(studio), ['.git']);
});

test('installed update works without a source clone and preserves the studio, previous skill and other copies', (t) => {
  const { temp, checkout, studio, initial, publish, install, invoke } = fixture(t);
  const separate = install();
  const custom = install(join(temp, 'custom folder', 'skills', 'custom-video'));
  fs.rmSync(checkout, { recursive: true });
  invoke(custom, ['setup', '--root', studio]);
  invoke(custom, ['settings', 'gui', 'on']);
  invoke(custom, ['styles', 'create', '--name', 'Demo']);
  invoke(custom, ['styles', 'review', 'demo', '--rules', '{"pace":2}']);
  const draft = invoke(custom, ['styles', 'preview', 'demo', '--topic', 'Sample', '--storyboard']);
  invoke(custom, ['styles', 'approve', 'demo', '--revision', String(draft.revision), '--confirmed']);
  invoke(custom, ['styles', 'default', 'demo@1']);
  const db = join(studio, '.create-video/studio.sqlite');
  const old = fs.readFileSync(db);
  fs.writeFileSync(join(studio, 'output', 'example.txt'), 'My file');
  const latest = publish();
  const preview = invoke(custom, ['update', '--check']);
  assert.equal(preview.status, 'available');
  assert.equal(preview.previous, initial);
  assert.equal(fs.existsSync(join(custom, added)), false);
  const result = invoke(custom, ['update']);
  assert.equal(result.status, 'updated');
  assert.equal(result.target, 'installed');
  assert.equal(result.latest, latest);
  assert.equal(read(join(custom, added)), 'New file');
  assert.equal(fs.existsSync(join(separate, added)), false);
  assert.equal(fs.existsSync(join(result.backup, added)), false);
  assert.equal(JSON.parse(read(join(result.backup, '.installation.json'))).revision, initial);
  assert.deepEqual(fs.readFileSync(db), old);
  assert.equal(read(join(studio, 'output', 'example.txt')), 'My file');
  assert.equal(invoke(custom, ['settings', 'gui']).gui, true);
  assert.equal(invoke(custom, ['settings']).styleRef, 'demo@1');
  assert.equal(invoke(custom, ['styles', 'show', 'demo']).versions[0].rules.pace, 2);
  for (const file of [
    'dashboard/training.js',
    'dashboard/training.css',
    'scripts/training.py',
    'references/training.md',
  ])
    assert.ok(fs.existsSync(join(custom, file)));
  assert.equal(invoke(custom, ['update']).status, 'current');
  assert.equal(fs.readdirSync(dirname(result.backup)).length, 1);
  assert.equal(invoke(separate, ['update']).status, 'updated');
});

test('checkout update refuses local changes, other branches, unrelated origins and divergent history', (t) => {
  const { checkout, skill, git, commit, initial, publish, invoke } = fixture(t);
  publish();
  const file = join(skill, 'SKILL.md');
  const original = read(file);
  fs.appendFileSync(file, 'my edit');
  invoke(skill, ['update'], /Local changes/);
  assert.equal(read(file), original + 'my edit');
  fs.writeFileSync(file, original);
  git(checkout, 'switch', '-q', '-c', 'personal');
  invoke(skill, ['update'], /main/);
  git(checkout, 'switch', '-q', 'main');
  git(checkout, 'remote', 'set-url', 'origin', 'https://example.invalid/different.git');
  invoke(skill, ['update'], /different origin/);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), initial);
  git(checkout, 'remote', 'set-url', 'origin', url);
  fs.appendFileSync(file, 'committed locally');
  const mine = commit(checkout);
  invoke(skill, ['update'], /different history/);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), mine);
});

test('checking keeps the active dashboard open and applying a new version stops it', async (t) => {
  const { install, studio, invoke, publish } = fixture(t);
  const dest = install();
  invoke(dest, ['setup', '--root', studio]);
  invoke(dest, ['settings', 'gui', 'on']);
  const server = spawn(process.execPath, [
    join(dest, 'scripts/dashboard.mjs'),
    '--root',
    studio,
    '--port',
    '0',
  ]);
  const stopped = once(server, 'exit', { signal: AbortSignal.timeout(10000) });
  try {
    const url = String((await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) }))[0]).trim();
    publish();
    assert.equal(invoke(dest, ['update', '--check']).status, 'available');
    assert.equal((await fetch(url + 'identity')).ok, true);
    assert.equal(invoke(dest, ['update']).status, 'updated');
    assert.equal((await stopped)[0], 0);
    assert.equal(invoke(dest, ['settings', 'gui']).gui, true);
  } finally {
    if (server.exitCode == null) server.kill();
    await stopped;
  }
});

test('bundled updater leaves the checkout untouched if GitHub is missing a required file', (t) => {
  const { remote, checkout, skill, git, commit, initial, publish, invoke } = fixture(t);
  publish();
  fs.unlinkSync(join(remote, folder, added));
  commit(remote);
  invoke(skill, ['update'], /Incomplete skill/);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), initial);
  assert.equal(git(checkout, 'status', '--porcelain'), '');
});

test('invalid downloads, failed checks and local edits leave installed files intact', (t) => {
  const { remote, commit, publish, install, invoke } = fixture(t);
  const dest = install();
  const receipt = read(join(dest, '.installation.json'));
  publish();
  fs.appendFileSync(join(dest, 'SKILL.md'), 'edited locally');
  invoke(dest, ['update'], /Local changes/);
  fs.writeFileSync(join(remote, folder, 'manifest.json'), JSON.stringify(['../elsewhere']));
  commit(remote);
  invoke(dest, ['update'], /Incomplete/);
  fs.renameSync(remote, remote + ' offline');
  invoke(dest, ['update'], /Could not check GitHub/);
  assert.equal(read(join(dest, '.installation.json')), receipt);
  assert.match(read(join(dest, 'SKILL.md')), /edited locally$/);
  assert.equal(fs.existsSync(join(dest, added)), false);
});
