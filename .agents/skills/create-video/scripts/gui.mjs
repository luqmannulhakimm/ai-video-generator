import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check, hash } from './workspace.mjs';

export const defaultPort = 4317;
const dashboard = fileURLToPath(new URL('dashboard.mjs', import.meta.url));
const legacyEntry = fileURLToPath(new URL('studio.mjs', import.meta.url));
// A dashboard started with an explicit path and an updater using cwd can see
// different spellings of the same folder (e.g. /var and /private/var on macOS).
export const identityFor = (w) =>
  hash(w.home.slice(1), fs.existsSync(w.root) ? fs.realpathSync.native(w.root) : w.root);

export function hasDesktop(env = process.env, platform = process.platform) {
  if (env.SSH_CONNECTION || env.SSH_TTY || env.SSH_CLIENT || env.CI) return false;
  if (platform === 'darwin') return true;
  if (platform === 'win32') return env.SESSIONNAME?.toLowerCase() !== 'services';
  return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
}

// A studio can fall back to an OS-assigned port. Track it only after setup.
// Never trust a saved port on its own: another process may now own it.
const marker = (w, port) => w.home + '/dashboard-' + port + '.json';
export function trackDashboard(w, server) {
  if (!w.has(w.dbFile)) return;
  const file = marker(w, server.address().port);
  w.write(file, { pid: process.pid });
  server.once('close', () => {
    if (w.has(file) && w.json(file).pid === process.pid) fs.unlinkSync(w.path(file));
  });
}

async function matches(url, w) {
  try {
    const res = await fetch(url + '/identity', { signal: AbortSignal.timeout(750), redirect: 'error' });
    if (!res.ok) return false;
    const { identity } = await res.json();
    // Older dashboards included their skill installation path in the ID.
    return (
      identity === identityFor(w) ||
      identity === hash(w.home.slice(1), w.root) ||
      identity === hash(w.root, legacyEntry)
    );
  } catch {
    return false;
  }
}

export async function runningDashboards(w, port) {
  const ports = new Set([port ?? defaultPort]);
  if (port == null && w.has(w.dbFile)) {
    for (const file of fs.readdirSync(w.path(w.home))) {
      const m = /^dashboard-([1-9]\d{0,4})\.json$/.exec(file);
      if (m && Number(m[1]) <= 65535) ports.add(Number(m[1]));
    }
  }
  const urls = [...ports].filter(Boolean).map((p) => 'http://127.0.0.1:' + p);
  const found = await Promise.all(urls.map((url) => matches(url, w)));
  return urls.filter((_, i) => found[i]);
}

export async function stopDashboards(w) {
  const urls = await runningDashboards(w);
  for (const url of urls) {
    const res = await fetch(url + '/api/action', {
      method: 'POST',
      headers: { Origin: url, 'X-Studio': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stop' }),
      signal: AbortSignal.timeout(2000),
      redirect: 'error',
    });
    check(res.ok, 'GUI disabled. Could not stop ' + url);
  }
}

export function openDashboard(w, page, explicit) {
  const launch = explicit ? (hasDesktop() ? ['--open'] : []) : ['--auto'];
  const url = execFileSync(
    process.execPath,
    [dashboard, '--root', w.root, '--background', '--page', page, ...launch],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 8000, windowsHide: true },
  ).trim();
  check(/^http:\/\/127\.0\.0\.1:\d+\/(?:#[a-z]+)?$/.test(url), 'Dashboard did not return a local URL.');
  return url;
}
