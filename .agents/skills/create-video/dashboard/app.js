import { icon as i, mark } from './icons.js';
import { createTraining, savedChoices, styleSummary } from './training.js';
import { mountEditor } from './editor.js';
import { createAttachments } from './attachments.js';
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pages = {
  overview: 'Overview',
  history: 'Project history',
  editor: 'Video editor',
  characters: 'Characters',
  memory: 'Memory',
  style: 'Visual style',
  training: 'My styles',
  voice: 'Voice & audio',
  settings: 'Settings',
};
function route() {
  const key = location.hash.slice(1);
  if (key.startsWith('training/')) return 'training';
  if (key.startsWith('editor/')) return 'editor';
  return Object.hasOwn(pages, key) ? key : 'overview';
}
let data,
  s,
  page,
  filter = 'All',
  timer,
  tab = 'preferences',
  searchResults = [],
  busy = false;
const dialog = $('dialog');
const voiceName = (name) => name?.split(/ [-–—] /)[0] || 'Not selected';
const date = (str) =>
  str
    ? new Date(str).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Never';
const time = (n) => [Math.floor(n / 60), n % 60].map((x) => String(x).padStart(2, '0')).join(':');
const styles = [
  'Explainer animation',
  'Cinematic 3D',
  'Motion graphics',
  'Hand-drawn',
  'Stop motion',
  'Minimal vector',
];
const mode = () => ({ ask: 'Ask every time', approval: 'Approval', persistence: 'Persistence' })[s.mode];
const filename = (path) => path?.split(/[\\/]/).pop();
const asset = (p, ext) => p.files.find((a) => a.ext === ext);
const movieFor = (p) =>
  p.files.find((a) => a.ext === '.mp4' && a.revision === p.sequence?.revision) ?? asset(p, '.mp4');
const editorLink = (p, movie) => '#editor/' + p.slug + '/' + movie.key;
const button = (text, op, ico = '', cl = '') =>
  '<button type="button" data-do="' +
  esc(op) +
  '" class="' +
  cl +
  '">' +
  (ico ? i(ico, 16) : '') +
  esc(text) +
  '</button>';
const tiny = (title, op, ico) =>
  '<button type="button" class="tiny" data-do="' +
  esc(op) +
  '" title="' +
  esc(title) +
  '" aria-label="' +
  esc(title) +
  '">' +
  i(ico) +
  '</button>';
