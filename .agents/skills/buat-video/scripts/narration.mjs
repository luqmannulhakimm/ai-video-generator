import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { check, checksum, hash, now, voice } from './workspace.mjs';
import { render } from './runtime.mjs';

const endpoint = 'https://api.elevenlabs.io/v1/';
async function api(resource, body) {
  const key = process.env.ELEVENLABS_API_KEY;
  check(key, 'Gunakan MCP atau tetapkan ELEVENLABS_API_KEY secara tempatan.');
  const response = await fetch(endpoint + resource, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  check(response.ok, 'ElevenLabs HTTP ' + response.status + '. Semak sambungan, izin dan kuota.');
  return response.json();
}

export async function verifyAPI(store, value) {
  const id = voice(value).voice_id;
  check(!id.startsWith('local_'), 'Rakaman tempatan tidak menggunakan ElevenLabs.');
  const data = voice(await api('voices/' + encodeURIComponent(id)));
  check(id === data.voice_id, 'ID suara berbeza.');
  store.recordVoice(data, 'api');
  return data;
}
export function recordingKey(config, script) {
  return hash(script, config.voice.voice_id, config.model, config.tone);
}

export function begin(ctx, estimate) {
  const { w, store, slug, config, id, script } = ctx;
  check(!config.voice.voice_id.startsWith('local_'), 'Pilih rakaman tempatan dengan attach.');
  const access = store.get('SELECT * FROM voices WHERE id=?', config.voice.voice_id);
  check(
    access?.verified && Date.now() - Date.parse(access.verified) < 3600000,
    'Sahkan suara melalui ElevenLabs sebelum menggunakan kredit.',
  );
  check(
    estimate == null || (Number.isSafeInteger(estimate) && estimate > 0),
    'Masukkan anggaran kredit positif.',
  );
  check(
    ctx.frames.every((count) => count > 0),
    'Babak terlalu singkat. Semak fps dan masa.',
  );
  render(w, 'probe');
  return store.transaction(() => {
    const existing = store.get("SELECT state FROM recordings WHERE slug=? AND state='pending'", slug);
    check(!existing, 'Ada permintaan belum pasti. Semak sejarah ElevenLabs sebelum cuba semula.');
    check(
      !store.get('SELECT id FROM recordings WHERE slug=? AND id=?', slug, id),
      'Audio sudah direkod. Guna rakaman sedia ada.',
    );
    const limit = [config.creditLimit, store.settings().creditLimit].filter((x) => x != null);
    if (limit.length) {
      const usage = store.get(
        'SELECT SUM(estimate) AS total, count(*)-count(estimate) AS unknown FROM recordings WHERE slug=?',
        slug,
      );
      check(
        estimate != null && !usage.unknown && (usage.total ?? 0) + estimate <= Math.min(...limit),
        'Anggaran kredit tiada atau melebihi had projek.',
      );
    }
    store.run(
      'INSERT INTO recordings VALUES(?,?,?,?,?,?,?,?)',
      slug,
      id,
      'pending',
      null,
      null,
      config.voice.name,
      estimate ?? null,
      now(),
    );
    return {
      id,
      voice: config.voice,
      characters: Array.from(script).length,
      estimate,
      model: config.model,
      state: 'pending',
    };
  });
}

export function attach(ctx, file, record, alignment = null) {
  const { w, store, slug, config, id, mediaDir } = ctx;
  const used = voice(record.voice);
  check(used.voice_id === config.voice.voice_id, 'ID narasi berbeza daripada pilihan projek.');
  const ext = extname(file).toLowerCase();
  check(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'].includes(ext), 'Format audio tidak disokong.');
  const target = mediaDir + '/original-' + id + ext,
    temp = mediaDir + '/incoming-' + randomUUID() + ext;
  const source = w.path(file);
  check(fs.statSync(source).isFile(), 'Fail audio tiada.');
  const row = store.get('SELECT * FROM recordings WHERE slug=? AND id=?', slug, id);
  if (row?.state === 'ready') {
    check(row.digest === checksum(source), 'Audio wujud dengan kandungan berbeza. Gunakan versi baharu.');
    if (w.has(row.file) && checksum(w.path(row.file)) === row.digest)
      return { reused: true, file: row.file };
  }
  check(
    record.existing === true || row?.state === 'pending' || row?.state === 'ready',
    'Gunakan voice-begin sebelum penjanaan baharu.',
  );
  try {
    const info = render(w, 'record', { source, destination: w.path(temp) });
    const digest = checksum(w.path(temp));
    if (w.has(target))
      check(checksum(w.path(target)) === digest, 'Rakaman asal berbeza. Semak fail dahulu.');
    else fs.renameSync(w.path(temp), w.path(target));
    if (alignment) w.write(target + '.json', alignment);
    store.run(
      'INSERT OR REPLACE INTO recordings VALUES(?,?,?,?,?,?,?,?)',
      slug,
      id,
      'ready',
      target,
      digest,
      used.name,
      row ? row.estimate : 0,
      now(),
    );
    return { id, file: target, ...info };
  } finally {
    fs.rmSync(w.path(temp), { force: true });
  }
}

export async function generate(ctx, estimate) {
  const { w, store, config, script, id, mediaDir, slug } = ctx;
  const recorded = store.get('SELECT * FROM recordings WHERE slug=? AND id=?', slug, id);
  if (recorded?.state === 'ready') {
    check(
      w.has(recorded.file) && checksum(w.path(recorded.file)) === recorded.digest,
      'Pulihkan audio asal dahulu.',
    );
    return { reused: true, file: recorded.file };
  }
  const file = mediaDir + '/elevenlabs-' + id + '.mp3';
  if (recorded?.state === 'pending' && w.has(file)) {
    return attach(
      ctx,
      file,
      { voice: config.voice },
      w.has(file + '.json') ? w.json(file + '.json') : null,
    );
  }
  check(!recorded, 'Permintaan lama belum disahkan. Semak sejarah akaun.');
  const selected = await verifyAPI(store, config.voice);
  begin(ctx, estimate);
  try {
    const response = await api(
      'text-to-speech/' + encodeURIComponent(selected.voice_id) + '/with-timestamps',
      { text: script, ...(config.model ? { model_id: config.model } : {}) },
    );
    check(response.audio_base64, 'Tiada audio daripada ElevenLabs.');
    if (response.alignment) w.write(file + '.json', response.alignment);
    w.write(file, Buffer.from(response.audio_base64, 'base64'));
    return attach(ctx, file, { voice: selected }, response.alignment);
  } catch (error) {
    throw Error(error.message + ' Permintaan disimpan. Semak rakaman dan caj sebelum mencuba lagi.');
  }
}
