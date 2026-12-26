import { icon } from './icons.js';
import { drawingLayer, markedFrame } from './markup.js';

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const pad = (value, digits = 2) => String(value).padStart(digits, '0');
function clock(ms, precise = true) {
  return (
    pad(Math.floor(ms / 60000)) +
    ':' +
    pad(Math.floor(ms / 1000) % 60) +
    (precise ? '.' + pad(ms % 1000, 3) : '')
  );
}
const control = (action, name, glyph, label = '', extra = '') =>
  `<button type="button" data-editor="${action}" title="${name}" aria-label="${name}" ${extra}>${icon(glyph)}${label}</button>`;

function layout(project, movie, esc) {
  return `<div class="ed">
    <div class="ed-head">
      <a class="ed-back" href="#history" title="Project history" aria-label="Project history">${icon('back', 21)}</a>
      <div class="ed-title"><h1>Video editor</h1><p title="${esc(project.topic)}">${esc(project.topic)}</p></div>
      ${control('files', 'Project files', 'folder', '<span>Project files</span>')}
      ${control('copy', 'Copy prompt', 'copy', 'Copy prompt', 'class="accent" disabled')}
    </div>
    <section class="ed-player" aria-label="Video preview">
      <div class="ed-workspace">
        <div class="ed-monitor">
          <video playsinline preload="auto" src="${esc(movie.url)}"></video>
          <canvas class="ed-drawing" role="button" tabindex="0" aria-label="Add note on video"
            aria-describedby="ed-guide" hidden></canvas>
          <p role="status" class="ed-status">Loading video…</p>
        </div>
        <div class="ed-input" role="group" aria-label="Annotation" hidden>
          <div class="ed-input-head">
            ${icon('pin', 15)}<time></time>
            ${control('cancel', 'Cancel note', 'close')}
          </div>
          <textarea rows="2" maxlength="4000" aria-label="Edit instructions" placeholder="What should change here?"></textarea>
          <div class="ed-attachments"></div>
          <input hidden type="file" multiple accept=".png,.jpg,.jpeg,.gif,.webp,.mp4,.mov,.webm,.mp3,.m4a,.wav,.srt,.pdf,.txt">
          <div class="ed-input-tools">
            ${control('attach', 'Attach files', 'attach')}
            ${control('undo', 'Undo last mark', 'undo')}
            ${control('save', 'Add note', 'plus', 'Add', 'class="accent" disabled')}
          </div>
        </div>
      </div>
      <div class="ed-transport">
        <div><time data-position>00:00.000</time><span> / </span><time data-duration>–</time></div>
        <div>
          ${control('prev', 'Previous scene', 'forward')}
          ${control('play', 'Play', 'play')}
          ${control('next', 'Next scene', 'forward')}
        </div>
        <div>${control('sound', 'Mute', 'sound')}${control('expand', 'Full screen', 'expand')}</div>
      </div>
      <div role="status" class="ed-warning" hidden></div>
    </section>
    <section class="ed-inspector" aria-label="Edit notes" inert>
      <div class="ed-note-head"><h2>Edit notes</h2><span class="ed-count">0</span></div>
      <p id="ed-guide">Click the video to pin a note or drag to draw.</p>
      <div class="ed-list"></div>
    </section>
    <section class="ed-timeline" aria-label="Timeline" inert>
      <div class="ed-tools"><h2>Timeline</h2><span class="ed-total"></span>
        <div class="ed-zoom">
          ${control('minus', 'Zoom out', 'minus')}
          <input type="range" min="1" max="6" value="1" step="0.25" aria-label="Timeline zoom">
          ${control('plus', 'Zoom in', 'plus')}
        </div>
      </div>
      <div class="ed-scroll">
        <div class="ed-track">
          <div class="ed-ruler" role="slider" aria-label="Playhead" tabindex="0" aria-valuemin="0"></div>
          <div class="ed-strip"><div class="ed-frames"></div><div class="ed-cuts"></div></div>
          <div class="ed-pins" aria-hidden="true"></div>
          <div class="ed-head-line"></div>
        </div>
      </div>
    </section>
  </div>`;
}

