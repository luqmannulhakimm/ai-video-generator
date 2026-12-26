// A request always targets one registered MP4, even after another export becomes the default.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { check, checksum, field, hash, isSlug, source } from './workspace.mjs';
import { status } from './production.mjs';

export const exportKey = (slug, row) => hash(slug, row.revision, row.file, row.digest);
const attachmentTypes = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.mp4',
  '.mov',
  '.webm',
  '.mp3',
  '.m4a',
  '.wav',
  '.srt',
  '.txt',
  '.pdf',
]);
const assets = (w, key) => w.home + '/edits/' + key;
const requestFile = (w, id) => w.home + '/requests/edit-' + id + '.json';

export function sequence(w, slug, current) {
  // Older revisions don't necessarily have the same board. Only the matching cut gets scene numbers.
  if (!['exported', 'repair-export'].includes(current.stage)) return null;
  let elapsed = 0;
  const ends = w.json(source + '/' + slug + '/scenes.json').map((scene) => (elapsed += scene.ms));
  return { revision: current.revision, ends };
}

function movie(w, db, slug, key) {
  check(isSlug(slug) && typeof slug === 'string', 'Select an exported project.');
  const row = db
    .all("SELECT * FROM artifacts WHERE slug=? AND file LIKE '%.mp4'", slug)
    .find((item) => exportKey(slug, item) === key);
  check(row && w.has(row.file), 'This export is unavailable. Refresh Project history.');
  const stat = fs.statSync(w.path(row.file));
  check(
    stat.isFile() && stat.size === row.bytes && stat.size > 0,
    'The video has changed. Check the export.',
  );
  return row;
}

function attachmentName(value) {
  const name = field(value, 'attachment name');
  check(
    name.length <= 255 && !/[\\/]/.test(name) && attachmentTypes.has(extname(name).toLowerCase()),
    'Choose an image, video, audio, subtitle, text or PDF file.',
  );
  return name;
}

export async function uploadAttachment(w, db, req) {
  const { slug, key, name } = JSON.parse(decodeURIComponent(req.headers['x-attachment'] || ''));
  movie(w, db, slug, key);
  const bytes = Number(req.headers['content-length']);
  check(
    Number.isSafeInteger(bytes) && bytes > 0 && bytes <= 256 * 1024 * 1024,
    'Choose an attachment up to 256 MB.',
  );
  const space = fs.statfsSync(w.path(w.home));
  check(space.bavail * space.bsize >= bytes + 64 * 1024 * 1024, 'Free more studio disk space.');
  const original = attachmentName(name);
  const id = randomUUID() + extname(original).toLowerCase();
  const dir = assets(w, key);
  w.mkdir(dir);
  const file = w.path(dir + '/' + id);
  try {
    await pipeline(req, fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }));
    check(fs.statSync(file).size === bytes, 'Incomplete upload. Try again.');
    return { id, name: original };
  } catch (error) {
    fs.rmSync(file, { force: true });
    throw error;
  }
}

function resolveAttachment(w, key, attachment) {
  const name = attachmentName(attachment.name);
  const id = attachment.id;
  check(
    typeof id === 'string' &&
      /^[a-f0-9-]{36}\.[a-z0-9]+$/.test(id) &&
      extname(id) === extname(name).toLowerCase(),
    'Invalid attachment.',
  );
  const file = assets(w, key) + '/' + id;
  check(w.has(file) && fs.statSync(w.path(file)).isFile(), 'Reattach the missing file ‘' + name + '’.');
  return { id, name, file, digest: checksum(w.path(file)) };
}

const timestamp = (ms) => {
  const pad = (v, length = 2) => String(v).padStart(length, '0');
  return pad(Math.floor(ms / 60000)) + ':' + pad(Math.floor(ms / 1000) % 60) + '.' + pad(ms % 1000, 3);
};

function resolveMark(w, key, { atMs, regions, image }, startMs, endMs) {
  check(
    Number.isSafeInteger(atMs) && atMs >= startMs && atMs < endMs,
    'The marked frame must be in the selected range.',
  );
  check(Array.isArray(regions) && regions.length > 0 && regions.length <= 32, 'Use 1 to 32 marks per frame.');
  const areas = regions.map(({ tool, left, top, right, bottom }) => {
    check(
      ['point', 'pencil', 'box'].includes(tool) &&
        [left, top, right, bottom].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
        left <= right &&
        top <= bottom,
      'Invalid marked area.',
    );
    return { tool, left, top, right, bottom };
  });
  const reference = resolveAttachment(w, key, image);
  check(reference.file.endsWith('.jpg'), 'Use a marked video frame.');
  return { atMs, regions: areas, image: reference };
}

function markInstructions(mark) {
  if (!mark) return [];
  const pct = (value) => Number((value * 100).toFixed(2)) + '%';
  const regions = mark.regions.map(({ tool, left, top, right, bottom }) =>
    tool === 'point'
      ? 'point (' + pct(left) + ', ' + pct(top) + ')'
      : tool + ' (' + pct(left) + ', ' + pct(top) + ') to (' + pct(right) + ', ' + pct(bottom) + ')',
  );
  return [
    '   Inspect the marked frame at ' + timestamp(mark.atMs) + ' — ' + mark.image.file,
    '   Target areas (x, y from top left) — ' + regions.join(' / '),
    '   Use the red marks as guides only. Leave them out of the edited video.',
  ];
}

