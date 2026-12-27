// Oropus runs in the user's browser. These helpers never transmit a script.
import { check, hash } from './workspace.mjs';

export const onlineCatalog = [
  ['Osman', 'ms-MY', 'Malay (Malaysia)', 'Male'],
  ['Yasmin', 'ms-MY', 'Malay (Malaysia)', 'Female'],
  ['Aria', 'en-US', 'English', 'Female'],
  ['Ava', 'en-US', 'English', 'Female'],
].map(([speaker, locale, language, gender]) => ({
  speaker,
  locale,
  language,
  gender,
  url: `https://www.oropus.com/?voice=${locale}-${speaker}Neural#text-to-speech`,
  voice: { name: speaker + ' (Oropus)', voice_id: 'oropus_' + locale + '_' + speaker },
}));

export function onlineVoices(language) {
  const label = language.trim().toLowerCase().replaceAll('_', '-').replace(/\s+/g, ' ');
  const name = label.replace(/ ?\((?:malaysia|bm|ms-my)\)$/, '');
  const malay =
    name === 'bahasa malaysia' ||
    /^(?:ms(?:-my)?|bm|malay|malaysian malay|(?:bahasa )?melayu)(?: malaysia)?$/.test(name);
  const english = /^(?:en(?:-us)?|english)(?:\s*\((?:us|united states)\))?$/.test(label);
  if (!malay && !english) return [];
  const locale = malay ? 'ms-MY' : 'en-US';
  return onlineCatalog.filter((v) => v.locale === locale);
}

export function defaultNarrator(settings) {
  if (settings.voiceSource === 'browser' || (settings.voiceSource === 'auto' && !settings.voice)) {
    const voices = onlineVoices(settings.language);
    return (voices.find((v) => v.speaker === settings.browserVoice) ?? voices[0])?.voice ?? null;
  }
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
    : (voices.find((v) => v.voice.voice_id === config.voice.voice_id) ??
      voices.find((v) => v.speaker === config.browserVoice) ??
      voices[0]);
  check(choice, 'Choose a matching narrator: ' + voices.map((v) => v.speaker).join(', '));
  check(
    script.length <= 5000 && !/^\s*---\s*$/m.test(script),
    'This script needs more than one browser take. Use a single matching recording.',
  );
  const token = key(choice);
  return {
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