// Seek a separate decoder so thumbnail sampling never moves or pauses the user's video.
function filmstrip(container, url, durationMs, ends) {
  const sampler = document.createElement('video');
  sampler.muted = true;
  sampler.playsInline = true;
  sampler.preload = 'auto';
  const count = clamp(Math.ceil(container.clientWidth / 40), 18, 48);
  // Sample inside each shot, including cuts too brief for a uniform sampling interval.
  const cuts = ends.length && ends.length <= 64 ? ends : [durationMs];
  const tiles = cuts.flatMap((end, index) => {
    const start = cuts[index - 1] || 0;
    const frames = Math.max(1, Math.round(((end - start) / durationMs) * count));
    const width = (end - start) / frames;
    return Array.from({ length: frames }, (_, n) => {
      const tile = document.createElement('canvas');
      tile.width = 128;
      tile.height = 144;
      tile.style.flexGrow = width;
      container.append(tile);
      return { tile, seconds: (start + (n + 0.5) * width) / 1000 };
    });
  });
  let frame = 0;
  const dispose = () => {
    sampler.onloadedmetadata = sampler.onseeked = null;
    if (sampler.hasAttribute('src')) {
      sampler.removeAttribute('src');
      sampler.load();
    }
  };
  const next = () => {
    if (frame === tiles.length) return dispose();
    sampler.currentTime = tiles[frame].seconds;
  };
  sampler.onloadedmetadata = next;
  sampler.onseeked = () => {
    const { tile } = tiles[frame++];
    const scale = Math.max(tile.width / sampler.videoWidth, tile.height / sampler.videoHeight);
    const w = sampler.videoWidth * scale,
      h = sampler.videoHeight * scale;
    tile.getContext('2d').drawImage(sampler, (tile.width - w) / 2, (tile.height - h) / 2, w, h);
    next();
  };
  sampler.src = url;
  return dispose;
}

