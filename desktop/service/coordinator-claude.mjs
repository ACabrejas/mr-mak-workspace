import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { childEnvironment, commandPath, wrapCommand } from './agents.mjs';
import { sameModel } from './claude-status.mjs';
import { publicError } from './util.mjs';

// Claude Code as Mr. Mak's coordinator: the CLI in its programmatic mode (`claude -p` with JSON on
// its standard streams), on the person's own Claude sign-in. It is the counterpart of the Codex
// app-server in coordinator.mjs and answers to the same Coordinator, which owns the requests, the
// tools and the record.
//
// What keeps it a coordinator and nothing more:
//   --tools ""                 no built-in tool: no shell, no file reads or edits, no web, no subagents
//   --restricted               the same once more, and no user, project or local settings
//   --setting-sources ""       no hooks, plugins, memory files or CLAUDE.md of the person or the folder
//   --strict-mcp-config        no MCP server of the person; only the one below
//   --permission-prompts none  anything that would ask is refused
//   --no-session-persistence   the conversation is not written to Claude Code's history
// Its only tools are Mr. Mak's Workspace tools, served to it over the same standard streams
// (an "sdk" MCP server), so nothing listens on a port and no secret is involved.
const SERVER = 'mak';
const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
// The Messages API takes a picture of up to 5 MB once encoded.
const IMAGE_LIMIT = 3_500_000;
const plain = (value, length = 60) => String(value ?? '').replace(/[^\w .:/@[\]-]/g, '').slice(0, length);
const fresh = () => ({ process: null, thread: null, account: null, defaults: null, usage: null, failure: null, diagnostics: 0, warnings: 0 });

