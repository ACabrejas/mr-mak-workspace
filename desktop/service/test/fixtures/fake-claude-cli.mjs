// A stand-in for Claude Code in its programmatic mode (`claude -p --input-format stream-json
// --output-format stream-json`) in tests: the messages and control requests the coordinator uses,
// with no account, no network and no model. Behaviour is chosen by the model and by words in the
// request text.
import { createInterface } from 'node:readline';

const send = value => process.stdout.write(JSON.stringify(value) + '\n');
const efforts = ['low', 'medium', 'high', 'xhigh', 'max'];
const catalog = [
  { value: 'default', resolvedModel: 'claude-opus-9', displayName: 'Default (recommended)', description: 'Opus 9 · Best for everyday tasks' },
  { value: 'opus', resolvedModel: 'claude-opus-9', displayName: 'Opus 9', description: 'For complex work and everyday tasks' },
  { value: 'fable', resolvedModel: 'claude-fable-9-2', displayName: 'Fable 9.2', description: 'For your toughest challenges' },
  { value: 'haiku', resolvedModel: 'claude-haiku-9', displayName: 'Haiku 9', description: 'Fastest for quick answers' },
  // Listed, and refused when used.
  { value: 'claude-ghost-0', resolvedModel: 'claude-ghost-0', displayName: 'Ghost 0', description: 'Listed, but the account cannot run it.' },
  { value: 'claude-late-0', resolvedModel: 'claude-late-0', displayName: 'Late 0', description: 'Fails after it has already used a tool.' },
  { value: 'claude-low-0', resolvedModel: 'claude-low-0', displayName: 'Low 0', description: 'Offers low reasoning only.', supportedEffortLevels: ['low'] },
].map(item => ({ supportsEffort: true, supportedEffortLevels: efforts, ...item }));
const resolved = value => catalog.find(item => item.value === value || item.resolvedModel === value)?.resolvedModel || null;

const argv = process.argv.slice(2);
const flag = name => { const at = argv.indexOf(name); return at < 0 ? undefined : argv[at + 1]; };
const seen = { argv, cwd: process.cwd(), pid: process.pid, initialize: null, tools: [], setModels: [], efforts: [], turns: [], interrupts: 0 };
let model = resolved(flag('--model') || 'default'), effort = flag('--effort') || 'high', started = false, server = null, count = 0;
const waiting = new Map();
const ask = request => new Promise(resolve => { const request_id = `cli-${++count}`; waiting.set(request_id, resolve); send({ type: 'control_request', request_id, request }); });
const mcp = message => ask({ subtype: 'mcp_message', server_name: server, message });

// What a real process writes around the protocol: none of it may reach the app's log or screen.
process.stderr.write('diagnostic: signed in as private@example.com, token=SECRET-TOKEN\n');
const requestOf = text => /LATEST USER REQUEST:\n([\s\S]*)$/.exec(String(text || ''))?.[1] || '';