export function mountEditor(main, { project, movie, root, api, esc, copy, toast, files }) {
  main.innerHTML = layout(project, movie, esc);
  const el = main.firstElementChild;
  const $ = (selector) => el.querySelector(selector);
  const btn = (action) => $('button[data-editor="' + action + '"]');
  const video = $('video'),
    track = $('.ed-track'),
    scroll = $('.ed-scroll');
  const note = $('textarea'),
    picker = $('input[type=file]'),
    zoom = $('input[type=range]');
  const input = $('.ed-input'),
    canvas = $('.ed-drawing'),
    workspace = $('.ed-workspace');
  const controller = new AbortController();
  const { signal } = controller;
  const { slug } = project,
    { key } = movie;
  const ends = project.sequence?.revision === movie.revision ? project.sequence.ends : [];
  const storageKey = 'create-video:edits:' + root + ':' + key;
  let duration = 0,
    notes = [],
    draft = null,
    editing = -1,
    uploading = false,
    copying = false;
  let animation, sampleCleanup, warningTimer;
  const percent = (ms) => (ms / duration) * 100 + '%';
  const current = () => clamp(Math.round(video.currentTime * 1000), 0, duration);
  const noteTime = (item) => item.atMs ?? item.mark?.atMs ?? item.startMs;
  const byTime = (a, b) => noteTime(a) - noteTime(b);
  const busy = () => copying || uploading;
  function warn(message) {
    if (document.fullscreenElement !== $('.ed-player')) return toast(message, true);
    const warning = $('.ed-warning');
    warning.textContent = message;
    warning.hidden = false;
    clearTimeout(warningTimer);
    warningTimer = setTimeout(() => (warning.hidden = true), 3500);
  }

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ notes, draft, editing, positionMs: current() }));
    } catch {
      warn('Browser storage is unavailable. Copy your prompt before leaving.');
    }
  }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (!Array.isArray(saved?.notes)) return 0;
      // Keep notes and unfinished work from the former range editor, including box outlines.
      const valid = (item) =>
        item &&
        Number.isInteger(noteTime(item)) &&
        noteTime(item) >= 0 &&
        noteTime(item) < duration &&
        typeof item.text === 'string' &&
        Array.isArray(item.attachments) &&
        (!item.mark ||
          (Array.isArray(item.mark.strokes) &&
            item.mark.strokes.every(
              (s) =>
                Array.isArray(s.points) &&
                s.points.length &&
                s.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)),
            )));
      const selected = saved.notes[saved.editing];
      notes = saved.notes.filter(valid).sort(byTime);
      const candidate = saved.draft ?? saved.selection;
      if (
        valid(candidate) &&
        (saved.editing >= 0 || candidate.mark || candidate.text || candidate.attachments.length)
      ) {
        editing = notes.indexOf(selected);
        draft = candidate;
      }
      return draft ? noteTime(draft) : (saved.positionMs ?? saved.selection?.startMs ?? 0);
    } catch {
      return 0;
    }
  }

  // Float beside the actual picture when a side margin fits the note. Otherwise dock it
  // below the picture so every pixel remains available to a finger or pen.
  function placeInput() {
    if (!duration || !video.videoWidth) return;
    const gutter =
      (workspace.clientWidth - (workspace.clientHeight * video.videoWidth) / video.videoHeight) / 2;
    const floating = gutter >= 192 && workspace.clientHeight >= 240;
    workspace.classList.toggle('floating', floating);
    if (!floating) return;
    const [x, y] = draft?.mark?.strokes[0]?.points[0] ?? [1, 0.5];
    const side = x < 0.5 ? 'left' : 'right';
    input.dataset.side = side;
    input.style.setProperty('--edge', Math.max(8, gutter - 300) + 'px');
    input.style.setProperty('--width', Math.min(288, gutter - 20) + 'px');
    input.style.setProperty('--anchor', clamp(y * 100, 9, 91) + '%');
  }
  function freezeFrame() {
    video.pause();
    const atMs = draft ? noteTime(draft) : Math.min(current(), duration - 1);
    // Sync immediately. The last animation tick can predate the click and the pause event is async.
    if (video.currentTime !== atMs / 1000) video.currentTime = atMs / 1000;
    drawPosition();
    return atMs;
  }
  const layer = drawingLayer(video, canvas, {
    signal,
    start() {
      if (busy() || !duration || video.error) return;
      const strokes = draft?.mark?.strokes || [];
      if (strokes.length >= 32) return warn('Use up to 32 marks per note.');
      return { strokes, atMs: freezeFrame() };
    },
    finish(atMs, stroke) {
      draft ??= { atMs, text: '', attachments: [] };
      draft.mark = { atMs, strokes: [...(draft.mark?.strokes || []), stroke] };
      updateNotes();
      focusNote();
    },
  });

  function focusNote() {
    note.focus({ preventScroll: true });
    $('.ed-player').scrollIntoView({ block: 'nearest' });
    input.scrollIntoView({ block: 'nearest' });
  }

  function dirty() {
    if (!draft) return false;
    if (editing >= 0) {
      const original = notes[editing];
      return (
        draft.text !== original.text ||
        JSON.stringify(draft.attachments) !== JSON.stringify(original.attachments) ||
        JSON.stringify(draft.mark?.strokes) !== JSON.stringify(original.mark?.strokes)
      );
    }
    return Boolean(draft.text.trim() || draft.attachments.length || draft.mark);
  }

  // Never let a new playhead position silently move a drawing or a pending edit.
  function canLeaveNote() {
    if (busy() || layer.drawing) return false;
    if (!draft) return true;
    const strokes = draft.mark?.strokes;
    const emptyPin =
      editing < 0 &&
      !draft.text.trim() &&
      !draft.attachments.length &&
      strokes?.length === 1 &&
      strokes[0].points.length === 1;
    if (!emptyPin && dirty()) {
      warn('Save or cancel this note before leaving the frame.');
      focusNote();
      return false;
    }
    closeNote();
    return true;
  }
  function drawRuler() {
    if (!duration) return;
    const ticks = Math.max(2, Math.floor(track.clientWidth / 86));
    const step =
      [100, 200, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000].find((n) => n >= duration / ticks) ||
      Math.ceil(duration / ticks / 60000) * 60000;
    const labels = [];
    for (let ms = 0; ms < duration; ms += step) {
      if (ms && ((duration - ms) * track.clientWidth) / duration < 65) break;
      labels.push(
        `<span style="left:${percent(ms)}">${clock(ms, false)}${step < 1000 ? '.' + (ms % 1000) / 100 : ''}</span>`,
      );
    }
    $('.ed-ruler').innerHTML =
      labels.join('') + '<span style="left:100%">' + clock(duration, false) + '</span>';
    $('.ed-ruler').style.setProperty('--tick', percent(step / 5));
  }
  const observer = new ResizeObserver(() => {
    drawRuler();
    placeInput();
  });
  observer.observe(track);
  observer.observe(workspace);
  function drawPosition() {
    if (!duration) return;
    const ms = current();
    $('.ed-head-line').style.left = percent(ms);
    $('[data-position]').textContent = clock(ms);
    $('.ed-ruler').setAttribute('aria-valuenow', ms);
    $('.ed-ruler').setAttribute('aria-valuetext', clock(ms));
    if (!video.paused) {
      const x = (track.clientWidth * ms) / duration;
      if (x > scroll.scrollLeft + scroll.clientWidth - 22 || x < scroll.scrollLeft)
        scroll.scrollLeft = Math.max(0, x - 50);
    }
  }
  function seek(ms, reveal = false) {
    video.pause();
    video.currentTime = clamp(ms, 0, duration) / 1000;
    if (reveal) scroll.scrollLeft = (track.clientWidth * ms) / duration - scroll.clientWidth / 3;
    drawPosition();
  }
  function tick() {
    drawPosition();
    if (!video.paused) animation = requestAnimationFrame(tick);
  }
  function playerButtons() {
    const playing = !video.paused;
    const label = playing ? 'Pause' : 'Play';
    btn('play').innerHTML = icon(playing ? 'pause' : 'play', 19);
    btn('play').title = label;
    btn('play').setAttribute('aria-label', label);
  }
  function play() {
    if (!canLeaveNote()) return;
    if (!video.paused) return video.pause();
    video.play().catch((e) => {
      if (!signal.aborted && e.name !== 'AbortError')
        warn('Could not play this export. Check the MP4 in Project files.');
    });
  }
  video.onplay = () => {
    cancelAnimationFrame(animation);
    playerButtons();
    tick();
  };
  video.onpause = () => {
    cancelAnimationFrame(animation);
    playerButtons();
    drawPosition();
  };
  video.ontimeupdate = () => {
    if (video.paused) drawPosition();
  };

  function buttons() {
    const pending = busy();
    const unsaved = dirty();
    btn('copy').disabled = pending || !notes.length || unsaved;
    btn('copy').title = unsaved ? 'Save or cancel the current note first' : 'Copy prompt';
    btn('save').disabled = pending || !draft?.text.trim();
    btn('attach').disabled = pending || draft?.attachments.length >= 5;
    btn('cancel').disabled = pending;
    btn('undo').disabled = pending || !draft?.mark;
    note.readOnly = copying;
    $('.ed-list').inert = pending;
    $('.ed-attachments').inert = pending;
  }
  function drawNotes() {
    input.hidden = !draft;
    layer.show(draft?.mark?.strokes);
    if (draft) {
      placeInput();
      $('.ed-input-head time').textContent = clock(noteTime(draft));
      if (note.value !== draft.text) note.value = draft.text;
      const label = editing < 0 ? 'Add note' : 'Save changes';
      btn('save').innerHTML = icon(editing < 0 ? 'plus' : 'check', 16) + (editing < 0 ? 'Add' : 'Save');
      btn('save').setAttribute('aria-label', label);
      btn('save').title = label;
      $('.ed-attachments').innerHTML = draft.attachments
        .map(
          ({ name }, i) =>
            `<div><span title="${esc(name)}">${esc(name)}</span>${control('detach-' + i, 'Remove attachment', 'close')}</div>`,
        )
        .join('');
    }
    $('.ed-count').textContent = notes.length;
    $('.ed-list').innerHTML =
      notes
        .map((item, i) => {
          const ms = noteTime(item);
          const scene = ends.findIndex((end) => end > ms) + 1;
          return `<div class="ed-item${editing === i ? ' active' : ''}">
        <button type="button" data-editor="edit-${i}" title="Edit note ${i + 1}">
          <span class="ed-item-meta">
            <time>${icon(item.mark ? 'pin' : 'clock', 14)}${clock(ms)}</time>
            ${scene ? '<span>Scene ' + pad(scene) + '</span>' : ''}
            ${item.attachments.length ? icon('attach', 13) + item.attachments.length : ''}
          </span>
          <span class="ed-item-text">${esc(item.text)}</span>
        </button>
        ${control('edit-' + i, 'Edit note ' + (i + 1), 'edit')}
        ${control('delete-' + i, 'Delete note ' + (i + 1), 'trash')}
      </div>`;
        })
        .join('') ||
      `<div class="ed-empty">${icon('chat', 25)}<strong>No notes yet</strong><p>Saved notes will appear here in time order.</p></div>`;
    $('.ed-pins').innerHTML = notes.map((item) => `<i style="left:${percent(noteTime(item))}"></i>`).join('');
    buttons();
  }
  function updateNotes() {
    drawNotes();
    persist();
  }
  function closeNote() {
    draft = null;
    editing = -1;
    updateNotes();
  }
  function changeNote(action, index) {
    if (busy() || layer.drawing) return;
    if (action === 'edit') {
      if (index !== editing) {
        if (!canLeaveNote()) return;
        editing = index;
        // Strokes are immutable. Share their cached reference image until the drawing changes.
        draft = { ...notes[index], attachments: [...notes[index].attachments] };
        seek(noteTime(draft), true);
        updateNotes();
      }
      return focusNote();
    }
    if (action === 'delete') {
      notes.splice(index, 1);
      if (editing === index) return closeNote();
      if (editing > index) editing--;
    } else if (!draft) return;
    else if (action === 'detach') {
      draft.attachments.splice(index, 1);
    } else if (action === 'undo') {
      const { atMs, strokes } = draft.mark;
      if (strokes.length === 1) {
        draft.atMs = atMs;
        delete draft.mark;
      } else draft.mark = { atMs, strokes: strokes.slice(0, -1) };
    } else if (action === 'cancel') return closeNote();
    else if (action === 'save') {
      if (!draft.text.trim()) return;
      if (editing < 0 && notes.length >= 100) return warn('Use up to 100 notes per prompt.');
      const saved = draft;
      if (editing >= 0) notes[editing] = saved;
      else notes.push(saved);
      notes.sort(byTime);
      closeNote();
      const list = $('.ed-list');
      const item = list.children[notes.indexOf(saved)];
      if (
        item.offsetTop < list.scrollTop ||
        item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight
      )
        list.scrollTop = item.offsetTop;
      return;
    }
    updateNotes();
  }
  async function upload(file) {
    const response = await fetch('/api/edit-attachment', {
      method: 'POST',
      signal,
      headers: {
        'X-Studio': '1',
        'Content-Type': 'application/octet-stream',
        'X-Attachment': encodeURIComponent(JSON.stringify({ slug, key, name: file.name })),
      },
      body: file,
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    return result;
  }
  async function attach(items) {
    if (!draft || !items.length || uploading || copying || !duration) return;
    if (items.length + draft.attachments.length > 5) return warn('Use up to five files per note.');
    uploading = true;
    buttons();
    try {
      for (const file of items) {
        if (file.size < 1 || file.size > 256 * 1024 * 1024) throw Error('Choose a file up to 256 MB.');
        draft.attachments.push(await upload(file));
        updateNotes();
      }
    } catch (e) {
      if (!signal.aborted) warn(e.message);
    } finally {
      uploading = false;
      buttons();
    }
  }
  note.oninput = () => {
    draft.text = note.value;
    buttons();
    persist();
  };
  input.ondragover = (e) => {
    e.preventDefault();
    input.classList.add('dragging');
  };
  input.ondragleave = () => input.classList.remove('dragging');
  input.ondrop = (e) => {
    e.preventDefault();
    input.classList.remove('dragging');
    attach([...e.dataTransfer.files]);
  };
  note.onpaste = (e) => {
    if (e.clipboardData.files.length) {
      e.preventDefault();
      attach([...e.clipboardData.files]);
    }
  };
  picker.onchange = () => {
    attach([...picker.files]);
    picker.value = '';
  };

  async function copyPrompt() {
    if (busy() || layer.drawing || !notes.length || dirty()) return;
    copying = true;
    buttons();
    btn('copy').textContent = 'Preparing…';
    try {
      const sections = [];
      for (const item of notes) {
        const { mark, ...section } = item;
        if (mark) {
          if (!mark.frame) {
            const { file, atMs, regions } = await markedFrame(movie.url, mark, signal);
            mark.frame = { atMs, regions, image: await upload(file) };
            persist();
          }
          section.mark = mark.frame;
        }
        sections.push(section);
      }
      const { prompt } = await api({ action: 'edits', slug, key, durationMs: duration, notes: sections });
      if (!signal.aborted) await copy(prompt, 'Prompt copied. Paste it into your AI agent’s chat.');
    } catch (e) {
      if (!signal.aborted) warn(e.message);
    } finally {
      copying = false;
      btn('copy').innerHTML = icon('copy') + 'Copy prompt';
      buttons();
    }
  }

  function scrub(e) {
    const box = track.getBoundingClientRect();
    seek(Math.round(((e.clientX - box.left) / box.width) * duration));
  }
  track.onpointerdown = (e) => {
    if (!duration || e.button !== 0 || !e.isPrimary || !canLeaveNote()) return;
    track.setPointerCapture(e.pointerId);
    scrub(e);
  };
  track.onpointermove = track.onpointerup = (e) => {
    if (track.hasPointerCapture(e.pointerId)) scrub(e);
  };
  function jump(direction) {
    if (!canLeaveNote()) return;
    const ms = current();
    const target =
      direction === 'prev'
        ? ([0, ...ends].findLast((t) => t < ms - 75) ?? 0)
        : (ends.find((t) => t > ms) ?? duration);
    seek(ends.length ? target : ms + (direction === 'prev' ? -5000 : 5000), true);
  }
  function zoomTimeline() {
    const ratio = (scroll.scrollLeft + scroll.clientWidth / 2) / track.clientWidth;
    track.style.width = 100 * Number(zoom.value) + '%';
    scroll.scrollLeft = ratio * track.clientWidth - scroll.clientWidth / 2;
    btn('minus').disabled = zoom.value === zoom.min;
    btn('plus').disabled = zoom.value === zoom.max;
  }
  zoom.oninput = zoomTimeline;
  el.addEventListener('click', (event) => {
    const action = event.target.closest('[data-editor]')?.dataset.editor;
    if (!action) return;
    if (action === 'files') {
      video.pause();
      return files();
    }
    if (!duration) return;
    const [op, index] = action.split('-');
    switch (op) {
      case 'copy':
        return copyPrompt();
      case 'attach':
        return picker.click();
      case 'play':
        return play();
      case 'prev':
      case 'next':
        return jump(op);
      case 'plus':
      case 'minus':
        zoom.value = Number(zoom.value) + (op === 'minus' ? -0.5 : 0.5);
        return zoomTimeline();
      case 'sound': {
        video.muted = !video.muted;
        const label = video.muted ? 'Unmute' : 'Mute';
        btn(op).title = label;
        btn(op).setAttribute('aria-label', label);
        btn(op).innerHTML = icon(video.muted ? 'muted' : 'sound');
        return;
      }
      case 'expand':
        if (document.fullscreenElement) return document.exitFullscreen();
        if ($('.ed-player').requestFullscreen)
          return $('.ed-player')
            .requestFullscreen()
            .catch(() => toast('Full screen is unavailable.', true));
        return video.webkitEnterFullscreen?.();
      default:
        return changeNote(op, Number(index));
    }
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (!duration || document.querySelector('dialog[open]') || e.isComposing || busy() || layer.drawing)
        return;
      if (e.key === 'Escape' && draft && !document.fullscreenElement) {
        closeNote();
        canvas.focus({ preventScroll: true });
        return;
      }
      if (e.target === note && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        return changeNote('save');
      }
      if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, textarea, [contenteditable]'))
        return;
      if (e.key === 'Enter' && e.target === canvas) {
        draft ??= { atMs: freezeFrame(), text: '', attachments: [] };
        updateNotes();
        focusNote();
      } else if (e.key === ' ' && !e.target.closest('button, a')) play();
      else if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        const step = (e.shiftKey ? 1000 : 100) * (e.key === 'ArrowLeft' ? -1 : 1);
        if (canLeaveNote()) seek(current() + step, true);
      } else if (e.target.closest('.ed-ruler') && ['Home', 'End'].includes(e.key)) {
        if (canLeaveNote()) seek(e.key === 'Home' ? 0 : duration, true);
      } else return;
      e.preventDefault();
    },
    { signal },
  );

  function failed() {
    $('.ed-status').hidden = false;
    $('.ed-status').textContent = 'Unable to play this MP4. Open Project files to download it.';
    el.classList.remove('ready');
    canvas.hidden = true;
    duration = 0;
    btn('copy').disabled = true;
  }
  video.onerror = failed;
  video.onloadedmetadata = () => {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return failed();
    duration = ends.at(-1) || Math.round(video.duration * 1000);
    const position = restore();
    $('.ed-status').hidden = true;
    el.classList.add('ready');
    layer.init();
    canvas.hidden = false;
    $('.ed-inspector').inert = $('.ed-timeline').inert = false;
    if (!ends.length) {
      for (const [op, label] of [
        ['prev', 'Back 5 seconds'],
        ['next', 'Forward 5 seconds'],
      ]) {
        btn(op).title = label;
        btn(op).setAttribute('aria-label', label);
      }
    }
    $('.ed-total').textContent = ends.length
      ? ends.length + (ends.length === 1 ? ' scene' : ' scenes')
      : 'Video';
    $('[data-duration]').textContent = clock(duration);
    $('.ed-ruler').setAttribute('aria-valuemax', duration);
    $('.ed-cuts').innerHTML = ends
      .map((end, index) => {
        const start = ends[index - 1] || 0;
        return `<div style="left:${percent(start)};width:${percent(end - start)}"><span>${pad(index + 1)}</span></div>`;
      })
      .join('');
    drawNotes();
    zoomTimeline();
    drawRuler();
    seek(position, true);
    sampleCleanup = filmstrip($('.ed-frames'), movie.url, duration, ends);
  };
  return () => {
    controller.abort();
    clearTimeout(warningTimer);
    observer.disconnect();
    cancelAnimationFrame(animation);
    sampleCleanup?.();
    video.onloadedmetadata = video.onerror = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
  };
}