export class ClaudeRuntime {
  constructor({ host, stateDir, environment = childEnvironment, command, repo }) {
    Object.assign(this, { host, stateDir, environment, repo });
    this.id = 'claude'; this.label = 'Claude Code';
    this.runtimeName = 'Claude Code running in its programmatic mode';
    this.limits = ['built-in tools none', 'permission prompts refused', 'own settings, plugins and MCP servers not loaded'];
    // Tests put a stand-in here. The flags below are added to whatever this names.
    this.command = command || (() => {
      const file = commandPath('claude', this.environment(this.repo));
      if (!file) throw new Error('Claude Code is not installed. Install it and sign in once to use it for Mr. Mak.');
      return { file, args: [] };
    });
    this.runtime = fresh(); this.catalog = null; this.held = null;
    this.child = null; this.ready = false; this.connectPromise = null; this.pending = new Map(); this.nextId = 1; this.first = true;
  }
  saved() { return this.host.settings().coordinatorClaudeModel || null; }
  // 'fable' and 'claude-fable-5-2' are one model: an alias is compared by what Claude Code resolves it to.
  resolve(id) { return this.catalog?.models.find(item => item.id === id)?.resolved || id; }
  same(a, b) { return !!a && !!b && sameModel(this.resolve(a), this.resolve(b)); }
  alive() { return !!this.child; }
  // One Claude Code process is one conversation: starting it is starting the conversation.
  start() { return this.connect(); }
  restart() { this.stop(); }
  close() { this.stop(); }
  stop() { const child = this.child; if (!child) return; try { child.stdin.end(); } catch { /* Already closed. */ } child.kill(); }
  write(value) { if (!this.child?.stdin.writable) throw new Error('Claude Code coordinator is disconnected'); this.child.stdin.write(JSON.stringify(value) + '\n'); }
  control(request, timeout = 35000) {
    const request_id = `mak-${this.nextId++}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(request_id); reject(Object.assign(new Error(`Claude Code did not answer ${request.subtype}`), { unanswered: true })); }, timeout);
      this.pending.set(request_id, { resolve, reject, timer });
      try { this.write({ type: 'control_request', request_id, request }); } catch (error) { clearTimeout(timer); this.pending.delete(request_id); reject(Object.assign(error, { unanswered: true })); }
    });
  }
  connect() {
    if (this.child && this.ready) return Promise.resolve();
    if (!this.connectPromise) this.connectPromise = this.connectInternal().finally(() => { this.connectPromise = null; });
    return this.connectPromise;
  }
  async connectInternal() {
    const { host } = this, mine = () => host.activeSide === this.id;
    if (mine()) host.setState('connecting');
    const effort = host.settings().coordinatorEffort || 'medium';
    const base = this.command(), env = this.environment(this.repo);
    const cwd = path.join(this.stateDir, 'claude-coordinator');
    await mkdir(cwd, { recursive: true });
    const flags = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
      '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { [SERVER]: { type: 'sdk', name: SERVER } } }),
      '--tools', '', '--restricted', '--allowedTools', `mcp__${SERVER}`, '--permission-prompts', 'none',
      '--disable-slash-commands', '--setting-sources', '', '--no-chrome', '--effort', effort];
    const command = wrapCommand(base.file, [...base.args, ...flags]);
    // The person's Claude sign-in is kept. The OpenAI voice key is never given to Claude Code.
    const child = this.child = spawn(command.file, command.args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.first = true;
    // Diagnostics may contain local account context: they are counted, never kept or shown.
    child.stderr.on('data', chunk => { this.runtime.diagnostics += String(chunk).split('\n').filter(line => line.trim()).length; });
    createInterface({ input: child.stdout }).on('line', line => { let message; try { message = JSON.parse(line); } catch { return; } this.handle(message).catch(error => host.emit('error-detail', publicError(error))); });
    const ended = (error, why) => {
      if (this.child !== child) return;
      this.child = null; this.ready = false;
      this.runtime.process = null; this.runtime.thread = null; this.runtime.usage = null;
      for (const request of this.pending.values()) { clearTimeout(request.timer); request.reject(Object.assign(new Error(error.message), { unanswered: true })); }
      this.pending.clear();
      host.note('process', why);
      host.sideEnded(this.id, error);
    };
    child.once('error', error => ended(error, 'The Claude Code process could not be started.'));
    child.once('exit', code => ended(new Error('Claude Code coordinator closed. Your terminal chats are still running.'), `Claude Code process ended${Number.isInteger(code) ? ` (exit code ${code})` : ''}.`));
    // A write to a process that has gone must not take the service down with it.
    child.stdin.on('error', () => {});
    try {
      const tools = host.tools;
      const hello = await this.control({
        subtype: 'initialize', sdkMcpServers: [SERVER],
        sdkMcpServerConfigs: { [SERVER]: { tools: tools.map(item => ({ name: item.name, permission_policy: 'always_allow' })) } },
        // Mr. Mak's own instructions replace Claude Code's: it is not a coding agent here.
        systemPrompt: [await host.instructions()],
      }, 60000);
      this.ready = true;
      this.runtime.process = { startedAt: new Date().toISOString(), cli: typeof hello.claude_code_version === 'string' ? plain(hello.claude_code_version, 30) : null };
      // The kind of sign-in and the plan only: never the e-mail address or the organization.
      const account = hello.account || {};
      this.runtime.account = { type: account.subscriptionType ? 'subscription' : account.apiKeySource ? 'apiKey' : account.apiProvider && account.apiProvider !== 'firstParty' ? plain(account.apiProvider, 30) : 'unknown', plan: account.subscriptionType ? plain(account.subscriptionType, 40) : null };
      this.setCatalog(hello.models);
      host.note('process', `Claude Code process started${this.runtime.process.cli ? ` (Claude Code ${this.runtime.process.cli})` : ''} in its programmatic mode. It exchanges JSON messages on its standard streams and has no terminal.`);
      // What Claude Code applies when no model is asked for is its default; it says so itself.
      const applied = (await this.control({ subtype: 'get_settings' }).catch(() => null))?.applied || {};
      const model = typeof applied.model === 'string' && applied.model ? plain(applied.model, 100) : null;
      const provider = !account.apiProvider || account.apiProvider === 'firstParty' ? 'Anthropic' : plain(account.apiProvider, 30);
      this.runtime.thread = { startedAt: new Date().toISOString(), model, provider, effort: typeof applied.effort === 'string' ? plain(applied.effort, 20) : effort, rerouted: null };
      if (model) this.runtime.defaults = { model, source: 'session' };
      host.note('thread', `Conversation ready on ${model || 'a model Claude Code did not name'} (the Claude Code default). Built-in tools: none. Permission prompts: refused. Own settings, plugins and MCP servers: not loaded.`);
      // The saved choice, unless it was refused before. Claude Code refuses a model it does not know at once.
      const wanted = host.wanted(this) || null;
      if (wanted && !this.same(wanted, model)) {
        try { await this.control({ subtype: 'set_model', model: wanted }); this.runtime.thread.model = this.resolve(wanted); host.note('model', `Model set to ${this.resolve(wanted)}.`); }
        catch (error) { if (error.unanswered) throw error; host.setAside(this, wanted, error, null); }
      }
      if (mine()) host.setState('idle'); else host.emit('runtime');
    } catch (error) { this.stop(); throw error; }
  }
  setCatalog(list) {
    const models = (Array.isArray(list) ? list : []).filter(item => item && typeof item.value === 'string' && item.value !== 'default' && /^[A-Za-z0-9][A-Za-z0-9._:/[\]-]{0,99}$/.test(item.value)).slice(0, 100).map(item => ({
      id: item.value, name: String(item.displayName || item.value).slice(0, 80), description: String(item.description || '').slice(0, 200), catalogDefault: false,
      efforts: Array.isArray(item.supportedEffortLevels) ? item.supportedEffortLevels.filter(value => typeof value === 'string').slice(0, 12) : [],
      images: true, resolved: typeof item.resolvedModel === 'string' && item.resolvedModel ? item.resolvedModel : item.value,
    }));
    this.catalog = { at: Date.now(), models };
  }
  // The models Claude Code offers this sign-in, from Claude Code itself.
  async models({ refresh = false } = {}) {
    await this.connect();
    if (refresh || !this.catalog) this.setCatalog((await this.control({ subtype: 'list_models' })).models);
    this.host.emit('runtime');
    return this.catalog.models;
  }
  async images(files) {
    const blocks = [];
    for (const file of files) {
      const type = IMAGE_TYPES[path.extname(file).toLowerCase()], info = await stat(file).catch(() => null);
      if (type && info && info.size <= IMAGE_LIMIT) blocks.push({ type: 'image', source: { type: 'base64', media_type: type, data: (await readFile(file)).toString('base64') } });
      else blocks.push({ type: 'text', text: `[The attached image ${path.basename(file)} cannot be shown to you here: ${type ? 'it is larger than 3.5 MB' : 'its format is not one you can view'}. Its path is listed above; attach_files can pass it to a chat.]` });
    }
    return blocks;
  }
  // One request. A model change goes first: Claude Code answers at once whether it knows the model.
  async send({ text, images = [] }, model, effort) {
    const thread = this.runtime.thread;
    if (model) await this.control({ subtype: 'set_model', model }).catch(error => { throw Object.assign(new Error(error.message), { refusedAtStart: !error.unanswered, unanswered: error.unanswered }); });
    if (thread && effort !== thread.effort) await this.control({ subtype: 'apply_flag_settings', settings: { effortLevel: effort } }).catch(() => {});
    const uuid = randomUUID();
    this.write({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }, ...await this.images(images)] }, parent_tool_use_id: null, uuid, session_id: this.sessionId || '' });
    return uuid;
  }
  interrupt() { return this.child ? this.control({ subtype: 'interrupt' }, 5000) : Promise.resolve(); }
  async handle(message) {
    const { host } = this;
    if (message.type === 'control_response') {
      const answer = message.response || {}, request = this.pending.get(answer.request_id);
      if (!request) return;
      clearTimeout(request.timer); this.pending.delete(answer.request_id);
      if (answer.subtype === 'success') request.resolve(answer.response || {}); else request.reject(new Error(publicError({ message: answer.error || 'Claude Code refused the request' })));
      return;
    }
    if (message.type === 'control_request') return this.asked(message);
    const thread = this.runtime.thread;
    if (message.type === 'system' && message.subtype === 'init') {
      this.sessionId = typeof message.session_id === 'string' ? message.session_id : this.sessionId;
      if (thread && typeof message.model === 'string' && message.model) {
        if (!sameModel(message.model, thread.model)) host.note('model', `Claude Code runs this conversation on ${plain(message.model, 100)}.`);
        thread.model = plain(message.model, 100);
      }
      host.emit('runtime'); return;
    }
    if (message.type === 'system' && message.subtype === 'api_retry') { host.note('error', `Claude Code is trying again (attempt ${Number(message.attempt) || '?'}${message.error ? `, ${plain(message.error, 40)}` : ''}).`); return; }
    const active = host.activeSide === this.id ? host.active : null;
    if (message.type === 'assistant' && !message.parent_tool_use_id) {
      const reply = message.message || {};
      // Claude Code names a model the account cannot run in so many words.
      if (message.error) { if (active && message.error === 'model_not_found') active.modelNotFound = true; return; }
      if (thread && typeof reply.model === 'string' && reply.model && !reply.model.startsWith('<')) {
        if (!sameModel(reply.model, thread.model)) host.note('model', `Claude Code answered on ${plain(reply.model, 100)}.`);
        thread.model = plain(reply.model, 100);
      }
      const count = value => Number.isFinite(value) && value >= 0 ? value : 0;
      if (reply.usage) this.runtime.usage = { ...(this.runtime.usage || { total: null, window: null }), context: count(reply.usage.input_tokens) + count(reply.usage.cache_read_input_tokens) + count(reply.usage.cache_creation_input_tokens) };
      const written = (Array.isArray(reply.content) ? reply.content : []).filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('');
      if (written && active) { active.text += written; host.note('reply', `Reply written (${written.length} characters).`); }
      host.emit('runtime'); return;
    }
    if (message.type === 'result') {
      // A late result of an earlier, interrupted request must not settle the one that is running now.
      if (!active || (active.turnId && message.user_message_uuid && message.user_message_uuid !== active.turnId)) return;
      const usage = Object.values(message.modelUsage || {}).find(item => Number.isFinite(item?.contextWindow));
      if (usage) this.runtime.usage = { ...(this.runtime.usage || { context: null, total: null }), window: usage.contextWindow };
      const seconds = Number.isFinite(message.duration_ms) ? ` in ${(message.duration_ms / 1000).toFixed(1)} s` : '';
      if (message.subtype === 'success' && !message.is_error) {
        host.note('request', `Request ${String(active.operationId).slice(-8)} completed${seconds}.`);
        active.resolve(String(message.result || active.text || 'Done.'));
      } else {
        const text = (Array.isArray(message.errors) && message.errors.filter(item => typeof item === 'string').join(' ')) || (typeof message.result === 'string' && message.result) || `Claude Code ended the request (${plain(message.subtype, 40)}).`;
        host.note('error', `Request ${String(active.operationId).slice(-8)} failed${seconds}.`);
        active.reject(Object.assign(new Error(publicError({ message: text })), { modelNotFound: !!active.modelNotFound }));
      }
    }
  }
  // What Claude Code asks of its host: the Workspace tools, and nothing else is granted.
  async asked(message) {
    const { host } = this, request = message.request || {};
    const answer = response => this.write({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response } });
    if (request.subtype === 'mcp_message' && request.server_name === SERVER) {
      const rpc = request.message || {};
      if (rpc.id === undefined || rpc.id === null) return answer({});
      const reply = result => answer({ mcp_response: { jsonrpc: '2.0', id: rpc.id, result } });
      if (rpc.method === 'initialize') return reply({ protocolVersion: typeof rpc.params?.protocolVersion === 'string' ? rpc.params.protocolVersion : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mr-mak-workspace', version: '1.0.0' } });
      if (rpc.method === 'ping') return reply({});
      if (rpc.method === 'tools/list') return reply({ tools: host.tools.map(item => ({ name: item.name, description: item.description, inputSchema: item.inputSchema })) });
      if (rpc.method === 'tools/call') {
        const result = host.activeSide === this.id ? await host.toolCall(String(rpc.params?.name || ''), rpc.params?.arguments || {}, `claude-${rpc.id}`) : { success: false, text: 'No active authorized request or unknown tool.' };
        return reply({ content: [{ type: 'text', text: result.text }], isError: !result.success });
      }
      return answer({ mcp_response: { jsonrpc: '2.0', id: rpc.id, error: { code: -32601, message: 'Method not found' } } });
    }
    if (request.subtype === 'can_use_tool') {
      host.note('tool', `Claude Code asked to use ${plain(request.tool_name, 60) || 'a tool'}, which the coordinator does not have. Refused.`);
      return answer({ behavior: 'deny', message: 'Mr. Mak\'s coordinator uses only its Workspace tools.' });
    }
    host.note('protocol', `Claude Code asked for ${plain(request.subtype, 60) || 'something'}, which the coordinator does not allow. Refused.`);
    this.write({ type: 'control_response', response: { subtype: 'error', request_id: message.request_id, error: 'This coordinator only supports its registered workspace tools.' } });
  }
}
