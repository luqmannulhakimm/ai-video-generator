// Oropus runs in the user's browser. These helpers never transmit a script.
import { check, hash } from './workspace.mjs';

export function onlineVoices(language) {
  const label = language.trim().toLowerCase().replaceAll('_', '-');
  const malay =
    /^(?:ms(?:-my)?|bm|malay|malaysian malay|bahasa (?:melayu|malaysia))(?: malaysia|\s*\(malaysia\))?$/.test(
      label,
    );
  const english = /^(?:en(?:-us)?|english)(?:\s*\((?:us|united states)\))?$/.test(label);
  if (!malay && !english) return [];
  const locale = malay ? 'ms-MY' : 'en-US';
  return (malay ? ['Osman', 'Yasmin'] : ['Aria', 'Ava']).map((speaker) => ({
    speaker,
    locale,
    voice: { name: speaker + ' (Oropus)', voice_id: 'oropus_' + locale + '_' + speaker },
  }));
}

export function defaultNarrator(settings) {
  if (settings.voiceSource === 'browser' || (settings.voiceSource === 'auto' && !settings.voice))
    return onlineVoices(settings.language)[0]?.voice ?? null;
  return settings.voice;
}

export function onlinePlan(ctx, speaker, requestedToken) {
  const { store, slug, script, config, mediaDir, revision, id } = ctx;
  check(
    !store.get("SELECT id FROM recordings WHERE slug=? AND state='pending'", slug),
    'Resolve the pending recording and any charges before using another voice.',
  );
  check(
    !store.get('SELECT id FROM recordings WHERE slug=? AND id=?', slug, id),
    'A recording already exists. Reuse or repair it.',
  );
  const voices = onlineVoices(config.language);
  check(
    voices.length,
    'Online narration supports Malaysian Malay and US English. Keep the approved language.',
  );
  const key = (v) => hash(slug, id, revision, v.voice.voice_id);
  if (requestedToken != null) {
    speaker = voices.find((v) => key(v) === requestedToken)?.speaker;
    check(speaker, 'The online narration request changed. Run online-plan again.');
  }
  const choice = speaker
    ? voices.find((v) => v.speaker.toLowerCase() === speaker.toLowerCase())
    : (voices.find((v) => v.voice.voice_id === config.voice.voice_id) ?? voices[0]);
  check(choice, 'Choose a matching narrator: ' + voices.map((v) => v.speaker).join(', '));
  check(
    script.length <= 5000 && !/^\s*---\s*$/m.test(script),
    'This script needs more than one browser take. Use a single matching recording.',
  );
  const token = key(choice);
  return {
    url: 'https://www.oropus.com/#text-to-speech',
    ...choice,
    token,
    changeOfVoice: choice.voice.voice_id !== config.voice.voice_id,
    script,
    seconds: ctx.brief.seconds,
    audio: mediaDir + '/oropus-' + token + '.mp3',
    subtitles: mediaDir + '/oropus-' + token + '.srt',
  };
}

const normalize = (s) => s.normalize('NFC').trim().replace(/\s+/gu, ' ');
function milliseconds(value) {
  const [h, m, s, ms] = value.split(/[:,]/).map(Number);
  return ((h * 60 + m) * 60 + s) * 1000 + ms;
}

export function readTranscript(text, script) {
  check(text && text.length <= 1024 * 1024, 'Missing or oversized SRT.');
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n[ \t]*\n+/);
  let previous = 0;
  const cues = blocks.map((block) => {
    const [number, timing, ...lines] = block.split('\n');
    const pair = /^(\d{2}:[0-5]\d:[0-5]\d,\d{3})\s*-->\s*(\d{2}:[0-5]\d:[0-5]\d,\d{3})\s*$/.exec(timing);
    check(/^\d+$/.test(number) && pair, 'Invalid SRT. Download the matching SRT file.');
    const start = milliseconds(pair[1]),
      end = milliseconds(pair[2]),
      text = normalize(lines.join(' '));
    check(text && start >= previous && start < end, 'Empty, overlapping or invalid SRT cue.');
    previous = end;
    return { start, end, text };
  });
  check(
    cues.map((c) => c.text).join(' ') === normalize(script),
    'The transcript differs from the approved script. Check the recording and SRT.',
  );
  return { type: 'srt', cues };
}
