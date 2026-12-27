import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const installer = fileURLToPath(new URL('../install.mjs', import.meta.url));

async function studio(t) {
  const tmp = fs.mkdtempSync(join(tmpdir(), 'prompt-files-'));
  const root = join(tmp, 'Studio');
  const dest = join(tmp, 'skill');
  let server;
  t.after(async () => {
    if (server && server.exitCode == null && server.signalCode == null) {
      const stopped = once(server, 'exit');
      server.kill();
      await stopped;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  execFileSync(process.execPath, [installer, '--root', root, '--dest', dest]);
  const cli = (command, input) =>
    JSON.parse(execFileSync(process.execPath, [
      join(dest, 'scripts/studio.mjs'), ...command.split(' '), '--root', root,
      ...(input ? ['--input', '-'] : []),
    ], { input: JSON.stringify(input), stdio: 'pipe' }));
  server = spawn(process.execPath, [join(dest, 'scripts/dashboard.mjs'), '--root', root, '--port', '0']);
  const url = String((await once(server.stdout, 'data'))[0]).trim();
  const headers = { 'X-Studio': '1', Origin: new URL(url).origin };
  const state = async () => (await fetch(url + 'api/state', { headers })).json();
  const post = (body) => fetch(url + 'api/action', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const upload = (name, batch, body, extra) => fetch(url + 'api/project-attachment', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/octet-stream',
      'X-Attachment': encodeURIComponent(JSON.stringify({ name, batch })),
      ...extra,
    },
    body,
  });
  return { root, url, state, post, upload, cli };
}

test('prompt attachments survive project creation, duplicate names and later draft edits', async (t) => {
  const { root, url, state, post, upload, cli } = await studio(t);
  assert.equal((await upload('file.jpg', undefined, 'test', { Origin: 'https://example.org' })).status, 403);
  assert.equal((await upload('file.jpg', undefined, 'test', { 'X-Studio': '' })).status, 404);
  for (const name of ['../bad.png', 'Bad\\name.png', 'go.js', 'a/b.mp4', '.env.txt'])
    assert.equal((await upload(name, undefined, 'bad')).status, 400);
  assert.equal((await upload('ok.mp4', '../', 'bad')).status, 400);
  assert.equal((await upload('empty.mov', undefined, '')).status, 400);
  const first = await (await upload('Gambar kucing.png', undefined, 'cat')).json();
  const { batch } = first;
  const second = await (await upload(first.name, batch, 'cat 2')).json();
  assert.equal(second.name, 'Gambar kucing (2).png');
  const video = await (await upload('Klip.MOV', batch, 'movie')).json();
  const pdf = await (await upload('Rujukan.pdf', batch, 'PDF')).json();
  const request = { action: 'save-attachments', batch, names: [first.name, second.name, video.name, pdf.name] };
  const { id, prompt } = await (await post(request)).json();
  assert.match(prompt, /studio attachments [a-f0-9]{16}/);
  assert.ok(prompt.includes(root) && prompt.includes(video.name) && prompt.includes('"attachmentId":"' + id + '"'));
  assert.equal((await state()).projects.length, 0);
  assert.equal((await (await post(request)).json()).id, id);
  assert.equal((await post({ ...request, names: [first.name, first.name] })).status, 400);
  assert.equal((await post({ ...request, names: ['../Klip.MOV'] })).status, 400);
  assert.equal((await post({ ...request, names: Array(11).fill(first.name) })).status, 400);
  if (process.platform !== 'win32') {
    fs.symlinkSync(join(root, '.create-video/studio.sqlite'), join(root, 'studio/attachments', batch, 'bad.txt'));
    assert.equal((await post({ ...request, names: ['bad.txt'] })).status, 400);
  }
  const other = await (await post({ ...request, names: [second.name] })).json();
  assert.notEqual(other.id, id);
  const references = cli('attachments ' + id);
  assert.equal(references.length, 4);
  const input = { topic: 'Kucing', seconds: 2, mode: 'approval', attachmentId: id };
  const project = cli('start', input);
  assert.deepEqual(project.brief.attachments.map((a) => a.name), request.names);
  assert.deepEqual(cli('project ' + project.slug).attachments, project.brief.attachments);
  for (const [index, item] of project.brief.attachments.entries()) {
    assert.equal(item.file, project.folder + '/attachments/' + request.names[index]);
    assert.equal(fs.readFileSync(join(root, item.file), 'utf8'), ['cat', 'cat 2', 'movie', 'PDF'][index]);
  }
  const [p] = (await state()).projects;
  assert.equal(p.files.length, 0);
  assert.equal(p.attachmentId, id);
  assert.deepEqual(p.attachments.map((a) => a.name), request.names);
  assert.equal(await (await fetch(new URL(p.attachments[2].url, url))).text(), 'movie');
  fs.writeFileSync(join(root, references[0].file), 'new');
  assert.throws(() => cli('attachments ' + id), /Attachment changed/);
  assert.throws(() => cli('start', input), /Attachment changed/);
  assert.equal((await state()).projects.length, 1);
  assert.equal(fs.readFileSync(join(root, project.brief.attachments[0].file), 'utf8'), 'cat');
  assert.equal(cli('start', { ...input, attachmentId: other.id }).brief.attachments.length, 1);
  fs.unlinkSync(join(root, references[1].file));
  assert.throws(() => cli('start', { ...input, attachmentId: other.id }), /Reattach/);
  assert.equal((await post({ action: 'show-attachments', slug: '../outside' })).status, 400);
});

test('attach, restore and copy references in the composer, then reopen project files', {
  skip: process.env.STUDIO_BROWSER_TESTS !== '1',
}, async (t) => {
  const { cli, url } = await studio(t);
  cli('characters save', { name: 'Bang Tap', appearance: 'Malayan tapir' });
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 772, height: 810 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    navigator.clipboard.writeText = async (text) => { window.promptText = text; };
  });
  await page.goto(url);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), button('Attach files').click()]);
  assert.ok(picker.isMultiple());
  await picker.setFiles([
    { name: 'Logo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScLAVwAAAABJRU5ErkJggg==', 'base64') },
    { name: 'Brief.pdf', mimeType: 'application/pdf', buffer: Buffer.from('pdf') },
  ]);
  await button('Remove Brief.pdf').waitFor();
  await button('Remove Brief.pdf').click();
  await button('Copy prompt').click();
  await page.waitForFunction(() => window.promptText?.includes('Logo.png'));
  assert.match(await page.evaluate(() => window.promptText), /ask me for the video topic/);
  const topic = page.locator('#compose textarea');
  await topic.fill('Pantai Malaysia');
  await page.getByRole('combobox', { name: 'Character' }).click();
  await page.getByRole('option', { name: 'Bang Tap · v1' }).click();
  for (const [event, name] of [['paste', 'Foto.jpg'], ['drop', 'Pantai.mp4']]) {
    await topic.evaluate((field, { event, name }) => {
      const files = new DataTransfer();
      files.items.add(new File(['example'], name));
      field.dispatchEvent(event === 'paste'
        ? new ClipboardEvent('paste', { clipboardData: files, bubbles: true })
        : new DragEvent('drop', { dataTransfer: files, bubbles: true }));
    }, { event, name });
    await button('Remove ' + name).waitFor();
  }
  await page.reload();
  await button('Remove Logo.png').waitFor();
  assert.equal(await topic.inputValue(), 'Pantai Malaysia');
  assert.equal(await page.locator('.attach-chip').count(), 3);
  await page.locator('[data-preview="0"]').click();
  await page.locator('dialog img').waitFor();
  await button('Close').click();
  await page.setViewportSize({ width: 375, height: 780 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button('Copy prompt').click();
  await page.waitForFunction(() => window.promptText);
  const prompt = await page.evaluate(() => window.promptText);
  assert.match(prompt, /Use saved character \[bang-tap@1\] Bang Tap/);
  assert.ok(prompt.includes('Logo.png') && prompt.includes('Pantai.mp4') && !prompt.includes('Brief.pdf'));
  const attachmentId = /"attachmentId":"([a-f0-9]+)"/.exec(prompt)[1];
  cli('start', { topic: 'Pantai Malaysia', seconds: 5, mode: 'approval', attachmentId });
  await page.reload();
  await button('Attach files').waitFor();
  assert.equal(await page.locator('.attach-chip').count(), 0);
  await page.locator('[data-do="project:pantai-malaysia"]').click();
  await page.getByRole('heading', { name: 'Attachments' }).waitFor();
  assert.equal(await page.locator('dialog .project-attachments a').count(), 3);
  assert.ok(await button('Open folder').isVisible());
  assert.deepEqual(errors, []);
});