function toast(text, bad = false) {
  const el = $('#toast');
  (dialog.open ? dialog : document.body).appendChild(el);
  el.textContent = text;
  el.className = bad ? 'on bad' : 'on';
  clearTimeout(timer);
  timer = setTimeout(() => (el.className = ''), bad ? 7500 : 3500);
}
async function api(body) {
  const r = await fetch(body ? '/api/action' : '/api/state', {
    headers: { 'X-Studio': '1', 'Content-Type': 'application/json' },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error);
  return v;
}
function navLink(key) {
  const label = key === 'history' ? 'Projects' : pages[key];
  const current = { training: 'style', editor: 'history' }[page] ?? page;
  return `<a href="#${key}" aria-label="${label}" ${current === key ? 'aria-current="page"' : ''}>
      ${i(key === 'history' ? 'folder' : key, 28)}<span>${label}</span>
    </a>`;
}
function navigation(menu = false) {
  const links = ['overview', 'history', 'characters', 'memory', 'style', 'voice'].map(navLink).join('');
  if (menu) return `<nav aria-label="Studio pages">${links}${navLink('settings')}</nav>`;
  return `<nav aria-label="Studio">
    <a class="brand" aria-label="AI Video Generator" href="#overview">${mark}</a>
    <button class="search" aria-label="Search projects" data-do="search">${i('search', 27)}<span>Search</span></button>
    ${links}
    <button class="commands" aria-label="Chat commands" data-do="help">${i('chat', 27)}</button>
    ${navLink('settings')}
    <button class="menu-button" data-do="toggle" aria-haspopup="dialog">${i('more', 26)}<span>More</span></button>
  </nav>`;
}
function frame() {
  $('#sidebar').innerHTML = navigation();
  $('footer').innerHTML =
    '<a class="workspace" href="#settings"><em></em>Local studio<span>' +
    esc(filename(data.root)) +
    '</span></a><div class="actions">' +
    button('Open output', 'reveal', 'folder', 'plain') +
    tiny('Refresh studio', 'refresh', 'refresh') +
    '</div>';
}
function head(title, desc = '', action = '') {
  return (
    '<div class="heading"><div><h1>' +
    esc(title) +
    '</h1>' +
    (desc ? '<p>' + esc(desc) + '</p>' : '') +
    '</div>' +
    action +
    '</div>'
  );
}
const platforms = ['TikTok 9:16', 'YouTube 16:9', 'Reels 9:16', 'Shorts 9:16'];
// Only drafts with attachments persist across reloads. Settings remain separate.
const draft = {};
const attachments = createAttachments({ api, draft, esc, modal, toast, perform });
const training = createTraining({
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
});
function narrators() {
  const voices = new Map();
  if (!data.narrator) voices.set('', 'Studio default');
  for (const voice of [data.narrator, s.voice]) {
    if (voice) voices.set(voice.voice_id, voice.name);
  }
  for (const { id, name } of data.voices) voices.set(id, name);
  for (const { voice, locale } of data.onlineCatalog) {
    voices.set(voice.voice_id, voice.name + (locale === 'ms-MY' ? ' · BM' : ' · English'));
  }
  return voices;
}
function languageLabel() {
  return data.onlineVoices.some((voice) => voice.locale === 'ms-MY') ? 'Malay (Malaysia)' : s.language;
}
function characterPicker() {
  const current = data.actors.find((a) => a.id === s.character);
  // Character IDs are slugs, so even characters named "None" or "Default" remain selectable.
  const options = [
    ['', 'Studio default · ' + (current?.name ?? 'None')],
    ['@none', 'No character'],
    ...data.actors.map((a) => {
      const duplicate = data.actors.some((b) => b.id !== a.id && b.name === a.name);
      return [a.id, a.name + (duplicate ? ' · ' + a.id : '') + ' · v' + a.version];
    }),
    ['@manage', 'Manage characters…'],
  ];
  const selected = draft.character ?? '';
  if (!options.some(([id]) => id === selected)) options.unshift([selected, 'Character unavailable']);
  return select('Character', 'character', selected, options, { icon: 'characters' });
}
function characterPrompt(id) {
  if (!id) return 'Character: Studio default';
  if (id === '@none') return 'Character: None (no on-screen characters)';
  const actor = data.actors.find((a) => a.id === id);
  if (!actor) throw Error('Choose an available character before copying.');
  return 'Use saved character [' + actor.id + '@' + actor.version + '] ' + actor.name.replace(/\s+/g, ' ');
}
function composer() {
  const example =
    languageLabel() === 'Malay (Malaysia)'
      ? 'Kenapa langit bertukar warna waktu senja?'
      : 'Why does the sky change color at sunset?';
  const voices = narrators();
  const choices = (current, options) => [...new Set([current, ...options])];
  const saved = savedChoices(data);
  if (draft.style?.startsWith('saved:') && !saved.some(([key]) => key === draft.style)) {
    delete draft.style;
    toast('That style is unavailable. Check the selection before copying.', true);
  }
  const selected = draft.style ?? (s.styleRef ? 'saved:' + s.styleRef : s.style);
  const summary = styleSummary(data, selected);
  return `<section class="intro">
    <div class="dots" aria-hidden="true">${i('point', 12).repeat(4)}</div>
    <small>AI Video Generator</small>
    <h1 id="question">What’s your <span>video</span> about?</h1>
    <form id="compose">
      <textarea name="topic" rows="2" aria-labelledby="question" placeholder="${example}" maxlength="2000" required>${esc(draft.topic)}</textarea>
      <input id="pick-files" type="file" multiple hidden>
      <div class="prompt-extras">
        <div id="compose-files"></div>
        ${characterPicker()}
      </div>
      <div class="prompt-tools">
        ${select('Visual style', 'style', selected, [...choices(s.style, styles), ...saved, ['my-styles', 'Manage my styles…']], { icon: 'video' })}
        ${select('Platform', 'platform', draft.platform ?? s.platform, choices(s.platform, platforms), { icon: 'mobile' })}
        ${select('Narrator', 'narrator', draft.narrator ?? data.narrator?.voice_id ?? '', [...voices], { icon: 'voice', short: voiceName })}
        <button type="submit" class="accent">${i('copy', 24)}Copy prompt</button>
      </div>
      <div class="style-summary" aria-live="polite" ${summary ? '' : 'hidden'}>${esc(summary)}</div>
    </form>
    <p>Paste the prompt into your AI agent’s chat to start your video.</p>
  </section>`;
}
function project(p) {
  const movie = movieFor(p),
    cover = p.files.find((a) => a.ext === '.png' && a.revision === movie?.revision) ?? asset(p, '.png');
  const img = cover
    ? '<img loading="lazy" alt="" src="' + cover.url + '">'
    : movie
      ? '<video preload="metadata" muted playsinline src="' + movie.url + '#t=0.35"></video>'
      : '<div class="draft">' + i('film', 36) + '</div>';
  const tag = movie ? 'a' : 'button';
  const target = movie ? 'href="' + esc(editorLink(p, movie)) + '"' : 'data-do="project:' + esc(p.slug) + '"';
  return (
    '<' +
    tag +
    ' class="project' +
    (p.platform?.includes('9:16') ? ' portrait' : '') +
    '" ' +
    target +
    '><div class="poster">' +
    img +
    '<div class="veil"></div>' +
    (movie ? '<span class="play">' + i('play', 14) + '</span>' : '<span class="stage">In progress</span>') +
    (p.seconds ? '<time>' + time(p.seconds) + '</time>' : '') +
    '</div><strong>' +
    esc(p.topic) +
    '</strong><span>' +
    date(p.created) +
    '</span></' +
    tag +
    '>'
  );
}
function empty(title, desc, ctrl = '') {
  return (
    '<section class="empty"><b class="tile">' +
    i(page === 'history' ? 'folder' : page === 'overview' ? 'film' : page, 24) +
    '</b><h3>' +
    esc(title) +
    '</h3><p>' +
    esc(desc) +
    '</p>' +
    ctrl +
    '</section>'
  );
}
function overview() {
  const ready = data.projects.filter((p) => p.stage === 'exported');
  const gallery = ready.length
    ? `<section class="reel">
        <div class="row"><h2>Recent exports</h2>
          <a class="more" href="#history">View all projects ${i('arrow', 21)}</a></div>
        <div class="grid posters">${ready.slice(0, 5).map(project).join('')}</div>
      </section>`
    : '';
  const quick = (ico, label, val, go) =>
    '<button class="quick ' +
    ico +
    '" data-do="go:' +
    go +
    '"><b class="tile">' +
    i(ico, 21) +
    '</b><div><span>' +
    label +
    '</span><strong>' +
    esc(val) +
    '</strong></div>' +
    i('right', 16) +
    '</button>';
  return (
    (data.missing.length
      ? '<p class="alert">Some folders are missing. <a href="#settings">Repair in Settings</a></p>'
      : '') +
    composer() +
    gallery +
    (data.projects.some((p) => p.stage !== 'exported')
      ? '<section class="surface"><div class="row"><h2>In progress</h2>' +
        '<a href="#history" class="more">Project history ' +
        i('arrow', 16) +
        '</a></div>' +
        data.projects
          .filter((p) => p.stage !== 'exported')
          .map(result)
          .join('') +
        '</section>'
      : '') +
    '<section class="surface defaults"><h2>Studio defaults</h2>' +
    '<div class="quick-grid">' +
    quick('voice', 'Narrator', voiceName(data.narrator?.name), 'voice') +
    quick('globe', 'Video language', languageLabel(), 'settings') +
    quick('workflow', 'Production mode', mode(), 'settings') +
    '</div></section>'
  );
}
function history() {
  return (
    head(
      'Project history',
      data.projects.length + (data.projects.length === 1 ? ' project' : ' projects') + ' in this studio',
      button('Open output', 'reveal', 'folder'),
    ) +
    '<div class="row tools"><div class="tabs">' +
    ['All', 'Exported', 'In progress']
      .map((v) => button(v, 'filter:' + v, '', filter === v ? 'picked' : ''))
      .join('') +
    '</div><input id="filter" type="search" aria-label="Filter projects" placeholder="Filter by title"></div><div class="grid posters" id="list"></div>'
  );
}
function applyFilter() {
  const q = $('#filter').value.trim().toLowerCase();
  const list = data.projects.filter(
    (p) =>
      (filter === 'All' || (filter === 'Exported') === (p.stage === 'exported')) &&
      p.topic.toLowerCase().includes(q),
  );
  $('#list').innerHTML =
    list.map(project).join('') || empty('No matching projects', 'Try another title or filter.');
}
function result(p) {
  return (
    '<button class="result" data-do="project:' +
    esc(p.slug) +
    '">' +
    i('film') +
    '<div><strong>' +
    esc(p.topic) +
    '</strong><span>' +
    esc(p.stage.replaceAll('-', ' ')) +
    ' · ' +
    date(p.created) +
    '</span></div>' +
    i('right', 16) +
    '</button>'
  );
}
function modal(title, html, wide = false) {
  dialog.className = wide ? 'wide' : '';
  document.body.appendChild($('#toast'));
  dialog.innerHTML =
    '<div class="row modalHead"><h2 id="dialog-title">' +
    esc(title) +
    '</h2>' +
    tiny('Close', 'close', 'close') +
    '</div>' +
    html;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function detail(p, movie) {
  modal(
    movie ? 'Project files' : 'Project details',
    '<div class="details"><div><small>' +
      esc(p.stage.replaceAll('-', ' ')) +
      '</small><h2>' +
      esc(p.topic) +
      '</h2><p>' +
      [date(p.created), p.platform, voiceName(p.voice), p.styleRef].filter(Boolean).map(esc).join(' · ') +
      '</p>' +
      p.files
        .map(
          (f) =>
            '<a class="file" href="' +
            f.url +
            '" download="' +
            esc(f.name) +
            '">' +
            i('download', 16) +
            '<span>' +
            esc(f.name) +
            '</span><b>' +
            (f.bytes >= 1048576
              ? (f.bytes / 1048576).toFixed(1) + ' MB'
              : Math.ceil(f.bytes / 1024) + ' KB') +
            '</b></a>' +
            (f.key && location.hash !== editorLink(p, f)
              ? '<a class="file" href="' +
                esc(editorLink(p, f)) +
                '">' +
                i('edit', 16) +
                'Open in editor · ' +
                esc(f.name) +
                '</a>'
              : ''),
        )
        .join('') +
      attachments.details(p) +
      '<div class="controls">' +
      (movie?.folder ? button('Show in folder', 'folder:' + p.slug, 'folder') : '') +
      button(
        p.stage === 'exported' ? 'Copy version prompt' : 'Copy resume prompt',
        'prompt:' + p.slug,
        'copy',
        'accent',
      ) +
      '</div></div></div>',
  );
}
function input(label, key, value = '', type = 'text', attrs = '') {
  return (
    '<label>' +
    label +
    '<input name="' +
    key +
    '" type="' +
    type +
    '" value="' +
    esc(value) +
    '" ' +
    attrs +
    '></label>'
  );
}
// Fixed choices submit an ID. Language and platform also accept free text.
function select(label, key, value, options, { editable = false, icon, short } = {}) {
  const items = options.map((item) => (Array.isArray(item) ? item : [item, item]));
  const selected = items.find(([val]) => String(val) === String(value)) ?? (editable ? [value] : items[0]);
  const id = 'pick-' + key;
  const attrs = `id="${id}" role="combobox" aria-expanded="false" aria-controls="${id}-list" aria-haspopup="listbox"`;
  const control = editable
    ? `<input ${attrs} name="${key}" value="${esc(value)}" autocomplete="off" aria-autocomplete="list" required>`
    : `<input type="hidden" name="${key}" value="${esc(selected[0])}">
       <button type="button" ${attrs}>${icon ? i(icon, 25) : ''}<span>${esc(short ? short(selected[1]) : selected[1])}</span></button>`;
  const rows = items
    .map(
      ([val, name], index) =>
        `<div id="${id}-${index}" role="option" data-value="${esc(val)}" ${short ? `data-short="${esc(short(name))}"` : ''} aria-selected="${val === selected[0]}">
       <span>${esc(name)}</span>${i('check', 16)}
     </div>`,
    )
    .join('');
  return `<div><label id="${id}-label" for="${id}">${esc(label)}</label>
    <div class="picker">${control}
      <span class="caret">${i('right', 20)}</span>
      <div id="${id}-list" role="listbox" aria-labelledby="${id}-label" hidden>${rows}</div>
    </div></div>`;
}

function setChoice(field, value) {
  const picker = field.closest('.picker');
  if (field.value !== value) field.value = value;
  for (const item of picker.querySelectorAll('[role=option]')) {
    const selected = item.dataset.value === field.value;
    item.setAttribute('aria-selected', String(selected));
    if (selected && field.type === 'hidden')
      picker.querySelector('button span').textContent =
        item.dataset.short || item.firstElementChild.textContent;
  }
}

function closeChoices() {
  const control = $('.picker [aria-expanded=true]');
  if (!control) return;
  control.setAttribute('aria-expanded', 'false');
  control.removeAttribute('aria-activedescendant');
  control.parentElement.querySelector('[role=listbox]').hidden = true;
  delete control.dataset.prefix;
}

function highlightChoice(control, item) {
  const list = control.parentElement.querySelector('[role=listbox]');
  list.querySelector('.highlight')?.classList.remove('highlight');
  if (!item) return control.removeAttribute('aria-activedescendant');
  item.classList.add('highlight');
  control.setAttribute('aria-activedescendant', item.id);
  // Scroll within the list only, leaving the form and any open dialog in place.
  const top = item.offsetTop - 5,
    bottom = item.offsetTop + item.offsetHeight + 5;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}

function positionChoices() {
  const control = $('.picker [aria-expanded=true]');
  if (!control) return;
  const list = control.parentElement.querySelector('[role=listbox]');
  const rect = control.getBoundingClientRect();
  const bounds = control.closest('dialog')?.getBoundingClientRect();
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const dock = $('#sidebar').getBoundingClientRect();
  const bottom = Math.min(top + (viewport?.height ?? innerHeight), dock.top > 0 ? dock.top : Infinity);
  const bar = control.form.querySelector(':scope > .controls');
  const above = rect.top - Math.max(top, bounds?.top ?? top) - 16;
  const below =
    Math.min(bottom, bounds?.bottom ?? bar?.getBoundingClientRect().top ?? bottom) - rect.bottom - 16;
  const up = below < Math.min(list.scrollHeight, 266) && above > below;
  list.classList.toggle('above', up);
  list.style.maxHeight = Math.max(64, Math.min(266, up ? above : below)) + 'px';
}

function openChoices(control, filter = '') {
  if (control.getAttribute('aria-expanded') !== 'true') closeChoices();
  const list = control.parentElement.querySelector('[role=listbox]');
  let match;
  for (const item of list.children) {
    item.hidden = !item.firstElementChild.textContent.toLowerCase().includes(filter);
    if (!item.hidden && item.getAttribute('aria-selected') === 'true') match = item;
  }
  if (!list.querySelector('[role=option]:not([hidden])')) return closeChoices();
  list.hidden = false;
  control.setAttribute('aria-expanded', 'true');
  positionChoices();
  highlightChoice(control, match);
}

function choose(item) {
  const picker = item.closest('.picker');
  const control = picker.querySelector('[role=combobox]');
  const field = picker.querySelector('input');
  closeChoices();
  control.focus({ preventScroll: true });
  // Re-selecting the displayed fallback can also switch from ElevenLabs to Online.
  if (field.value === item.dataset.value && field.name !== 'browserVoice') return;
  setChoice(field, item.dataset.value);
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.picker')?.querySelector('[aria-expanded=true]')) closeChoices();
});
document.addEventListener('mousedown', (event) => {
  // Keep focus on the combobox while clicking or scrolling through its list.
  if (event.target.closest('.picker [role=listbox]')) event.preventDefault();
});
document.addEventListener('focusout', (event) => {
  if (event.target.matches('.picker [aria-expanded=true]')) closeChoices();
});
document.addEventListener('click', (event) => {
  const item = event.target.closest('.picker [role=option]');
  if (item) return choose(item);
  const control = event.target.closest('.picker [role=combobox]');
  if (!control) return;
  control.focus({ preventScroll: true });
  if (control.getAttribute('aria-expanded') === 'true') closeChoices();
  else openChoices(control);
});
document.addEventListener('input', ({ target }) => {
  if (target.id === 'filter') applyFilter();
  if (target.form?.id === 'compose' && target.name === 'topic') {
    draft.topic = target.value;
    attachments.changed();
  }
  if (target.matches('.picker input[role=combobox]')) {
    setChoice(target, target.value);
    openChoices(target, target.value.trim().toLowerCase());
  }
  if (page === 'voice' && target.form?.id === 'settings' && ['name', 'voice_id'].includes(target.name))
    setChoice(target.form.elements.saved, '');
});
document.addEventListener('keydown', (event) => {
  const control = event.target;
  if (!control.matches('.picker [role=combobox]') || event.isComposing) return;
  const key = event.key,
    editable = control.tagName === 'INPUT';
  const expanded = control.getAttribute('aria-expanded') === 'true';
  if (key === 'Tab') return closeChoices();
  if (key === 'Escape' && expanded) {
    event.preventDefault();
    closeChoices();
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (expanded && (key === 'Enter' || (!editable && key === ' '))) {
    event.preventDefault();
    const item = control.parentElement.querySelector('.highlight');
    if (item) choose(item);
    else closeChoices();
    return;
  }
  const typing = !editable && key.length === 1 && key !== ' ';
  if (!typing && !['ArrowDown', 'ArrowUp'].includes(key) && (editable || !['Home', 'End'].includes(key)))
    return;
  event.preventDefault();
  if (!expanded) openChoices(control);
  const items = [...control.parentElement.querySelectorAll('[role=option]:not([hidden])')];
  const index = items.findIndex((item) => item.classList.contains('highlight'));
  if (typing) {
    const prefix =
      event.timeStamp - Number(control.dataset.typedAt) < 700 ? control.dataset.prefix || '' : '';
    control.dataset.typedAt = event.timeStamp;
    control.dataset.prefix = prefix + key.toLowerCase();
    const match = items.find((item) =>
      item.firstElementChild.textContent.toLowerCase().startsWith(control.dataset.prefix),
    );
    if (match) highlightChoice(control, match);
    return;
  }
  const last = items.length - 1;
  let next = index;
  if (key === 'Home' || key === 'End') next = key === 'Home' ? 0 : last;
  else if (index < 0) next = key === 'ArrowDown' ? 0 : last;
  else if (expanded) next = Math.max(0, Math.min(last, index + (key === 'ArrowDown' ? 1 : -1)));
  highlightChoice(control, items[next]);
});
window.addEventListener('resize', positionChoices);
window.visualViewport?.addEventListener('resize', positionChoices);
document.addEventListener(
  'scroll',
  (event) => {
    if (event.target === document || event.target === dialog) positionChoices();
  },
  true,
);

function toggle(label, key, value) {
  return (
    '<label class="switch"><input type="checkbox" name="' +
    key +
    '" ' +
    (value ? 'checked' : '') +
    '><span></span>' +
    esc(label) +
    '</label>'
  );
}
const card = (title, body, desc = '') =>
  '<section class="card"><h2>' +
  title +
  '</h2>' +
  (desc ? '<p>' + esc(desc) + '</p>' : '') +
  '<div class="fields">' +
  body +
  '</div></section>';
const submit = (label) => '<button class="accent" type="submit">' + i('check', 16) + label + '</button>';
const saveBar = () =>
  '<div class="controls">' + button('Discard', 'discard') + submit('Save changes') + '</div>';
const form = (body) => '<form id="settings">' + body + saveBar() + '</form>';
const upload = (title, key, accept) =>
  '<label>' + title + '<input type="file" data-target="' + key + '" accept="' + accept + '"></label>';
function style() {
  return (
    head(
      'Visual style',
      'Set the look of your next video.',
      button('My styles', 'go:training', 'layers', 'accent'),
    ) +
    training.banner(data) +
    form(
      card(
        'Art direction',
        '<div class="swatches">' +
          styles
            .map(
              (v, n) =>
                '<button class="swatch ' +
                (s.style === v ? 'selected' : '') +
                '" type="button" data-do="preset:' +
                n +
                '"><span class="pattern p' +
                n +
                '"></span>' +
                esc(v) +
                '</button>',
            )
            .join('') +
          '</div>' +
          input('Style or custom direction', 'style', s.style, 'text', 'required') +
          input('Renderer', 'renderer', s.renderer, 'text', 'required') +
          input('Color palette', 'palette', s.palette, 'text', 'placeholder="Midnight blue, amber, ivory"') +
          input('Brand', 'brand', s.brand),
      ) +
        card(
          'Brand assets',
          input('Font path', 'font', s.font) +
            upload('Upload font', 'font', '.ttf,.otf') +
            input('Watermark path', 'watermark', s.watermark) +
            upload('Upload watermark', 'watermark', 'image/png') +
            input('Closing call to action', 'cta', s.cta),
          'Files stay in this studio. Uploads are stored locally when you save.',
        ),
    )
  );
}
const status = (name, val) => '<div class="stat"><span>' + esc(name) + '</span><b>' + esc(val) + '</b></div>';
function settings() {
  const h = data.health;
  return (
    head('Settings', 'Defaults apply to new projects. Existing projects keep their original settings.') +
    form(
      card(
        'Dashboard startup',
        toggle('Open the dashboard with $create-video', 'gui', s.gui),
        'Turn this off and save to stop this studio’s local server. You can reopen the dashboard from chat.',
      ) +
        card(
          'Video defaults',
          select(
            'Video language',
            'language',
            languageLabel(),
            ['Malay (Malaysia)', 'English', 'Indonesian', 'Spanish'],
            { editable: true },
          ) +
            select('Platform', 'platform', s.platform, platforms, { editable: true }) +
            input('Width in pixels', 'width', s.width, 'number', 'step=2 min=64 required') +
            input('Height in pixels', 'height', s.height, 'number', 'step=2 min=64 required') +
            input('Frame rate', 'fps', s.fps, 'number', 'min=1 max=120 required') +
            input(
              'Duration in seconds',
              'duration',
              s.duration === 'best' ? '' : s.duration,
              'number',
              'min=1 placeholder="Auto"',
            ),
        ) +
        card(
          'Production',
          select('Review mode', 'mode', s.mode, [
            ['ask', 'Ask every time'],
            ['approval', 'Approval'],
            ['persistence', 'Persistence'],
          ]) +
            input(
              'Credit limit per video',
              'creditLimit',
              s.creditLimit,
              'number',
              'min=0 placeholder="No limit set"',
            ),
          'Approval pauses for script and storyboard review. Persistence continues through export within your permissions.',
        ) +
        card(
          'Exports',
          input('Output folder inside the root', 'output', s.output, 'text', 'required') +
            select('Subtitles', 'subtitle', s.subtitle, [
              ['burn', 'Burn into video'],
              ['sidecar', 'Separate SRT'],
              ['off', 'Off'],
            ]) +
            ['saveSrt', 'saveWav', 'saveCover', 'saveCaption']
              .map((k, j) =>
                toggle(['Save subtitles', 'Save narration', 'Save cover image', 'Save caption'][j], k, s[k]),
              )
              .join(''),
        ),
    ) +
    card(
      'Local studio',
      '<div class="full">' +
        status('Root folder', data.root) +
        status('Folders', data.missing.length ? data.missing.join(', ') + ' missing' : 'All present') +
        status(
          'Render check',
          h.render.ok ? 'Passed · ' + h.render.ffmpeg.split(' Copyright')[0] : 'Runtime required',
        ) +
        status('Python', h.render.python || 'Unavailable') +
        status('SQLite', h.sqlite) +
        status('Node.js', h.node) +
        status('Git', h.git || 'Unavailable') +
        '<div class="controls">' +
        button('Switch studio', 'switch', 'folder') +
        button('Copy root', 'root', 'copy') +
        button('Repair folders', 'repair', 'folder') +
        button('Back up database', 'backup', 'download') +
        button('Stop dashboard', 'stop', 'close') +
        (!h.render.ok ? button('Install runtime', 'runtime', 'plus') : '') +
        '</div></div>',
      'Each studio has its own folder and database. Open this folder in your AI agent to create videos.',
    )
  );
}
function onlineLink(choice) {
  if (!choice) return 'Choose a supported online voice or use your own recording.';
  const language = choice.locale === 'ms-MY' ? 'Bahasa Melayu (Malaysia)' : choice.language;
  return `<a href="${esc(choice.url)}" target="_blank" rel="noopener noreferrer">Open ${esc(choice.speaker)} in Oropus</a> · ${esc(language)} · ${esc(choice.locale)}`;
}
function voice() {
  const saved = data.voices.find((v) => v.id === s.voice?.voice_id);
  const online = data.onlineVoices.find((v) => v.speaker === s.browserVoice);
  const options = data.onlineCatalog.map(({ speaker, locale, gender }) => [
    speaker,
    [speaker, locale === 'ms-MY' ? 'BM (Malaysia)' : 'English (US)', gender].join(' · '),
  ]);
  if (!online) options.unshift(['', 'No online voice for ' + s.language]);
  const source = card(
    'Narration source',
    select('Use for new videos', 'voiceSource', s.voiceSource, [
      ['auto', 'Auto · use saved voice if available'],
      ['browser', 'Online · Oropus in browser'],
      ['elevenlabs', 'ElevenLabs only'],
    ]) +
      select('Online voice & video language', 'browserVoice', s.browserVoice ?? '', options) +
      '<div class="full"><p id="online-link" aria-live="polite">' + onlineLink(online) + '</p>' +
      '<p>Your AI agent will ask before sending a script to Oropus for audio and subtitles.</p></div>',
    'Auto uses the online voice when no ElevenLabs voice is saved. Choosing an online voice sets the video language for new projects and keeps your saved ElevenLabs voice.',
  );
  return (
    head('Voice & audio', 'Choose the narrator and sound for new videos.') +
    form(
      source +
        card(
          'ElevenLabs',
          '<div class="full">' +
            status('Saved voice', s.voice?.name || 'Not selected') +
            status(
              'Last verified',
              saved?.verified
                ? new Date(saved.verified).toLocaleString('en-GB') + ' · ' + saved.via.toUpperCase()
                : 'Unverified',
            ) +
            '<div class="controls">' +
            button('Find voices', 'voices', 'search') +
            (s.voice
              ? button('Verify saved voice', 'verify', 'refresh') +
                (data.health.apiKeyPresent ? button('Check via API', 'api', 'refresh') : '')
              : '') +
            '</div></div>' +
            select('Saved voices', 'saved', s.voice?.voice_id || '', [
              ['', 'Manual selection'],
              ...data.voices.map((v) => [v.id, v.name]),
            ]) +
            input('Voice name', 'name', s.voice?.name) +
            input('Voice ID', 'voice_id', s.voice?.voice_id) +
            input('Model ID', 'model', s.model, 'text', 'placeholder="Provider default"'),
          'Voice search uses the ElevenLabs MCP connection. Verification checks access without generating audio.',
        ) +
        card(
          'Sound direction',
          input('Narration tone', 'tone', s.tone, 'text', 'required') +
            '<div></div>' +
            toggle('Background music', 'music', s.music) +
            toggle('Sound effects', 'sfx', s.sfx),
        ),
    )
  );
}
function characters() {
  return (
    head(
      'Characters',
      'Save reusable cast profiles and reference images.',
      button('New character', 'actor:', 'plus', 'accent'),
    ) +
    (data.actors.length
      ? '<div class="grid profiles">' +
        data.actors
          .map(
            (a) =>
              '<section class="card actor">' +
              (a.portrait
                ? '<a href="' + esc(a.portrait) + '" target="_blank" rel="noopener"><img alt="' +
                  esc(a.name) + ' reference" src="' + esc(a.portrait) + '"></a>'
                : '<div class="avatar">' + esc(a.name[0]) + '</div>') +
              '<small>Version ' +
              esc(a.version) +
              (a.id === s.character ? ' · Default' : '') +
              '</small><h2>' +
              esc(a.name) +
              '</h2><p>' +
              esc(a.appearance) +
              '</p><div class="controls">' +
              button('Use in prompt', 'cast:' + a.id, '', 'accent') +
              button('Edit', 'actor:' + a.id, 'edit') +
              button(a.id === s.character ? 'Remove default' : 'Set default', 'default:' + a.id) +
              '</div></section>',
          )
          .join('') +
        '</div>'
      : empty(
          'Your cast starts here',
          'Create a character to keep the same look across videos.',
          button('Create character', 'actor:', 'plus'),
        ))
  );
}
function actor(id, version) {
  const record = data.actors.find((a) => a.id === id);
  const a = record?.versions.find((v) => v.version === version) || record || {};
  modal(
    id ? 'Edit character' : 'New character',
    '<form id="actor" data-id="' +
      esc(id) +
      '"><div class="fields">' +
      input('Name', 'name', a.name, 'text', 'required') +
      (record
        ? select(
            'Load version',
            'version',
            a.version,
            record.versions.map((v) => [v.version, 'Version ' + v.version]),
          )
        : '<div></div>') +
      ['appearance', 'outfit', 'personality', 'movement', 'palette', 'notes']
        .map((k) => input(k[0].toUpperCase() + k.slice(1), k, a[k]))
        .join('') +
      upload('Reference image', 'reference', 'image/png,image/jpeg,image/webp') +
      toggle('Use as default', 'makeDefault', id === s.character) +
      '</div><p>Include an appearance or an image. ' +
      (record ? 'Saving creates a new version.' : '') +
      '</p><div class="controls">' +
      submit('Save character') +
      '</div></form>',
  );
}
function memory() {
  const items = data[tab],
    idea = tab === 'ideas';
  return (
    head(
      'Memory',
      'Preferences and ideas are private to this studio.',
      button('Export JSON', 'export', 'download'),
    ) +
    '<div class="row tools"><div class="tabs">' +
    button('Preferences · ' + data.preferences.length, 'tab:preferences', '', idea ? '' : 'picked') +
    button('Saved ideas · ' + data.ideas.length, 'tab:ideas', '', idea ? 'picked' : '') +
    '</div>' +
    button(idea ? 'Add idea' : 'Add preference', 'note:', 'plus', 'accent') +
    '</div>' +
    (items.length
      ? items
          .map(
            (x) =>
              '<div class="result"><div><strong>' +
              esc(x.text || x.topic) +
              '</strong><span>' +
              esc(x.angle || x.hook || date(x.updated)) +
              '</span></div>' +
              tiny('Edit', 'note:' + x.id, 'edit') +
              tiny('Forget', 'forget:' + x.id, 'trash') +
              '</div>',
          )
          .join('') +
        '<div class="controls">' +
        button('Reset ' + tab, 'reset', 'trash') +
        '</div>'
      : empty(
          idea ? 'No saved ideas' : 'No saved preferences',
          idea
            ? 'Keep topics and opening lines here for your next video.'
            : 'Add a preference for your AI agent to remember across projects.',
        ))
  );
}
function note(id) {
  const n = data[tab].find((x) => x.id === id) || {};
  modal(
    tab === 'ideas' ? 'Video idea' : 'Preference',
    '<form id="note" data-id="' +
      esc(id) +
      '">' +
      (tab === 'ideas'
        ? '<div class="fields">' +
          input('Topic', 'topic', n.topic, 'text', 'required') +
          input('Angle', 'angle', n.angle) +
          input('Hook', 'hook', n.hook) +
          input('Visual', 'visual', n.visual) +
          input('Source', 'source', n.source) +
          input('Source date', 'date', n.date) +
          input('Why this topic', 'reason', n.reason) +
          input('Seconds', 'seconds', n.seconds, 'number', 'min=1') +
          '</div>'
        : input(
            'What should your AI agent remember?',
            'text',
            n.text,
            'text',
            'required placeholder="Start with a question and skip greetings."',
          )) +
      '<div class="controls">' +
      submit('Save') +
      '</div></form>',
  );
}
async function load() {
  data = await api();
  s = data.settings;
  await attachments.restore(data);
  await training.prepare(data, route());
  if (dialog.open) {
    document.body.appendChild($('#toast'));
    dialog.close();
  }
  render();
}
let unmountEditor;
function render() {
  unmountEditor?.();
  unmountEditor = null;
  page = route();
  document.title = pages[page] + ' · AI Video Generator';
  if (data.setupRequired) {
    document.body.classList.add('setup');
    $('main').innerHTML = empty(
      'Set up your studio',
      'Create missing folders and a local SQLite database in ' + data.root,
      button('Set up this folder', 'repair', 'folder', 'accent') + button('Select another folder', 'switch'),
    );
    return;
  }
  document.body.classList.remove('setup');
  document.body.dataset.page = page;
  frame();
  if (page === 'editor') {
    const [, slug, key] = location.hash.split('/');
    const project = data.projects.find((p) => p.slug === slug);
    const movie = project?.files.find((a) => a.key && a.key === key);
    if (!movie) {
      $('main').innerHTML = empty(
        'Export unavailable',
        'Choose an available video from this studio.',
        button('Project history', 'go:history', 'folder'),
      );
      return;
    }
    unmountEditor = mountEditor($('main'), {
      project,
      movie,
      root: data.root,
      api,
      esc,
      copy,
      toast,
      files: () => detail(project, movie),
    });
    return;
  }
  $('main').innerHTML = {
    overview,
    history,
    style,
    settings,
    voice,
    characters,
    memory,
    training: training.view,
  }[page]();
  if (page === 'overview') attachments.bind(data);
  if (page === 'history') applyFilter();
}
function search() {
  modal(
    'Search projects',
    '<input type="search" placeholder="Search by title" aria-label="Search by title" id="query"><div id="results"></div>',
  );
  $('#query').focus();
  $('#query').oninput = () => {
    $('#results').innerHTML =
      data.projects
        .filter((p) => p.topic.toLowerCase().includes($('#query').value.toLowerCase()))
        .map(result)
        .join('') || '<p>No matches</p>';
  };
  $('#query').oninput();
}
async function copy(text, message = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    modal(
      'Copy manually',
      `<label>Clipboard access is unavailable. Select and copy the text below.
      <textarea readonly rows="5">${esc(text)}</textarea></label>`,
    );
    $('dialog textarea').select();
  }
}
function setVoice(v) {
  for (const k of ['name', 'voice_id']) $('#settings').elements[k].value = v?.[k] || '';
}
function confirmAction(title, body, op) {
  modal(
    title,
    '<p>' +
      esc(body) +
      '</p><div class="controls">' +
      button('Cancel', 'close') +
      button('Confirm', op, '', 'danger') +
      '</div>',
  );
}
function patch(changes) {
  return api({ action: 'settings', patch: changes, revision: data.revision });
}
function showStopped(message) {
  dialog.close();
  document.body.classList.add('setup');
  $('main').innerHTML = empty('Dashboard stopped', message);
}
async function act(action) {
  const [op, id] = action.split(':');
  const p = data.projects?.find((p) => p.slug === id);
  let success = 'Saved';
  switch (op) {
    case 'go':
      location.hash = id;
      return;
    case 'toggle':
      return modal('Studio menu', navigation(true) + button('Chat commands', 'help', 'chat', 'plain'));
    case 'close':
      dialog.close();
      return;
    case 'help':
      modal(
        'Create with your AI agent',
        '<p>Open this studio folder in your AI agent. Copy a prompt below and paste it into the chat to start or resume a video.</p>' +
          [
            '$create-video',
            '$create-video cli',
            '$create-video update',
            '$create-video list my styles',
            '$create-video create style from my reference clip',
            '$create-video settings gui off',
            '$create-video Find topics trending in Malaysia this week',
            '$create-video Why do stars twinkle? 30 seconds, Approval',
            '$create-video Resume my latest project',
          ]
            .map(
              (v, n) =>
                '<button class="result" data-do="example:' +
                n +
                '"><div>' +
                esc(v) +
                '</div>' +
                i('copy', 16) +
                '</button>',
            )
            .join(''),
      );
      return;
    case 'example':
      return copy($$('dialog .result')[id].textContent);
    case 'search':
      return search();
    case 'refresh':
      await api({ action: 'check' });
      success = 'Studio refreshed';
      break;
    case 'discard':
      return load();
    case 'repair':
      await api({ action: 'setup' });
      success = 'Studio folders ready';
      break;
    case 'runtime':
      toast('Installing Python dependencies…');
      await api({ action: 'runtime' });
      success = 'Runtime installed';
      break;
    case 'stop':
      return confirmAction(
        'Stop this dashboard?',
        'Other tabs connected to this studio will disconnect. Saved files and settings will stay on this computer.',
        'stopNow',
      );
    case 'stopNow':
      await api({ action: 'stop' });
      return showStopped('Send $create-video start to your AI agent to reopen the dashboard.');
    case 'switch':
      return modal(
        'Switch studio',
        '<form id="switch">' +
          input('Absolute folder path', 'root', '', 'text', 'required') +
          '<p>Open only trusted folders. The studio can run local Python tools. A new folder will ask for setup. Use the same folder with your AI agent.</p><div class="controls">' +
          submit('Open trusted folder') +
          '</div></form>',
      );
    case 'root':
      return copy(data.root);
    case 'backup':
    case 'export': {
      const d = await api({ action: op });
      modal('Saved locally', '<p>' + esc(data.root + '/' + (d.backup || d.file)) + '</p>');
      return;
    }
    case 'folder':
    case 'reveal': {
      const cut = p?.files.find((file) => file.key && editorLink(p, file) === location.hash);
      await api({ action: 'reveal', folder: cut?.folder ?? p?.folder });
      return;
    }
    case 'show-attachments':
      return api({ action: op, slug: p.slug });
    case 'project': {
      const movie = movieFor(p);
      if (!movie) return detail(p);
      dialog.close();
      location.hash = editorLink(p, movie);
      return;
    }
    case 'prompt':
      return copy(
        '$create-video ' + (p.stage === 'exported' ? 'Make a new version of ' : 'Resume ') + p.slug,
      );
    case 'filter':
      filter = id;
      $$('.tabs button').forEach((el) => el.classList.toggle('picked', el.dataset.do === action));
      return applyFilter();
    case 'preset':
      $('input[name=style]').value = styles[id];
      $$('.swatch').forEach((el, j) => el.classList.toggle('selected', j === Number(id)));
      return;
    case 'tab':
      tab = id;
      return render();
    case 'note':
      return note(id);
    case 'forget':
      return confirmAction(
        'Forget this item?',
        data[tab].find((v) => v.id === id).text || data[tab].find((v) => v.id === id).topic,
        'remove:' + id,
      );
    case 'reset':
      return confirmAction(
        'Reset ' + tab + '?',
        'Back up the database and remove all ' + data[tab].length + ' items in this category.',
        'remove:',
      );
    case 'remove':
      await api({ action: 'memory', op: id ? 'forget' : 'reset', table: tab, id, confirm: tab });
      success = 'Memory updated';
      break;
    case 'actor':
      return actor(id);
    case 'cast':
      draft.character = id;
      attachments.changed();
      location.hash = 'overview';
      return;
    case 'default':
      await patch({ character: s.character === id ? null : id });
      break;
    case 'verify':
    case 'api': {
      toast('Checking ElevenLabs access…');
      const res = await api({ action: 'verify', api: op === 'api' });
      toast('Verified ' + voiceName(s.voice.name));
      data.voices = (await api()).voices;
      const stat = $('#settings .card:nth-child(2) .stat:nth-child(2) b');
      if (stat)
        stat.textContent =
          new Date(res.at || Date.now()).toLocaleString('en-GB') + ' · ' + (op === 'api' ? 'API' : 'MCP');
      return;
    }
    case 'voices':
      modal(
        'Find an ElevenLabs voice',
        '<form id="lookup"><div class="row"><input aria-label="Voice name or style" name="term" required placeholder="Search by name or style">' +
          submit('Search') +
          '</div></form><div id="matches"></div>',
      );
      return;
    case 'pick':
      setVoice(searchResults[id]);
      setChoice($('#settings').elements.saved, '');
      dialog.close();
      return;
    default:
      return;
  }
  await load();
  toast(success);
}
async function uploadFile(el) {
  const f = el.files[0];
  if (!f) return;
  if (f.size > 8 * 1024 * 1024) throw Error('Select a file up to 8 MB.');
  const data = await new Promise((ok, no) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result.split(',')[1]);
    reader.onerror = no;
    reader.readAsDataURL(f);
  });
  return (await api({ action: 'upload', ext: f.name.slice(f.name.lastIndexOf('.')), data })).file;
}
async function send(form) {
  if (form.matches('[data-training-form]')) return training.submit(form);
  const v = Object.fromEntries([...new FormData(form)].map(([k, x]) => [k, x.trim()]));
  for (const box of form.querySelectorAll('[type=checkbox]')) v[box.name] = box.checked;
  const id = form.dataset.id;
  if (form.id === 'compose') {
    const character = characterPrompt(v.character);
    const references = await attachments.prompt();
    if (!v.topic && !references) {
      form.elements.topic.focus();
      throw Error('Enter a topic for your video.');
    }
    const online = data.onlineCatalog.find((item) => item.voice.voice_id === v.narrator);
    const voice = online?.voice.name ?? narrators().get(v.narrator);
    return copy(
      [
        v.topic
          ? '$create-video Create a video about ' + v.topic
          : '$create-video Review my attachments and ask me for the video topic before starting.',
        v.style.startsWith('saved:')
          ? 'Use saved style [' + v.style.slice(6) + ']'
          : 'Visual style: ' + v.style,
        'Platform: ' + v.platform,
        'Language: ' + (online?.language ?? languageLabel()),
        v.narrator && voice ? 'Narrator: ' + voice : '',
        character,
        references,
      ]
        .filter(Boolean)
        .join('\n'),
      'Prompt copied. Paste it into your AI agent’s chat.',
    );
  }
  if (form.id === 'switch') {
    const next = await api({ action: 'switch', trusted: true, root: v.root });
    location.href = next.url;
    return;
  }
  if (form.id === 'lookup') {
    $('#matches').textContent = 'Searching ElevenLabs…';
    searchResults = await api({ action: 'search', search: v.term });
    if ($('#matches'))
      $('#matches').innerHTML =
        searchResults
          .map(
            (x, j) =>
              '<button class="result" data-do="pick:' +
              j +
              '"><div>' +
              esc(x.name) +
              '<span>' +
              esc(x.voice_id) +
              '</span></div>' +
              i('plus') +
              '</button>',
          )
          .join('') || '<p>No matches</p>';
    return;
  }
  if (form.id === 'note')
    await api({
      action: 'memory',
      op: 'save',
      id,
      table: tab,
      value: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '')),
    });
  if (form.id === 'actor') {
    const a = data.actors.find((a) => a.id === id)?.versions.find((x) => x.version === Number(v.version));
    const file = await uploadFile(form.querySelector('[type=file]'));
    if (!file && !a?.references.length && !v.appearance) throw Error('Add a description or reference image.');
    await api({
      action: 'actor',
      actor: { ...v, id: id || undefined, references: file ? [file] : a?.references || [] },
    });
    if (!v.makeDefault && s.character === id) await patch({ character: null });
  }
  if (form.id === 'settings') {
    if (page === 'settings') {
      if (v.gui === s.gui) delete v.gui;
      if (v.language === languageLabel()) delete v.language;
      for (const k of ['width', 'height', 'fps']) v[k] = Number(v[k]);
      v.duration = v.duration ? Number(v.duration) : 'best';
      v.creditLimit = v.creditLimit ? Number(v.creditLimit) : null;
      if (v.subtitle === 'sidecar') v.saveSrt = true;
      if (v.subtitle === 'off') v.saveSrt = false;
    }
    if (page === 'voice') {
      const online = data.onlineCatalog.find((item) => item.speaker === v.browserVoice);
      if (online && online.speaker !== s.browserVoice) v.language = online.language;
      if (!online) delete v.browserVoice;
      if (!!v.name !== !!v.voice_id) throw Error('Enter both a name and voice ID.');
      v.voice = v.name ? { name: v.name, voice_id: v.voice_id } : null;
      delete v.name;
      delete v.voice_id;
      delete v.saved;
      v.model = v.model || null;
    }
    if (page === 'style') {
      if (v.style !== s.style) {
        v.styleRef = null;
        delete draft.style;
      }
      for (const el of form.querySelectorAll('[type=file]'))
        if (el.files.length) v[el.dataset.target] = await uploadFile(el);
    }
    await patch(v);
    const changedVoice =
      page === 'voice' && (v.voiceSource !== s.voiceSource || v.voice?.voice_id !== s.voice?.voice_id);
    if (v.language || changedVoice) delete draft.narrator;
    if (v.gui === false)
      return showStopped(
        'Settings saved. Use $create-video for chat or $create-video start to reopen the dashboard.',
      );
  }
  await load();
  toast('Changes saved');
}
async function perform(work) {
  if (busy) return;
  busy = true;
  document.body.setAttribute('aria-busy', 'true');
  try {
    await work();
  } catch (err) {
    if ($('#matches')) $('#matches').textContent = 'Check your ElevenLabs MCP connection.';
    toast(err.message, true);
  } finally {
    busy = false;
    document.body.removeAttribute('aria-busy');
    if (data && page !== route()) render();
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]');
  if (el) {
    if (['toggle', 'close'].includes(el.dataset.do)) act(el.dataset.do);
    else perform(() => act(el.dataset.do));
  }
  if (e.target.closest('dialog nav a')) dialog.close();
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  perform(() => send(e.target));
});
document.addEventListener('change', (e) => {
  if (e.target.form?.id === 'compose') {
    if (!e.target.name) return;
    if (e.target.name === 'character' && e.target.value === '@manage') {
      location.hash = 'characters';
      return;
    }
    if (e.target.name === 'style') {
      if (e.target.value === 'my-styles') {
        location.hash = 'training';
        return;
      }
      const label = $('.style-summary');
      label.textContent = styleSummary(data, e.target.value);
      label.hidden = !label.textContent;
    }
    draft[e.target.name] = e.target.value;
    attachments.changed();
    return;
  }
  if (e.target.closest('.training')) return;
  if (e.target.name === 'browserVoice') {
    const choice = data.onlineCatalog.find((item) => item.speaker === e.target.value);
    if (choice) setChoice(e.target.form.elements.voiceSource, 'browser');
    $('#online-link').innerHTML = onlineLink(choice);
  }
  if (e.target.name === 'version') {
    actor($('#actor').dataset.id, Number(e.target.value));
    $('#pick-version').focus({ preventScroll: true });
  }
  if (e.target.name === 'saved') {
    const a = data.voices.find((x) => x.id === e.target.value);
    setVoice(a ? { name: a.name, voice_id: a.id } : null);
  }
  if (e.target.name === 'saveSrt' && e.target.checked && $('#settings').elements.subtitle.value === 'off')
    setChoice($('#settings').elements.subtitle, 'sidecar');
  if (
    e.target.name === 'saveSrt' &&
    !e.target.checked &&
    $('#settings').elements.subtitle.value === 'sidecar'
  )
    setChoice($('#settings').elements.subtitle, 'off');
  if (e.target.name === 'subtitle') $('#settings').elements.saveSrt.checked = e.target.value !== 'off';
  if (e.target.name === 'platform') {
    const landscape = e.target.value.includes('16:9');
    if (landscape || e.target.value.includes('9:16')) {
      const f = $('#settings').elements;
      const dims = [+f.width.value, +f.height.value].sort((a, b) => a - b);
      [f.width.value, f.height.value] = landscape ? dims.reverse() : dims;
    }
  }
});
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !data?.setupRequired) {
    e.preventDefault();
    search();
  }
});
// Older browsers send backdrop clicks to the dialog, just like clicks on its padding.
if (!('closedBy' in dialog)) {
  const outside = (e) => {
    const { left, top, right, bottom } = dialog.getBoundingClientRect();
    return (
      e.target === dialog && (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom)
    );
  };
  let backdrop;
  dialog.addEventListener('pointerdown', (e) => {
    backdrop = outside(e);
  });
  dialog.addEventListener('click', (e) => {
    if (backdrop && outside(e)) dialog.close();
    backdrop = false;
  });
}
dialog.addEventListener('close', () => {
  if (!dialog.open) {
    document.body.appendChild($('#toast'));
    dialog.innerHTML = '';
  }
});
window.addEventListener('hashchange', () => {
  if (dialog.open) {
    document.body.appendChild($('#toast'));
    dialog.close();
  }
  window.scrollTo(0, 0);
  perform(load);
});
load().catch((e) => {
  $('main').textContent = 'Studio unavailable. ' + e.message;
});
