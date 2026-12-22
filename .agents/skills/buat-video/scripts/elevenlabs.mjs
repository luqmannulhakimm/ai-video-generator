// Optional bridge for Codex installations where the chat can't see the MCP tools.
// Only ephemeral MCP transport, no model turn, no account secrets in the studio.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { check, field, voice } from './workspace.mjs';
import { begin } from './narration.mjs';

async function withMcp(work) {
  const proc = spawn('codex', ['app-server', '--listen', 'stdio://'], {
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
  });
  const lines = createInterface({ input: proc.stdout });
  const incoming = lines[Symbol.asyncIterator]();
  let id = 0,
    failure;
  proc.on('error', (e) => {
    failure = e;
    lines.close();
  });
  proc.stdin.on('error', (e) => {
    failure = e;
  });
  const send = (data) => proc.stdin.write(JSON.stringify(data) + '\n');
  const timer = setTimeout(() => {
    failure = Error('Masa sambungan MCP tamat.');
    proc.kill();
  }, 90000);
  async function call(method, params) {
    const expected = ++id;
    send({ method, id: expected, params });
    for (;;) {
      const line = await incoming.next();
      if (line.done) throw failure || Error('Codex MCP tidak dapat dihubungi.');
      const msg = JSON.parse(line.value);
      if (msg.method && msg.id != null) throw Error('Lengkapkan permintaan MCP melalui aplikasi Codex.');
      if (msg.id !== expected) continue;
      check(!msg.error, msg.error?.message || 'Ralat Codex MCP.');
      return msg.result;
    }
  }
  try {
    await call('initialize', {
      clientInfo: { name: 'buat-video', version: '2.0' },
      capabilities: { experimentalApi: true },
    });
    send({ method: 'initialized' });
    const { thread } = await call('thread/start', { cwd: process.cwd(), ephemeral: true });
    const server = 'elevenlabs',
      threadId = thread.id;
    const list = await call('mcpServerStatus/list', {
      threadId,
      serverName: server,
      detail: 'toolsAndAuthOnly',
    });
    const tools = list.data.find((s) => s.name === server)?.tools ?? {};
    const invoke = async (tool, args) => {
      check(tools[tool], 'Tiada ' + tool + '. Semak MCP ElevenLabs atau gunakan sambungan aplikasi.');
      const res = await call('mcpServer/tool/call', { threadId, server, tool, arguments: args });
      check(!res.isError, 'ElevenLabs gagal. Semak akses atau status permintaan.');
      if (res.structuredContent) return res.structuredContent;
      const text = res.content?.find((c) => c.type === 'text')?.text;
      try {
        return JSON.parse(text);
      } catch {
        return { text };
      }
    };
    return await work(invoke, tools);
  } finally {
    clearTimeout(timer);
    lines.close();
    proc.stdin.end();
    proc.kill();
  }
}

export async function searchVoices(search, selected = null) {
  return withMcp(async (invoke) => {
    const result = await invoke('creative_list_voices', { search: field(search, 'search') });
    const voices = new Map();
    function collect(row) {
      if (!row || typeof row !== 'object') return;
      if (row.voice_id && row.name) voices.set(row.voice_id, voice(row));
      for (const v of Object.values(row)) collect(v);
    }
    collect(result);
    if (selected) {
      const existing = voices.get(selected.voice_id);
      check(existing, 'ID suara tiada dalam hasil ElevenLabs. Semak melalui aplikasi.');
      return existing;
    }
    return [...voices.values()];
  });
}

export async function mcpSpeech(ctx, action, estimate) {
  const { config, mediaDir, w, script, id, store } = ctx;
  check(!config.voice.voice_id.startsWith('local_'), 'Gunakan attach untuk rakaman tempatan.');
  const file = mediaDir + '/flow-' + id + '.json';
  return withMcp(async (invoke, tools) => {
    if (action === 'mcp-status') {
      const { flow_id, session_ids } = w.json(file);
      return invoke('creative_get_flow_run_status', { flow_id, session_ids });
    }
    const tool = 'creative_generate_speech';
    check(tools[tool]?.inputSchema?.properties?.estimate_only, 'Semak sokongan anggaran dengan aplikasi.');
    const args = {
      voice_id: config.voice.voice_id,
      prompt: script,
      ...(config.model ? { model_id: config.model } : {}),
    };
    if (action === 'mcp-estimate') return invoke(tool, { ...args, estimate_only: true });
    check(!w.has(file), 'Aliran sudah wujud. Gunakan mcp-status.');
    begin(ctx, estimate);
    const result = await invoke(tool, args);
    if (result.flow_id && Array.isArray(result.session_ids)) {
      const summary = { flow_id: result.flow_id, session_ids: result.session_ids };
      w.write(file, summary);
      return { ...summary, next: 'mcp-status' };
    }
    // Keep the request pending if the provider returned an unfamiliar receipt.
    return result;
  });
}