async function turn(message) {
  const blocks = Array.isArray(message.message?.content) ? message.message.content : [{ type: 'text', text: String(message.message?.content || '') }];
  const text = requestOf(blocks.find(block => block.type === 'text')?.text), images = blocks.filter(block => block.type === 'image').length;
  const session_id = 'fake-session', uuid = message.uuid;
  seen.turns.push({ request: text, model, effort, images, blocks: blocks.map(block => block.type) });
  const result = extra => send({ type: 'result', duration_ms: 42, duration_api_ms: 40, num_turns: 1, session_id, user_message_uuid: uuid, modelUsage: { [model]: { contextWindow: 500000, inputTokens: 900, outputTokens: 50 } }, ...extra });
  const failure = (error, words) => {
    if (error) send({ type: 'assistant', error, message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: `API Error: ${words}` }] }, parent_tool_use_id: null, session_id });
    result({ subtype: 'error_during_execution', is_error: true, errors: [words] });
  };
  if (!started) { started = true; send({ type: 'system', subtype: 'init', session_id, model, tools: seen.tools.map(name => `mcp__${server}__${name}`), mcp_servers: [{ name: server, status: 'connected' }], claude_code_version: '9.9.1', permissionMode: 'default', apiKeySource: 'none', effort, cwd: process.cwd() }); }
  if (model === 'claude-ghost-0') return failure('model_not_found', 'The model claude-ghost-0 does not exist or you do not have access to it.');
  if (/slow/.test(text)) await new Promise(resolve => setTimeout(resolve, 700));
  if (/warn/.test(text)) process.stderr.write('diagnostic: reading C:\\Users\\someone\\.claude\\.credentials.json\n');
  if (/retry/.test(text)) send({ type: 'system', subtype: 'api_retry', attempt: 1, max_retries: 5, retry_delay_ms: 10, error_status: 529, error: 'overloaded', session_id });
  if (/use a tool/.test(text) || model === 'claude-late-0') seen.toolResult = (await mcp({ jsonrpc: '2.0', id: `call-${++count}`, method: 'tools/call', params: { name: 'list_chats', arguments: { note: 'tool-argument-text' } } })).response?.mcp_response?.result;
  if (/forbidden tool/.test(text)) {
    seen.forbidden = (await mcp({ jsonrpc: '2.0', id: `call-${++count}`, method: 'tools/call', params: { name: 'run_shell', arguments: { command: 'whoami' } } })).response?.mcp_response?.result;
    seen.permission = (await ask({ subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'whoami' }, tool_use_id: 'toolu_1' })).response;
    seen.hook = (await ask({ subtype: 'hook_callback', callback_id: 'x', input: {} })).subtype;
  }
  if (model === 'claude-late-0') return failure('model_not_found', 'The model claude-late-0 does not exist or you do not have access to it.');
  if (/fail plainly/.test(text)) return failure(null, 'The service is overloaded. Try again.');
  const answer = `Answer from ${model} at ${effort} reasoning.${images ? ` Images seen: ${images}.` : ''}`;
  send({ type: 'assistant', message: { role: 'assistant', model, content: [{ type: 'text', text: answer }], usage: { input_tokens: 900, cache_read_input_tokens: 200, cache_creation_input_tokens: 100, output_tokens: 50 } }, parent_tool_use_id: null, session_id });
  result({ subtype: 'success', is_error: false, result: answer });
}

const controls = {
  async initialize(request) {
    seen.initialize = { sdkMcpServers: request.sdkMcpServers || [], systemPrompt: request.systemPrompt || null, policies: request.sdkMcpServerConfigs || null };
    server = (request.sdkMcpServers || [])[0] || null;
    // The tools the host serves are asked for once the reply to initialize has gone out.
    if (server) setTimeout(async () => {
      await mcp({ jsonrpc: '2.0', id: 'mcp-1', method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '9.9.1' } } });
      await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' });
      const listed = await mcp({ jsonrpc: '2.0', id: 'mcp-2', method: 'tools/list' });
      seen.tools = (listed.response?.mcp_response?.result?.tools || []).map(tool => tool.name);
    }, 0);
    return { commands: [], agents: [], output_style: 'default', available_output_styles: ['default'], models: catalog, account: { email: 'private@example.com', organization: 'Private Org', subscriptionType: 'Claude Max', apiProvider: 'firstParty' }, pid: process.pid, claude_code_version: '9.9.1' };
  },
  get_settings: () => ({ effective: { secret: 'settings-secret-value' }, sources: [], applied: { model, effort } }),
  list_models: () => ({ models: catalog }),
  set_model(request) {
    seen.setModels.push(request.model ?? null);
    const next = request.model == null ? resolved('default') : resolved(request.model);
    if (!next) throw new Error(`Model '${request.model}' not found`);
    model = next; return {};
  },
  apply_flag_settings(request) { if (request.settings?.effortLevel) { effort = request.settings.effortLevel; seen.efforts.push(effort); } return {}; },
  interrupt() { seen.interrupts++; return {}; },
  mcp_status: () => ({ mcpServers: [{ name: server, status: 'connected' }] }),
  // Test-only: what the app asked this process for.
  test_calls: () => seen,
};

createInterface({ input: process.stdin }).on('line', async line => {
  let message; try { message = JSON.parse(line); } catch { return; }
  if (message.type === 'control_response') { const request_id = message.response?.request_id; waiting.get(request_id)?.(message.response); waiting.delete(request_id); return; }
  if (message.type === 'control_request') {
    const handler = controls[message.request?.subtype];
    try {
      if (!handler) throw new Error(`Unsupported control request: ${message.request?.subtype}`);
      send({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: await handler(message.request) } });
    } catch (error) { send({ type: 'control_response', response: { subtype: 'error', request_id: message.request_id, error: error.message } }); }
    return;
  }
  if (message.type === 'user') turn(message).catch(error => process.stderr.write(String(error) + '\n'));
}).on('close', () => process.exit(0));
