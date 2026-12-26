import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { check } from './workspace.mjs';

const script = (file) => fileURLToPath(new URL(file, import.meta.url));
const windows = process.platform === 'win32';
const pythonPath = (w) => join(w.path(w.home + '/runtime'), windows ? 'Scripts/python.exe' : 'bin/python');

function execute(program, args, input) {
  const result = spawnSync(program, args, {
    input,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' },
  });
  check(
    !result.error && result.status === 0,
    result.error?.message || result.stderr?.trim().slice(-1500) || 'Check Python and FFmpeg installation.',
  );
  return result.stdout;
}
export function installRuntime(w) {
  const path = pythonPath(w);
  if (!existsSync(path))
    execute(windows ? 'py' : 'python3', [
      ...(windows ? ['-3'] : []),
      '-m',
      'venv',
      w.path(w.home + '/runtime'),
    ]);
  execute(path, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', script('requirements.txt')]);
  return probe(w);
}
export function runtimePython(w) {
  return (
    process.env.CREATE_VIDEO_PYTHON ||
    (existsSync(pythonPath(w)) ? pythonPath(w) : windows ? 'python' : 'python3')
  );
}
export function render(w, op, params = {}) {
  const python = runtimePython(w);
  return JSON.parse(execute(python, [script('render.py')], JSON.stringify({ ...params, op })));
}
export function probe(w) {
  try {
    return render(w, 'probe');
  } catch (error) {
    return { ok: false, reason: error.message, next: 'studio runtime' };
  }
}
