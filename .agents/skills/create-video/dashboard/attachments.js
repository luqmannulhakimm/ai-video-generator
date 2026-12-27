import { icon } from './icons.js';

const size = (bytes) =>
  bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.ceil(bytes / 1024) + ' KB';

export function createAttachments({ api, draft, esc, modal, toast, perform }) {
  let storageKey, batch, copied, uploading = '';
  let items = [];
  const names = () => items.map((item) => item.name);
  const panel = () => document.querySelector('#compose-files');
  const selection = () => ({ batch, names: names() });

  function persist() {
    try {
      if (!items.length) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify({ ...selection(), copied, draft }));
    } catch {
      toast('Files saved locally. This browser could not remember your draft.', true);
    }
  }

  function changed() {
    copied = undefined;
    if (items.length) persist();
  }

  async function restore(data) {
    if (data.setupRequired) return;
    const started = (id) => id && data.projects.some((project) => project.attachmentId === id);
    if (storageKey) {
      if (started(copied)) {
        items = [];
        batch = copied = undefined;
        for (const key of Object.keys(draft)) delete draft[key];
        persist();
      }
      return;
    }
    storageKey = 'video-prompt:' + data.root;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (!saved) return;
      if (started(saved.copied)) {
        localStorage.removeItem(storageKey);
        return;
      }
      items = await api({ action: 'draft-files', batch: saved.batch, names: saved.names });
      batch = saved.batch;
      copied = saved.copied;
      for (const key of ['topic', 'style', 'platform', 'narrator', 'character'])
        if (typeof saved.draft?.[key] === 'string') draft[key] = saved.draft[key];
    } catch {
      toast('Could not reopen the attachments. Check your local files before copying.', true);
    }
  }

  function preview(item, large = false) {
    const src = esc(item.url);
    if (!item.missing && /\.(png|jpe?g|webp|gif|avif)$/i.test(item.name))
      return `<img src="${src}" alt="">`;
    if (!item.missing && /\.(mov|mp4|webm|m4v)$/i.test(item.name))
      return `<video src="${src}#t=0.1" playsinline preload="metadata" ${large ? 'controls' : 'muted'}></video>`;
    if (!item.missing && large && /\.(mp3|m4a|wav)$/i.test(item.name))
      return `<audio src="${src}" controls></audio>`;
    return large ? '' : icon('attach', 19);
  }

  function draw() {
    const el = panel();
    if (!el) return;
    const form = el.closest('form');
    const locked = uploading ? 'disabled' : '';
    form.elements.topic.required = !items.length;
    form.querySelector('[type=submit]').disabled = !!uploading || items.some((a) => a.missing);
    el.innerHTML = `
      <div class="attach-row">
        <button type="button" class="add-files" ${locked} data-file="pick" title="Images, videos, audio or documents · Up to 10 files, 256 MB each">
          ${icon('attach', 18)}Attach files
        </button>
        <span role="status">${uploading ? esc(uploading) : items.length ? items.length + ' / 10' : 'or drop files here'}</span>
        ${items.length ? `<button type="button" data-file="folder">${icon('folder', 16)}Open folder</button>` : ''}
      </div>
      ${items.length ? `<div class="attach-grid">${items.map((item, index) => `
        <div class="attach-chip">
          <button type="button" data-preview="${index}" title="${esc(item.name)}" ${item.missing ? 'disabled' : ''}>
            <span class="attach-thumb">${preview(item)}</span>
            <span><b>${esc(item.name)}</b><span>${item.missing ? 'Missing · remove and reattach' : size(item.bytes)}</span></span>
          </button>
          <button type="button" data-remove="${index}" aria-label="Remove ${esc(item.name)}" ${locked}>${icon('close', 16)}</button>
        </div>`).join('')}</div>` : ''}`;
  }

  async function upload(files, data) {
    if (!files.length || uploading) return;
    if (items.length + files.length > 10) return toast('Attach up to 10 files per prompt.', true);
    try {
      for (const file of files) {
        if (!file.size || file.size > data.attachmentLimit) throw Error('Choose a non-empty file up to 256 MB.');
        uploading = 'Saving ' + file.name + '…';
        draw();
        const response = await fetch('/api/project-attachment', {
          method: 'POST',
          headers: {
            'X-Studio': '1',
            'Content-Type': 'application/octet-stream',
            'X-Attachment': encodeURIComponent(JSON.stringify({ batch, name: file.name })),
          },
          body: file,
        });
        const item = await response.json();
        if (!response.ok) throw Error(item.error);
        batch = item.batch;
        items.push(item);
        changed();
      }
    } finally {
      uploading = '';
      draw();
    }
  }

  function bind(data) {
    const el = panel();
    const form = el.closest('form');
    const picker = form.querySelector('#pick-files');
    picker.accept = data.attachmentTypes.join(',');
    const attach = (files) => perform(() => upload([...files], data));
    picker.onchange = () => {
      attach(picker.files);
      picker.value = '';
    };
    form.onpaste = (event) => {
      if (!event.clipboardData.files.length) return;
      event.preventDefault();
      attach(event.clipboardData.files);
    };
    form.ondragover = (event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      form.classList.add('dropping');
    };
    form.ondragleave = (event) => {
      if (!form.contains(event.relatedTarget)) form.classList.remove('dropping');
    };
    form.ondrop = (event) => {
      form.classList.remove('dropping');
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      attach(event.dataTransfer.files);
    };
    el.onclick = (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      const { file, remove, preview: index } = button.dataset;
      if (file === 'pick') return picker.click();
      if (file === 'folder') return perform(() => api({ action: 'show-attachments', batch }));
      if (remove != null) {
        items.splice(Number(remove), 1);
        if (!items.length) batch = undefined;
        copied = undefined;
        persist();
        draw();
        el.querySelector('[data-file=pick]').focus();
        return;
      }
      const item = items[index];
      modal(item.name, `<div class="attach-preview">${preview(item, true)}
        <a class="file" href="${esc(item.url)}" download="${esc(item.name)}">${icon('download', 16)}Download · ${size(item.bytes)}</a>
        </div>`);
    };
    draw();
  }

  async function prompt() {
    if (uploading) throw Error('Wait for attachments to finish saving.');
    if (!items.length) return '';
    const before = JSON.stringify([selection(), draft]);
    const request = await api({ action: 'save-attachments', ...selection() });
    if (before === JSON.stringify([selection(), draft])) {
      copied = request.id;
      persist();
    }
    return request.prompt;
  }

  function details(project) {
    if (!project.attachments?.length) return '';
    return `<div class="project-attachments">
      <div class="row"><h3>Attachments</h3>
        <button type="button" data-do="show-attachments:${esc(project.slug)}">${icon('folder', 16)}Open folder</button></div>
      ${project.attachments.map(({ name, missing, bytes, url }) =>
        missing ? `<p>${esc(name)} · Missing</p>` :
          `<a class="file" href="${esc(url)}" download="${esc(name)}">${icon('download', 16)}<span>${esc(name)}</span><b>${size(bytes)}</b></a>`,
      ).join('')}
    </div>`;
  }

  return { bind, restore, changed, prompt, details };
}
