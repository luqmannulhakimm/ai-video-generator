import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { check, checksum, hash, now, voice } from './workspace.mjs';
import { render } from './runtime.mjs';
import { onlinePlan, readTranscript } from './online.mjs';

export function requireElevenLabs(selected) {
  check(!selected.voice_id.startsWith('oropus_'), 'Use online-plan and online-attach for browser narration.');
  check(!selected.voice_id.startsWith('local_'), 'Use attach for local recordings.');
}

const endpoint = 'https://api.elevenlabs.io/v1/';
async function api(resource, body) {
  const key = process.env.ELEVENLABS_API_KEY;
  check(key, 'Use MCP or set ELEVENLABS_API_KEY locally.');
  const response = await fetch(endpoint + resource, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  check(response.ok, 'ElevenLabs HTTP ' + response.status + '. Check connection, permissions and quota.');
  return response.json();
}

export async function verifyAPI(store, value) {
  const id = voice(value).voice_id;
  requireElevenLabs(value);
  const data = voice(await api('voices/' + encodeURIComponent(id)));
  check(id === data.voice_id, 'Voice ID mismatch.');
  store.recordVoice(data, 'api');
  return data;
}
export function recordingKey(config, script) {
  return hash(script, config.voice.voice_id, config.model, config.tone);
}

export function begin(ctx, estimate) {
  const { w, store, slug, config, id, script } = ctx;
  requireElevenLabs(config.voice);
  const access = store.get('SELECT * FROM voices WHERE id=?', config.voice.voice_id);
  check(
    access?.verified && Date.now() - Date.parse(access.verified) < 3600000,
    'Verify the ElevenLabs voice before using credits.',
  );
  check(
    estimate == null || (Number.isSafeInteger(estimate) && estimate > 0),
    'Provide a positive credit estimate.',
  );
  check(
    ctx.frames.every((count) => count > 0),
    'Scene too short. Check frame rate and timing.',
  );
  render(w, 'probe');
  return store.transaction(() => {
    const existing = store.get("SELECT state FROM recordings WHERE slug=? AND state='pending'", slug);
    check(!existing, 'Pending request. Check ElevenLabs history before retrying.');
    check(
      !store.get('SELECT id FROM recordings WHERE slug=? AND id=?', slug, id),
      'Reuse the recorded audio.',
    );
    const limit = [config.creditLimit, store.settings().creditLimit].filter((x) => x != null);
    if (limit.length) {
      const usage = store.get(
        'SELECT SUM(estimate) AS total, count(*)-count(estimate) AS unknown FROM recordings WHERE slug=?',
        slug,
      );
      check(
        estimate != null && !usage.unknown && (usage.total ?? 0) + estimate <= Math.min(...limit),
        'Missing estimate or project credit limit exceeded.',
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

export function attachOnline(ctx, token, file, srt, confirmed) {
  return ctx.store.transaction(() => {
    const { w, script } = ctx;
    check(token, 'Provide the token from online-plan.');
    const plan = onlinePlan(ctx, null, token);
    check(!plan.changeOfVoice || confirmed, 'Confirm the narrator change before importing with --confirmed.');
    check(
      file && srt && /\.srt$/i.test(srt),
      'Provide --file AUDIO and --srt CAPTIONS.srt from the same take.',
    );
    const alignment = readTranscript(w.read(srt), script);
    return saveRecording(ctx, file, plan.voice, alignment, true);
  });
}

export function attach(ctx, file, record, alignment = null) {
  const used = voice(record.voice);
  check(used.voice_id === ctx.config.voice.voice_id, 'Narrator ID differs from the selected voice.');
  check(!used.voice_id.startsWith('oropus_'), 'Use online-attach with the matching SRT.');
  return saveRecording(ctx, file, used, alignment, record.existing === true);
}

function saveRecording(ctx, file, used, alignment, allowImport) {
  const { w, store, slug, id, mediaDir } = ctx;
  const ext = extname(file).toLowerCase();
  check(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'].includes(ext), 'Unsupported audio format.');
  const target = mediaDir + '/original-' + id + ext,
    temp = mediaDir + '/incoming-' + randomUUID() + ext;
  const source = w.path(file);
  check(fs.statSync(source).isFile(), 'Missing audio file.');
  const row = store.get('SELECT * FROM recordings WHERE slug=? AND id=?', slug, id);
  if (row?.state === 'ready') {
    check(row.digest === checksum(source), 'Different audio already exists. Create a new version.');
    if (w.has(row.file) && checksum(w.path(row.file)) === row.digest) return { reused: true, file: row.file };
  }
  check(
    allowImport || row?.state === 'pending' || row?.state === 'ready',
    'Run voice-begin before generating new speech.',
  );
  try {
    const info = render(w, 'record', { source, destination: w.path(temp) });
    if (alignment?.type === 'srt') {
      check(alignment.cues.at(-1).end <= Math.ceil(info.seconds * 1000), 'SRT ends after the audio.');
      const speed = info.seconds / ctx.brief.seconds;
      check(
        speed >= 0.78 && speed <= 1.25,
        'Recording is ' +
          info.seconds.toFixed(2) +
          's. Adjust the browser speech rate for a ' +
          ctx.brief.seconds +
          's video.',
      );
    }
    const digest = checksum(w.path(temp));
    if (w.has(target))
      check(checksum(w.path(target)) === digest, 'Original recording differs. Check the file first.');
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
  requireElevenLabs(config.voice);
  const recorded = store.get('SELECT * FROM recordings WHERE slug=? AND id=?', slug, id);
  if (recorded?.state === 'ready') {
    check(
      w.has(recorded.file) && checksum(w.path(recorded.file)) === recorded.digest,
      'Restore the original audio first.',
    );
    return { reused: true, file: recorded.file };
  }
  const file = mediaDir + '/elevenlabs-' + id + '.mp3';
  if (recorded?.state === 'pending' && w.has(file)) {
    return attach(ctx, file, { voice: config.voice }, w.has(file + '.json') ? w.json(file + '.json') : null);
  }
  check(!recorded, 'Previous request pending. Check account history.');
  const selected = await verifyAPI(store, config.voice);
  begin(ctx, estimate);
  try {
    const response = await api(
      'text-to-speech/' + encodeURIComponent(selected.voice_id) + '/with-timestamps',
      { text: script, ...(config.model ? { model_id: config.model } : {}) },
    );
    check(response.audio_base64, 'ElevenLabs returned no audio.');
    if (response.alignment) w.write(file + '.json', response.alignment);
    w.write(file, Buffer.from(response.audio_base64, 'base64'));
    return attach(ctx, file, { voice: selected }, response.alignment);
  } catch (error) {
    throw Error(error.message + ' Request saved. Check recordings and charges before retrying.');
  }
}
