export function savedChoices(data) {
  return (data.styles || [])
    .filter((s) => !s.archived && s.current)
    .flatMap((s) =>
      [...s.versions]
        .sort((a, b) => Number(b.version === s.current) - Number(a.version === s.current))
        .map((v) => ['saved:' + v.ref, s.name + ' · v' + v.version]),
    );
}
export function styleSummary(data, value) {
  const choice = data.styles
    ?.filter((s) => !s.archived)
    .flatMap((s) => s.versions)
    .find((v) => 'saved:' + v.ref === value);
  if (!choice) return '';
  const r = choice.rules;
  return [
    choice.ref,
    r.pace && r.pace + 's per shot',
    r.motion,
    r.captions && r.captions + ' captions',
    r.words && r.words + (r.words === 1 ? ' word per cue' : ' words per cue'),
    data.settings.palette ? 'Brand palette' : r.color,
    r.hook,
    r.framing,
    r.transition,
  ]
    .filter(Boolean)
    .join(' · ');
}
export function createTraining({
  $,
  $$,
  api,
  esc,
  i,
  toast,
  head,
  copy,
  modal,
  dialog,
  draft,
  load,
  date,
  select,
  input,
  platforms,
  perform,
}) {
  let data,
    style,
    stage = '',
    selectedVersion,
    timer,
    pendingFile,
    localUrl,
    transfer,
    filter = 'all',
    query = '',
    dirty = false;
  const groupLabels = {
    pacing: 'Pacing',
    camera: 'Framing & motion',
    colour: 'Colour',
    captions: 'Captions',
    story: 'Story',
  };
  const action = (op, value = {}, id = style?.id, confirmed = false) =>
    api({ action: 'style', op, id, value, confirmed });
  const call = (op, value = {}, confirmed = false) =>
    action(op, { ...value, revision: style.revision }, style.id, confirmed);
  const btn = (label, key, icon = '', cl = '', extra = '') =>
    `<button type="button" class="${cl}" data-train="${esc(key)}" ${extra}>${icon ? i(icon, 17) : ''}${esc(label)}</button>`;
  const submitBtn = (label, icon = 'check') =>
    `<button class="accent" type="submit">${i(icon, 17)}${esc(label)}</button>`;
  const opt = (label, value, selected = false) =>
    `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;
  const choices = (name, label, rows, value = '') =>
    `<label>${esc(label)}<select name="${esc(name)}">${rows.map(([key, text]) => opt(text, key, key === value)).join('')}</select></label>`;
  const openId = () => location.hash.split('/')[1];
  const profile = () =>
    style.versions.find((v) => v.version === selectedVersion) ||
    style.versions.find((v) => v.version === style.current);
  const scale = (s) =>
    Number(s)
      .toFixed(2)
      .replace(/\.?0+$/, '') + 's';
  const fileSize = (n) => (n < 1048576 ? Math.ceil(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  const cuts = (n) => n + (n === 1 ? ' estimated cut' : ' estimated cuts');
  const timecode = (sec) =>
    String(Math.floor(sec / 60)).padStart(2, '0') + ':' + (sec % 60).toFixed(2).padStart(5, '0');
  const summary = (r) =>
    Object.entries(r)
      .map(([k, v]) => `<div><span>${esc(style.fields[k].label)}</span><strong>${esc(v)}</strong></div>`)
      .join('');
  function revoke() {
    if (localUrl) URL.revokeObjectURL(localUrl);
    pendingFile = localUrl = null;
  }
  dialog.addEventListener('close', revoke);
  async function prepare(next, page) {
    clearTimeout(timer);
    data = next;
    const id = page === 'training' && openId();
    if (id !== style?.id) {
      stage = '';
      selectedVersion = null;
    }
    if (!id || !data.styles?.some((s) => s.id === id)) {
      style = null;
      return;
    }
    style = await action('show', {}, id);
    if (!stage || !style.draft || style.archived || (stage === 'preview' && !style.draft.reviewed))
      stage =
        !style.draft || style.archived
          ? 'saved'
          : style.draft.preview
            ? 'preview'
            : style.draft.stage === 'review'
              ? 'review'
              : 'references';
    if (style.job) schedule(id);
  }
  function schedule(id) {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (openId() !== id || !location.hash.startsWith('#training/')) return;
      try {
        const next = await action('show', {}, id);
        if (!next.job || next.revision !== style.revision) {
          stage = '';
          return await load();
        }
        const p = $('#style-progress');
        if (p) p.textContent = next.job.cancelled ? 'Cancelling…' : next.job.progress;
        schedule(id);
      } catch (e) {
        toast(e.message, true);
      }
    }, 650);
  }
  function banner(data) {
    return `<a href="#training" class="train-entry"><span class="train-icon">${i('film', 24)}</span>
      <div><h2>Video training</h2><p>Build a reusable style from your own clips. ${data.settings.styleRef ? 'Default · ' + esc(data.settings.styleRef) : 'Review cuts, colour and camera direction.'}</p></div>
      ${i('arrow', 22)}</a>`;
  }
  const art = () =>
    `<div class="train-art" aria-hidden="true"><div>${i('film', 40)}</div><div>${i('play', 44)}</div><div>${i('layers', 40)}</div></div>`;
  function libraryCards() {
    const list = data.styles.filter(
      (s) =>
        s.name.toLowerCase().includes(query.toLowerCase()) &&
        (filter === 'archived'
          ? s.archived
          : !s.archived && (filter === 'all' || (filter === 'draft' ? s.draft : s.current))),
    );
    if (!list.length) return '<p>No matching styles. Try another name or filter.</p>';
    return list
      .map(
        (s) => `<article class="card train-item">
      <a href="#training/${s.id}">
      <div class="train-poster">${s.thumb ? `<img src="${s.thumb}" alt="" loading="lazy">` : i('layers', 40)}
      <span>${s.archived ? 'Archived' : s.job ? s.job.stage : s.draft ? 'Draft' : 'Ready'}${s.current ? ' · v' + s.current : ''}</span></div>
      <h2>${esc(s.name)}</h2><p>${s.clips} clip${s.clips === 1 ? '' : 's'} · ${esc(date(s.updated))}</p>
      ${data.settings.styleRef?.startsWith(s.id + '@') ? '<b>Studio default · v' + data.settings.styleRef.split('@')[1] + '</b>' : ''}</a>
      <div class="controls">${btn('Open', 'open:' + s.id, 'right', 'plain')}${s.current && !s.archived ? btn('Use style', 'use:' + s.id + '@' + s.current, 'video', 'accent') : ''}</div></article>`,
      )
      .join('');
  }
  function library() {
    return `<a class="train-back" href="#style">‹ Visual style</a>
      ${head('My styles', 'Train a video style with reference clips, then use it on any topic.', btn('New style', 'new', 'plus', 'accent'))}
      ${
        data.styles.length
          ? `<div class="train-filter">
        <input type="search" id="train-search" placeholder="Search styles" aria-label="Search styles" value="${esc(query)}">
        ${choices(
          'libraryFilter',
          'Show',
          [
            ['all', 'All styles'],
            ['draft', 'Drafts'],
            ['ready', 'Ready'],
            ['archived', 'Archived'],
          ],
          filter,
        )}
      </div><div class="train-grid" id="style-cards">${libraryCards()}</div>`
          : `<section class="card train-empty">${art()}<small>Video training</small><h2>Start with a clip you like</h2>
      <p>Choose what to keep from the edit, try a new topic in an eight-second preview and save the style for later.</p>
      ${btn('Create your first style', 'new', 'plus', 'accent')}</section>`
      }`;
  }
  function newStyle() {
    modal(
      'New style',
      `<form class="training" data-training-form="create">
      ${input('Style name', 'name', '', 'text', 'maxlength="64" placeholder="Explainer BM" required')}
      ${input('What should this style capture?', 'description', '', 'text', 'maxlength="280" placeholder="Gentle zooms and clear labels"')}
      ${select('Preview platform', 'format', data.settings.platform, [...new Set([data.settings.platform, ...platforms])])}
      <div class="controls">${submitBtn('Create style', 'plus')}</div></form>`,
    );
    $('dialog input').focus();
  }
  function dropzone() {
    const exports = data.projects.flatMap((p) =>
      p.files.filter((f) => f.ext === '.mp4').map((f) => ({ slug: p.slug, topic: p.topic, ...f })),
    );
    return `<div class="train-drop" id="train-drop">
      <span class="train-icon">${i('film', 24)}</span>
      <h3>Drop a reference video here</h3><p>MP4, MOV or WebM · Up to 256 MB · Choose up to 60 seconds</p>
      <input id="train-file" type="file" hidden accept=".mov,.mp4,.webm">
      <div class="controls">${btn('Browse files', 'browse', 'plus', 'accent')}
      ${exports.length ? btn('From projects', 'exports', 'folder') : ''}</div></div>`;
  }
  function projectPicker() {
    const choices = data.projects.flatMap((p) =>
      p.files.filter((f) => f.ext === '.mp4').map((f) => ({ slug: p.slug, ...f })),
    );
    modal(
      'Choose an exported video',
      `<div class="training">${choices.map((f) => btn(f.name, 'export:' + f.slug + ':' + f.revision, 'play', 'result')).join('')}</div>`,
    );
  }
  function trim(file, project) {
    if (!file || !/\.(mov|mp4|webm)$/i.test(file.name)) throw Error('Choose an MP4, MOV or WebM video.');
    const bytes = file.size ?? file.bytes;
    if (!bytes || bytes > 256 * 1024 * 1024) throw Error('Choose a video up to 256 MB.');
    revoke();
    pendingFile = { file, project };
    if (!project) localUrl = URL.createObjectURL(file);
    modal(
      'Select a segment',
      `<form class="training" data-training-form="import">
      <p>${esc(file.name)} · ${fileSize(bytes)}</p>
      <video id="trim-video" src="${esc(project ? file.url : localUrl)}" controls muted playsinline preload="metadata"></video>
      <p id="trim-meta">Enter the range manually if this browser cannot play the source.</p>
      <div class="train-pair"><div>${input('Start in seconds', 'start', 0, 'number', 'step="0.01" min="0" required')}
      <input type="range" min="0" value="0" max="60" step="0.01" aria-label="Trim start" data-trim="start"></div>
      <div>${input('End in seconds', 'end', 60, 'number', 'step="0.01" min="0.5" required')}
      <input type="range" min="0" value="60" max="60" step="0.01" aria-label="Trim end" data-trim="end"></div></div>
      <p id="trim-size"></p><p>The studio saves a silent copy of this segment. Your original stays untouched.</p>
      <div class="controls">${submitBtn('Add clip', 'plus')}</div></form>`,
    );
    const video = $('#trim-video'),
      form = video.closest('form');
    const update = () => {
      const secs = +form.elements.end.value - Number(form.elements.start.value);
      $('#trim-size').textContent =
        secs >= 0.5 && secs <= 60.00001
          ? scale(secs) + ' selected · allow up to ' + Math.ceil(secs * 0.625 + 2) + ' MB for the copy'
          : 'Select 0.5 to 60 seconds.';
    };
    video.onloadedmetadata = () => {
      if (!video.isConnected || !Number.isFinite(video.duration)) return;
      const seconds = Math.floor(video.duration * 100) / 100;
      $('#trim-meta').textContent = video.videoWidth + ' × ' + video.videoHeight + ' · ' + scale(seconds);
      form.elements.end.value = Math.min(seconds, 60);
      for (const e of $$('[data-trim]')) {
        const n = form.elements[e.dataset.trim];
        n.max = e.max = seconds;
        e.value = n.value;
      }
      update();
    };
    form.oninput = (e) => {
      const k = e.target.dataset.trim || e.target.name;
      if (!['start', 'end'].includes(k)) return;
      const n = form.elements[k],
        r = form.querySelector('[data-trim="' + k + '"]');
      if (e.target === r) n.value = r.value;
      else r.value = n.value;
      if (Number.isFinite(video.duration)) video.currentTime = Math.min(+n.value, video.duration);
      update();
    };
    video.ontimeupdate = () => {
      if (!video.paused && video.currentTime >= +form.elements.end.value) video.pause();
    };
    video.onplay = () => {
      if (video.currentTime < +form.elements.start.value || video.currentTime >= +form.elements.end.value)
        video.currentTime = +form.elements.start.value;
    };
    update();
  }
  function upload(file, value) {
    return new Promise((resolve, reject) => {
      const req = new XMLHttpRequest();
      transfer = req;
      req.open('POST', '/api/reference');
      req.setRequestHeader('X-Studio', '1');
      req.setRequestHeader('Content-Type', 'application/octet-stream');
      req.setRequestHeader(
        'X-Reference',
        encodeURIComponent(
          JSON.stringify({ id: style.id, revision: style.revision, name: file.name, ...value }),
        ),
      );
      req.upload.onprogress = (e) => {
        const p = $('#style-progress');
        if (p)
          p.textContent =
            e.loaded === file.size
              ? 'Trimming clip…'
              : 'Importing ' + Math.round((e.loaded / file.size) * 100) + '%';
      };
      req.upload.onload = () => {
        transfer = null;
      };
      req.responseType = 'json';
      req.onload = () =>
        req.status === 200
          ? resolve(req.response)
          : reject(Error(req.response?.error || 'Reference import failed.'));
      req.onerror = () => reject(Error('Import interrupted. Try again.'));
      req.onabort = () => reject(Error('Import cancelled.'));
      req.send(file);
    });
  }
  function clipCard(c, n) {
    const a = c.analysis;
    return `<article class="train-clip" data-clip="${c.key}">
      ${c.file ? `<video src="${c.file}" poster="${c.thumb || ''}" controls muted playsinline preload="none"></video>` : '<p>Missing clip</p>'}
      <div><div class="row"><strong>${n + 1}. ${esc(c.name)}</strong>${btn('Remove', 'remove:' + c.key, 'trash', 'plain')}</div>
      <p>${scale(c.start)} – ${scale(c.start + c.duration)} · ${c.width} × ${c.height}${a ? ' · ' + cuts(a.cuts.length) : ''}</p>
      <div class="train-chips"><label><input type="radio" name="primary" value="${c.key}" ${(style.draft.primary || style.clips[0].key) === c.key ? 'checked' : ''}>Primary</label>
      ${style.groups.map((g) => `<label><input type="checkbox" value="${g}" ${c.use.includes(g) ? 'checked' : ''}>${groupLabels[g]}</label>`).join('')}</div>
      ${input('Clip instructions', 'note', c.note, 'text', 'maxlength="280" placeholder="Ignore the intro and logo"')}</div>
      </article>`;
  }
  function referencePage() {
    return `<form data-training-form="analyse" class="card">
      <div class="row"><h2>Reference clips</h2><b>${style.clips.length} / 5</b></div>
      <p>Choose the categories to learn from each clip. Only use videos you have permission to reference.</p>
      ${style.clips.map(clipCard).join('')}
      ${style.clips.length < 5 ? dropzone() : ''}
      ${style.clips.length ? input('Overall direction', 'notes', style.draft.notes, 'text', 'maxlength="280" placeholder="Use pacing from A and colour from B"') : ''}
      <p>Analysis runs locally. Audio is excluded. You decide whether to share sample frames with your AI agent.</p>
      <div class="controls">${btn('Enter rules manually', 'step:review', '', 'plain')}
      ${style.clips.length ? btn('Save clip settings', 'configure') + submitBtn('Analyse clips', 'spark') : ''}</div></form>`;
  }
  function player(clip, id = 'ref-movie') {
    return clip?.file
      ? `<video id="${id}" controls muted playsinline src="${clip.file}" poster="${clip.thumb || ''}" preload="metadata"></video>`
      : '<p>No reference footage saved.</p>';
  }
  function evidence() {
    if (!style.clips.length) return '';
    const main = style.clips.find((c) => c.key === style.draft.primary) || style.clips[0];
    return `<aside class="card train-evidence"><h2>Evidence</h2>${player(main)}
      ${style.clips
        .map(
          (c, n) => `<div><strong>${n + 1}. ${esc(c.name)}</strong>
         ${c.note ? `<p>${esc(c.note)}</p>` : ''}
         ${
           c.analysis
             ? `<p>${c.analysis.cuts.length ? cuts(c.analysis.cuts.length) + ' · ' + scale(c.analysis.medianShot) + ' median shot' : 'No reliable cuts. Set pacing manually.'}</p>
         <div class="train-chips">${c.analysis.palette.map((v) => `<button type="button" data-train="colour:${v}" aria-label="Use ${v}" style="background:${v}"></button>`).join('')}</div>
         <div class="train-chips">${[0, ...c.analysis.cuts]
           .slice(0, 9)
           .map((at) => btn(timecode(at), 'seek:' + n + ':' + at))
           .join('')}</div>`
             : btn('View clip', 'seek:' + n + ':0', 'play')
         }</div>`,
        )
        .join('')}
      ${style.clips.every((c) => c.sheet) && style.draft.stage === 'review' ? btn('Analyse with your AI agent', 'ai', 'spark') : ''}
      </aside>`;
  }

  function ruleRow([key, spec]) {
    const d = style.draft,
      list = d.suggestions[key] || [];
    const conflict = new Set(list.map((x) => x.value)).size > 1;
    const source = d.reviewed
      ? d.sources?.[key]?.clip || 'manual'
      : conflict
        ? ''
        : list[0]?.clip || 'manual';
    const value = d.reviewed ? d.rules[key] : conflict ? '' : list[0]?.value;
    const control = spec.options
      ? choices(key, spec.label, [['', 'Ignore'], ...spec.options.map((x) => [x, x])], value)
      : input(
          spec.label,
          key,
          value ?? '',
          spec.min ? 'number' : 'text',
          spec.min
            ? `min="${spec.min}" max="${spec.max}" step="${spec.integer ? 1 : 0.01}" placeholder="${spec.min} – ${spec.max}"`
            : spec.hex
              ? 'placeholder="#356BFF" pattern="#[A-Fa-f0-9]{6}" maxlength="7"'
              : 'maxlength="280" placeholder="Optional direction"',
        );
    return `<section class="train-rule" data-rule="${key}" data-source="${source}">
      ${control}
      <div class="train-chips">${list
        .map((p) => {
          const n = style.clips.findIndex((c) => c.key === p.clip);
          return btn(
            'Clip ' + (n + 1) + ' · ' + p.origin + ' · ' + p.value + ' · ' + scale(p.at),
            'source:' + key + ':' + p.clip,
            '',
            '',
            'aria-pressed="' + (source === p.clip) + '"',
          );
        })
        .join('')}${list.length ? btn('Ignore', 'ignore:' + key) : ''}</div>
      ${conflict ? '<p class="conflict" ' + (source ? 'hidden' : '') + '>Pick a clip, enter a value or ignore this rule.</p>' : ''}</section>`;
  }
  function reviewPage() {
    return `<div class="train-review ${style.clips.length ? '' : 'solo'}"><form class="card" data-training-form="review"><h2>Review style rules</h2>
      <p>Keep a suggestion, change it or leave it empty. Shot detection and motion are estimates. Enter story and framing directions yourself or ask your AI agent for suggestions.</p>
      ${style.draft.notes ? `<p>${esc(style.draft.notes)}</p>` : ''}
      ${Object.entries(style.fields).map(ruleRow).join('')}
      <div class="controls">${btn('Back', 'step:references')}${submitBtn('Save rules & continue')}</div></form>
      ${evidence()}</div>`;
  }
  function aiDialog() {
    modal(
      'Review samples before sharing',
      `<div class="training"><p>Sending the prompt gives your AI agent permission to review only the contact sheets shown here, selected categories, notes and timing data. The original audio and video are not needed.</p>
      ${style.clips
        .map(
          (
            c,
          ) => `<section class="train-sheet"><strong>${esc(c.name)}</strong><p>${esc(c.use.join(' · '))} ${esc(c.note)}</p>
        <img src="${c.sheet}" alt="Six timestamped frames from ${esc(c.name)}"></section>`,
        )
        .join('')}
      <p>After your AI agent saves its suggestions, reload this draft to review them before approval.</p>
      <div class="controls">${btn('Copy analysis prompt', 'ai-copy', 'copy', 'accent')}${btn('Reload draft', 'reload', 'refresh')}</div></div>`,
      true,
    );
  }
  function sample(p) {
    return `<div class="train-sample">
      ${
        p.kind === 'storyboard'
          ? `<h3>Storyboard · ${esc(p.topic)}</h3><p>Timing and direction only. No MP4 was generated.</p>`
          : p.file
            ? player(p, 'sample-movie')
            : '<p>Preview file missing. Render it again.</p>'
      }
      <div class="train-timeline" aria-label="Shot timeline">${p.shots.map((s, n) => btn(String(n + 1), 'shot:' + s.start, '', '', 'aria-label="Shot ' + (n + 1) + ' at ' + scale(s.start / 1000) + '"')).join('')}</div>
      <p>${p.shots.length} shots · 8 seconds · ${esc(p.topic)}</p>
    </div>`;
  }
  function previewPage() {
    const d = style.draft,
      p = d.preview;
    const lang = data.settings.language;
    const example = /^(bm|ms|malay|bahasa)/i.test(lang)
      ? 'Kenapa botol berpeluh?'
      : 'Why does the bottle sweat?';
    return `<section class="card"><h2>Try a new topic</h2>
      <p>Test timing, movement, accent and captions with silent sample graphics. Story, lighting and transitions guide final scene creation.</p>
      <form data-training-form="preview">
        ${input('Sample topic', 'topic', p?.topic || example, 'text', 'required maxlength="140"')}
        <div class="controls">${btn('Edit rules', 'step:review', 'edit', 'plain')}${btn('Storyboard only', 'board')}${submitBtn('Preview 8s', 'play')}</div>
      </form>
      <dl class="train-rules">${summary(d.rules)}</dl>
      ${
        p
          ? `<div class="train-compare">${style.clips.length ? `<section><h3>Reference</h3>${player(style.clips.find((c) => c.key === d.primary) || style.clips[0])}</section>` : ''}
        <section><h3>${p.kind === 'storyboard' ? 'Timing only' : 'Preview'}</h3>${sample(p)}</section></div>
        <div class="controls"><span>Approve these rules and this ${p.kind === 'storyboard' ? 'storyboard' : 'preview'}?</span>${btn('Save as v' + (style.versions.length + 1), 'approve', 'check', 'accent')}</div>`
          : ''
      }</section>`;
  }
  function savedPage() {
    const v = profile();
    if (!v) return '<section class="card">Archived draft. Restore the style to keep editing.</section>';
    const isDefault = data.settings.styleRef === v.ref;
    return `<section class="card train-saved">
      ${sample(v.preview)}
      <div><small>${style.archived ? 'Archived' : 'Ready'} · ${esc(v.ref)}</small>
      ${choices(
        'styleVersion',
        'Saved version',
        style.versions.map((x) => [
          x.version,
          'v' + x.version + ' · ' + date(x.created) + (x.version === style.current ? ' · Active' : ''),
        ]),
        v.version,
      )}
      <dl class="train-rules">${summary(v.rules)}</dl>
      ${
        !style.archived
          ? `<div class="controls">
      ${v.version === style.current ? '' : btn('Make active', 'activate')}
      ${btn(isDefault ? 'Clear default' : 'Set as studio default', 'default:' + (isDefault ? 'none' : v.ref))}
      ${style.draft ? btn('Continue draft', 'step:references') : btn('Edit as new version', 'edit', 'edit')}
      ${btn('Use style', 'use:' + v.ref, 'video', 'accent')}</div>
      ${
        data.projects.length
          ? `<details><summary>Apply to an existing project</summary>
        ${choices(
          'applyTo',
          'Project',
          data.projects.map((p) => [p.slug, p.topic + ' · ' + p.slug]),
        )}
        ${btn('Check affected work', 'apply', 'refresh')}</details>`
          : ''
      }`
          : ''
      }</div></section>`;
  }
  function progress(message) {
    return `<section class="card train-progress" aria-live="polite"><div><small>Video training</small>
      <h2 id="style-progress">${esc(message)}</h2></div>${btn('Cancel', 'cancel', 'close')}</section>`;
  }
  function editor() {
    const d = style.draft;
    const tabs =
      d && !style.archived
        ? [
            ['references', '1 · References'],
            ['review', '2 · Review rules'],
            ['preview', '3 · Preview'],
          ]
        : [];
    if (style.versions.length) tabs.push(['saved', 'Versions']);
    return `<a class="train-back" href="#training">‹ My styles</a>
      ${head(style.name, [style.platform, style.description].filter(Boolean).join(' · '), btn('Manage', 'manage', 'more'))}
      ${
        style.job
          ? progress(style.job.progress)
          : `<nav class="train-chips train-steps" aria-label="Style stages">
        ${tabs.map(([name, label]) => btn(label, 'step:' + name, '', '', 'aria-pressed="' + (stage === name) + '" ' + (name === 'preview' && !d.reviewed ? 'disabled' : ''))).join('')}</nav>
      <div id="train-stage">${{ references: referencePage, review: reviewPage, preview: previewPage, saved: savedPage }[stage]()}</div>`
      }`;
  }
  function view() {
    dirty = false;
    return `<div class="training" id="training">${style ? editor() : library()}</div>`;
  }
  function setStage(next) {
    stage = next;
    dirty = false;
    $('#training').innerHTML = editor();
    window.scrollTo(0, 0);
  }
  function manage() {
    modal(
      'Manage style',
      `<div class="training">
      <p>Archiving hides the style from new videos and clears its default. Existing projects keep their saved rules.</p>
      <div class="controls">${style.archived ? btn('Restore style', 'restore') : btn('Archive style', 'archive')}</div>
      <p>Only managed copies in this studio can be removed here. Originals and existing exports stay intact.</p>
      <div class="controls">${style.clips.length ? btn('Delete references', 'ask:purge', 'trash') : ''}${btn('Delete style', 'ask:delete', 'trash', 'danger')}</div></div>`,
    );
  }
  function confirm(label, note, key) {
    modal(
      label,
      `<p>${esc(note)}</p><div class="controls">${btn('Cancel', 'dismiss')}${btn('Confirm', key, 'check', 'accent')}</div>`,
    );
  }
  function chooseRule(key, value, source) {
    const row = $('[data-rule="' + key + '"]');
    row.dataset.source = source;
    const field = row.querySelector('[name="' + key + '"]');
    if (field.value !== String(value)) field.value = value;
    for (const b of row.querySelectorAll('[aria-pressed]'))
      b.setAttribute('aria-pressed', String(b.dataset.train.endsWith(':' + source)));
    const alert = row.querySelector('.conflict');
    if (alert) alert.hidden = !!source;
    dirty = true;
  }
  function seek(n, at) {
    const video = $('#ref-movie'),
      c = style.clips[n];
    if (!c?.file || !video) return;
    if (video.getAttribute('src') !== c.file) {
      video.src = c.file;
      video.poster = c.thumb || '';
    }
    video.currentTime = Number(at);
    video.scrollIntoView({ block: 'nearest' });
  }

  async function runMedia(promise, next) {
    const id = style.id;
    if (dialog.open) dialog.close();
    $('#training').innerHTML = progress('Starting…');
    const poll = setInterval(async () => {
      if (openId() !== id || transfer) return;
      try {
        const job = (await action('show', {}, id)).job;
        if (job && $('#style-progress'))
          $('#style-progress').textContent = job.cancelled ? 'Cancelling…' : job.progress;
      } catch {
        /* The active request reports errors. */
      }
    }, 550);
    try {
      await promise;
      stage = next;
    } finally {
      clearInterval(poll);
      transfer = null;
      await load();
    }
  }
  async function refresh(next = stage) {
    stage = next;
    await load();
    window.scrollTo(0, 0);
  }
  function clipSelections() {
    const form = $('[data-training-form="analyse"]');
    const clips = $$('[data-clip]').map((el) => ({
      key: el.dataset.clip,
      note: el.querySelector('[name=note]').value.trim(),
      use: [...el.querySelectorAll('input[type=checkbox]:checked')].map((c) => c.value),
    }));
    if (clips.some((c) => !c.use.length)) throw Error('Choose at least one category per clip.');
    return { primary: form.elements.primary.value, notes: form.elements.notes.value.trim(), clips };
  }
  async function saveSelection() {
    if (!dirty) return;
    const result = await call('configure', clipSelections());
    style.revision = result.revision;
    dirty = false;
  }
  async function handle(key) {
    const [op, arg, extra] = key.split(':');
    const v = style && profile();
    switch (op) {
      case 'dismiss':
        return dialog.close();
      case 'new':
        return newStyle();
      case 'open':
        location.hash = 'training/' + arg;
        return;
      case 'use':
        draft.style = 'saved:' + arg;
        location.hash = 'overview';
        return;
      case 'step':
        if (dirty)
          return confirm(
            'Discard unsaved edits?',
            'Save the form first if you want to keep these changes.',
            'leave:' + arg,
          );
        return setStage(arg);
      case 'leave':
        dialog.close();
        return setStage(arg);
      case 'manage':
        return manage();
      case 'browse':
        return $('#train-file').click();
      case 'configure':
        await saveSelection();
        await refresh('references');
        return toast('Clip settings saved');
      case 'exports':
        return projectPicker();
      case 'export':
        return trim(
          data.projects
            .find((p) => p.slug === arg)
            .files.find((f) => f.ext === '.mp4' && f.revision === extra),
          arg,
        );
      case 'remove':
        return confirm(
          'Remove this clip?',
          'This resets the draft analysis and preview. Saved versions and your original video are kept.',
          'remove-now:' + arg,
        );
      case 'remove-now':
        await call('remove', { clip: arg });
        return refresh('references');
      case 'seek':
        return seek(+arg, +extra);
      case 'source': {
        const choice = style.draft.suggestions[arg].find((p) => p.clip === extra);
        chooseRule(arg, choice.value, extra);
        return seek(
          style.clips.findIndex((c) => c.key === extra),
          choice.at,
        );
      }
      case 'ignore':
        return chooseRule(arg, '', 'manual');
      case 'colour':
        return chooseRule('color', arg, 'manual');
      case 'ai':
        return aiDialog();
      case 'ai-copy':
        return copy(
          '$create-video Analyse the approved contact sheets for style ' +
            style.id +
            ' revision ' +
            style.revision +
            '. Use styles evidence and save suggestions only. Leave review and approval to me.',
        );
      case 'reload':
        return refresh('review');
      case 'board':
        return runMedia(call('preview', { topic: $('[name=topic]').value, storyboard: true }), 'preview');
      case 'shot': {
        const movie = $('#sample-movie');
        if (movie) {
          movie.pause();
          movie.currentTime = Number(arg) / 1000;
        } else toast('Shot starts at ' + scale(+arg / 1000));
        return;
      }
      case 'approve':
        if ($('[name=topic]').value.trim() !== style.draft.preview.topic)
          throw Error('Preview the changed topic before saving.');
        await call('approve', {}, true);
        selectedVersion = null;
        await refresh('saved');
        return toast('Style saved');
      case 'edit':
        await call('edit', { version: v.version });
        return refresh('review');
      case 'default':
        await action('default', {}, arg);
        delete draft.style;
        await refresh();
        return toast(arg === 'none' ? 'Default cleared' : 'Studio default saved');
      case 'activate':
        await call('activate', { version: v.version });
        return refresh();
      case 'apply': {
        const project = $('[name=applyTo]').value;
        const impact = await action('apply', { project }, v.ref);
        return confirm(
          'Change this project’s style?',
          'Revisit the ' +
            impact.review +
            ' and rebuild visual scenes for ' +
            project +
            '. Earlier exports stay intact.',
          'apply-now:' + project,
        );
      }
      case 'apply-now':
        await action('apply', { project: arg }, v.ref, true);
        await refresh();
        return toast('Project updated. Ask your AI agent to resume it.');
      case 'archive':
      case 'restore':
        await call(op);
        filter = 'all';
        delete draft.style;
        location.hash = 'training';
        return;
      case 'ask':
        return confirm(
          arg === 'purge' ? 'Delete managed clips and samples?' : 'Delete this style and all its versions?',
          'This cannot be undone. Original files, exports and project snapshots are kept.',
          'confirm:' + arg,
        );
      case 'confirm':
        await call(arg, {}, true);
        if (arg === 'delete') {
          delete draft.style;
          location.hash = 'training';
          return;
        }
        return refresh();
    }
  }

  async function submit(form) {
    const values = Object.fromEntries(new FormData(form));
    switch (form.dataset.trainingForm) {
      case 'create': {
        const result = await action('create', {
          name: values.name.trim(),
          description: values.description.trim(),
          platform: values.format,
        });
        filter = 'all';
        query = '';
        location.hash = 'training/' + result.id;
        return;
      }
      case 'import': {
        const { file, project } = pendingFile;
        const value = { start: +values.start, end: +values.end };
        if (value.end - value.start < 0.5 || value.end - value.start > 60.00001)
          throw Error('Select 0.5 to 60 seconds.');
        await saveSelection();
        return runMedia(
          project ? call('add', { ...value, project, exportRevision: file.revision }) : upload(file, value),
          'references',
        );
      }
      case 'analyse': {
        return runMedia(call('analyse', clipSelections()), 'review');
      }
      case 'review': {
        const rules = {},
          sources = {};
        for (const el of $$('[data-rule]')) {
          const { rule, source } = el.dataset;
          const value = values[rule].trim();
          if (!source) {
            el.scrollIntoView({ block: 'center' });
            throw Error('Resolve the conflict for ' + style.fields[rule].label + '.');
          }
          if (!value) continue;
          rules[rule] = style.fields[rule].min ? Number(value) : value;
          sources[rule] = source;
        }
        await call('review', { rules, sources });
        return refresh('preview');
      }
      case 'preview':
        return runMedia(call('preview', { topic: values.topic }), 'preview');
    }
  }
  document.addEventListener('click', (e) => {
    const key = e.target.closest('[data-train]')?.dataset.train;
    if (!key) return;
    if (key === 'cancel') {
      if (transfer) transfer.abort();
      else call('cancel').catch((err) => toast(err.message, true));
      return;
    }
    perform(() => handle(key));
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'train-search') {
      query = el.value;
      $('#style-cards').innerHTML = libraryCards();
    }
    if (el.closest('[data-rule]')) chooseRule(el.name, el.value, 'manual');
    if (el.closest('[data-training-form="analyse"]') && el.id !== 'train-file') dirty = true;
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'train-file' && el.files[0]) {
      const file = el.files[0];
      el.value = '';
      perform(() => trim(file));
    }
    if (el.name === 'libraryFilter') {
      filter = el.value;
      $('#style-cards').innerHTML = libraryCards();
    }
    if (el.name === 'styleVersion') {
      selectedVersion = +el.value;
      setStage('saved');
    }
  });
  for (const event of ['dragover', 'dragleave', 'drop'])
    document.addEventListener(event, (e) => {
      const target = e.target.closest('#train-drop');
      if (!target) return;
      e.preventDefault();
      target.classList.toggle('dragging', event === 'dragover');
      if (event === 'drop') perform(() => trim(e.dataTransfer.files[0]));
    });
  return { banner, view, prepare, submit };
}