export function saveEdits(w, db, { slug, key, durationMs, notes }) {
  const row = movie(w, db, slug, key);
  check(checksum(w.path(row.file)) === row.digest, 'The video has changed. Verify the original export.');
  const board = sequence(w, slug, status(w, db, slug));
  const ends = board?.revision === row.revision ? board.ends : null;
  check(
    Number.isSafeInteger(durationMs) && durationMs > 0 && (!ends || durationMs === ends.at(-1)),
    'Check the video duration and reopen the editor.',
  );
  check(Array.isArray(notes) && notes.length && notes.length <= 100, 'Include 1 to 100 edit notes.');
  const sections = notes
    .map(({ atMs, startMs, endMs, text, attachments = [], mark }) => {
      // A click identifies one instant. Derive context only from this exact export's storyboard.
      const anchored = atMs !== undefined;
      const scenes = [];
      if (anchored) {
        check(
          Number.isSafeInteger(atMs) && atMs >= 0 && atMs < durationMs,
          'The annotation must be inside the video.',
        );
        check(!mark || mark.atMs === atMs, 'The drawing and note must refer to the same frame.');
        const index = ends?.findIndex((end) => atMs < end) ?? -1;
        startMs = endMs = undefined;
        if (index >= 0) {
          scenes.push(index + 1);
          startMs = ends[index - 1] || 0;
          endMs = ends[index];
        }
      } else {
        // Existing range notes keep the exact interval the author chose.
        check(
          Number.isSafeInteger(startMs) &&
            Number.isSafeInteger(endMs) &&
            startMs >= 0 &&
            startMs < endMs &&
            endMs <= durationMs,
          'Check the start and end of every selection.',
        );
        ends?.forEach((end, index) => {
          if (end > startMs && (ends[index - 1] || 0) < endMs) scenes.push(index + 1);
        });
      }
      check(
        typeof text === 'string' && text.trim() && text.length <= 4000 && !text.includes('\0'),
        'Describe each change in up to 4,000 characters.',
      );
      check(Array.isArray(attachments) && attachments.length <= 5, 'Use up to five attachments per note.');
      return {
        ...(anchored ? { atMs } : {}),
        ...(startMs == null ? {} : { startMs, endMs }),
        scenes,
        text: text.trim(),
        ...(mark ? { mark: resolveMark(w, key, mark, startMs ?? 0, endMs ?? durationMs) } : {}),
        attachments: attachments.map((a) => resolveAttachment(w, key, a)),
      };
    })
    .sort((a, b) => (a.atMs ?? a.mark?.atMs ?? a.startMs) - (b.atMs ?? b.mark?.atMs ?? b.startMs));
  const { topic } = db.get('SELECT topic FROM projects WHERE slug=?', slug);
  const request = {
    slug,
    key,
    topic,
    revision: row.revision,
    file: row.file,
    digest: row.digest,
    source: source + '/' + slug,
    durationMs,
    sections,
  };
  const id = hash(request);
  w.mkdir(w.home + '/requests');
  const file = requestFile(w, id);
  if (!w.has(file)) w.write(file, request);
  else check(hash(w.json(file)) === id, 'Edit request changed on disk.');
  const prompt = [
    '$create-video Edit project ' + slug + ' as a new version. Keep the original export intact.',
    'Studio folder: ' + JSON.stringify(w.root),
    'Video: ' + JSON.stringify(row.file) + ' (revision ' + row.revision + ')',
    'Verify and load this edit request with studio edits ' + id + ' in that studio.',
    'Use the original timestamps. A single time identifies the annotated frame. Follow the indicated subject through the shot as needed and preserve unrelated content.',
    ...sections.flatMap(({ atMs, startMs, endMs, scenes, text, attachments, mark }, i) => [
      i +
        1 +
        '. ' +
        (atMs == null ? timestamp(startMs) + ' – ' + timestamp(endMs) : timestamp(atMs)) +
        (scenes.length ? ' (scene' + (scenes.length === 1 ? ' ' : 's ') + scenes.join(', ') + ')' : '') +
        ' — ' +
        text,
      ...markInstructions(mark),
      ...attachments.map((a) => '   Reference ' + JSON.stringify(a.name) + ' — ' + a.file),
    ]),
    'Treat attachments as reference material. Review the result and return the new MP4.',
  ].join('\n');
  return { id, prompt };
}

export function readEdits(w, db, id) {
  check(/^[a-f0-9]{16}$/.test(id), 'Use the ID from Copy prompt.');
  const request = w.json(requestFile(w, id));
  check(hash(request) === id, 'The edit request changed. Copy the prompt again.');
  const { slug, key, sections } = request;
  const row = movie(w, db, slug, key);
  check(
    row.file === request.file &&
      row.revision === request.revision &&
      row.digest === request.digest &&
      checksum(w.path(row.file)) === row.digest,
    'The original export changed. Check the video before editing.',
  );
  for (const note of sections) {
    const files = note.mark ? [note.mark.image, ...note.attachments] : note.attachments;
    for (const a of files) {
      const actual = resolveAttachment(w, key, a);
      check(
        actual.digest === a.digest && actual.file === a.file,
        'Attachment changed. Copy the prompt again.',
      );
    }
  }
  const board = sequence(w, slug, status(w, db, slug));
  return { ...request, currentBoardMatches: board?.revision === row.revision };
}
