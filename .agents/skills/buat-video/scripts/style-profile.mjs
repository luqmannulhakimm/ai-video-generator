import { check, field } from './workspace.mjs';

export const styleSchema = `
  CREATE TABLE retired_styles (id TEXT PRIMARY KEY);
  CREATE TABLE video_styles (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, platform TEXT,
    current INTEGER, archived INTEGER DEFAULT 0, updated TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE style_drafts (id TEXT PRIMARY KEY REFERENCES video_styles ON DELETE CASCADE, value TEXT NOT NULL);
  CREATE TABLE style_clips (
    id TEXT REFERENCES video_styles ON DELETE CASCADE, clip TEXT, value TEXT NOT NULL, PRIMARY KEY(id,clip)
  );
  CREATE TABLE style_versions (
    id TEXT REFERENCES video_styles ON DELETE CASCADE, version INTEGER, value TEXT NOT NULL,
    PRIMARY KEY(id,version)
  );
  CREATE TABLE style_jobs (
    id TEXT PRIMARY KEY REFERENCES video_styles ON DELETE CASCADE, token TEXT NOT NULL, pid INTEGER,
    stage TEXT, progress TEXT, started TEXT, cancelled INTEGER DEFAULT 0
  );
  PRAGMA user_version=3;
`;

export const fields = {
  pace: { group: 'pacing', label: 'Seconds per shot', min: 0.5, max: 12 },
  motion: {
    group: 'camera',
    label: 'Camera movement',
    options: ['steady', 'push-in', 'pull-out', 'pan-left', 'pan-right'],
  },
  color: { group: 'colour', label: 'Accent colour', hex: true },
  captions: { group: 'captions', label: 'Caption position', options: ['bottom', 'middle', 'top'] },
  words: { group: 'captions', label: 'Words per cue', min: 1, max: 8, integer: true },
  size: { group: 'captions', label: 'Caption size', options: ['small', 'medium', 'large'] },
  hook: { group: 'story', label: 'Opening and structure' },
  framing: { group: 'camera', label: 'Framing and lighting' },
  transition: { group: 'pacing', label: 'Cuts and transitions' },
};
export const groups = [...new Set(Object.values(fields).map((f) => f.group))];

export function cleanRules(input) {
  check(input && typeof input === 'object' && !Array.isArray(input), 'Provide style rules.');
  const rules = {};
  for (const [key, value] of Object.entries(input)) {
    check(Object.hasOwn(fields, key), 'Unknown style rule: ' + key);
    if (value === '' || value === null) continue;
    const spec = fields[key];
    if (spec.min) {
      check(
        Number.isFinite(value) &&
          value >= spec.min &&
          value <= spec.max &&
          (!spec.integer || Number.isInteger(value)),
        'Check ' + spec.label + ' (' + spec.min + '–' + spec.max + ').',
      );
      rules[key] = Math.round(value * 100) / 100;
    } else {
      const text = field(value, spec.label);
      check(
        text.length <= 280 &&
          (!spec.options || spec.options.includes(text)) &&
          (!spec.hex || /^#[a-f\d]{6}$/i.test(text)),
        'Check ' + spec.label + (spec.hex ? ' (#RRGGBB)' : ''),
      );
      rules[key] = text;
    }
  }
  return rules;
}

export function resolveStyle(get, ref, overrides = {}) {
  check(typeof ref === 'string' && /^[a-z0-9-]+@[1-9]\d*$/.test(ref), 'Choose an approved style version.');
  const [id, version] = ref.split('@');
  const row = get(
    'SELECT s.name, v.value FROM video_styles s JOIN style_versions v ON s.id=v.id WHERE s.id=? AND v.version=? AND s.archived=0',
    id,
    Number(version),
  );
  check(row, 'Style version unavailable in this studio. Choose from My styles.');
  const { rules } = JSON.parse(row.value);
  const patch = cleanRules(overrides);
  return { ref, name: row.name, rules: { ...rules, ...patch }, overrides: patch };
}

export function describeRules(rules) {
  return Object.entries(rules)
    .map(([key, v]) => fields[key].label + ' · ' + v)
    .join(' / ');
}

export function shotPlan(seconds, rules) {
  const count = Math.max(1, Math.round(seconds / (rules.pace || 2)));
  check(count <= 10000, 'Use a shorter video or a longer shot interval.');
  return Array.from({ length: count }, (_, i) => {
    const start = Math.round((i * seconds * 1000) / count);
    return { start, ms: Math.round(((i + 1) * seconds * 1000) / count) - start };
  });
}

// Keep the on-disk snapshot independent of library files and user media.
export function directions(config, seconds, scenes = []) {
  const p = config.styleProfile;
  if (!p) return undefined;
  const rules = p.rules;
  const notes = [];
  if (config.palette && rules.color) notes.push('Project palette takes priority over the accent.');
  if (config.subtitle !== 'burn' && (rules.size || rules.captions))
    notes.push('Caption styling requires burned-in subtitles.');
  if (rules.framing || rules.hook || rules.transition)
    notes.push('Story, framing and transition directions require scene authoring.');
  let clock = 0;
  const deviations = [];
  for (const { ms } of scenes) {
    if (rules.pace && Math.abs(ms / 1000 - rules.pace) > rules.pace * 0.25)
      deviations.push({ at: clock / 1000, seconds: ms / 1000, target: rules.pace });
    clock += ms;
  }
  return {
    ...p,
    summary: describeRules(rules),
    notes,
    deviations,
    ...(rules.pace ? { timing: shotPlan(seconds, rules) } : {}),
  };
}
