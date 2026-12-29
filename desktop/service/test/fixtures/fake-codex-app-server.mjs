// A stand-in for `codex app-server --stdio` in tests: the parts of its JSON protocol that the
// coordinator uses, with no account, no network and no model. Behaviour is chosen by the model
// name and by words in the request text.
//   FAKE_CONFIG_MODEL  the model the "Codex configuration" names (unset: none; a conversation
//                      without a model then starts on the catalog default).
import { createInterface } from 'node:readline';

const send = value => process.stdout.write(JSON.stringify(value) + '\n');
const efforts = list => list.map(reasoningEffort => ({ reasoningEffort, description: reasoningEffort }));
const catalog = [
  { id: 'alpha-1', displayName: 'Alpha 1', description: 'The everyday model.', isDefault: true, efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'beta-2', displayName: 'Beta 2', description: 'The capable model.', efforts: ['low', 'medium', 'high'] },
  { id: 'quiet-3', displayName: 'Quiet 3', description: 'Offers low reasoning only.', efforts: ['low'] },
  { id: 'medium-4', displayName: 'Medium 4', description: 'Offers medium reasoning, not high.', efforts: ['medium'], inputModalities: ['text'] },
  // Listed, and refused in three different ways when used.
  { id: 'ghost-0', displayName: 'Ghost 0', description: 'Listed, but the account cannot run it.', efforts: ['medium', 'high'] },
  { id: 'broken-0', displayName: 'Broken 0', description: 'Listed, but a turn cannot switch to it.', efforts: ['medium', 'high'] },
  { id: 'nostart-0', displayName: 'No Start 0', description: 'Listed, but a conversation cannot start on it.', efforts: ['medium', 'high'] },
  { id: 'late-0', displayName: 'Late 0', description: 'Fails after it has already used a tool.', efforts: ['medium', 'high'] },
  { id: 'hidden-9', displayName: 'Hidden 9', description: 'Not in the picker.', hidden: true, efforts: ['medium', 'high'] },
].map(item => ({ model: item.id, hidden: false, isDefault: false, defaultReasoningEffort: 'low', inputModalities: ['text', 'image'], ...item, supportedReasoningEfforts: efforts(item.efforts) }));

const configured = process.env.FAKE_CONFIG_MODEL || null;
const threads = new Map(), calls = [], waiting = new Map();
let threadCount = 0, turnCount = 0, callCount = 0;

// What a real process writes around the protocol: none of it may reach the app's log or screen.
process.stderr.write('diagnostic: signed in as private@example.com, token=SECRET-TOKEN\n');
const requestOf = input => /LATEST USER REQUEST:\n([\s\S]*)$/.exec(String(input?.[0]?.text || ''))?.[1] || '';
const toolCall = (threadId, turnId, tool, args) => new Promise(resolve => { const id = `server-${++callCount}`; waiting.set(id, resolve); send({ id, method: 'item/tool/call', params: { threadId, turnId, tool, arguments: args, callId: `call-${callCount}` } }); });

const serverRequest = (method, params) => new Promise(resolve => { const id = `server-${++callCount}`; waiting.set(id, resolve); send({ id, method, params }); });

async function runTurn(thread, turnId, params) {
  const text = requestOf(params.input), threadId = thread.id;
  const fail = (message, codexErrorInfo) => send({ method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'failed', durationMs: 5, error: { message, codexErrorInfo } } } });
  send({ method: 'turn/started', params: { threadId, turn: { id: turnId, status: 'inProgress' } } });
  if (thread.model === 'ghost-0') return fail('The model ghost-0 does not exist or you do not have access to it.', 'modelNotFound');
  if (/slow/.test(text)) await new Promise(resolve => setTimeout(resolve, 700));
  if (/warn/.test(text)) { send({ method: 'warning', params: { message: 'C:\\Users\\someone\\.codex\\config.toml has an unknown key' } }); process.stderr.write('diagnostic: reading C:\\Users\\someone\\.codex\\auth.json\n'); }
  if (/reroute/.test(text)) send({ method: 'model/rerouted', params: { threadId, turnId, fromModel: thread.model, toModel: 'beta-2', reason: 'highRiskCyberActivity' } });
  if (/use a tool/.test(text) || thread.model === 'late-0') await toolCall(threadId, turnId, 'list_chats', { note: 'tool-argument-text' });
  if (/forbidden tool/.test(text)) { await toolCall(threadId, turnId, 'run_shell', { command: 'whoami' }); await serverRequest('item/commandExecution/requestApproval', { threadId, turnId, command: 'whoami' }); }
  if (thread.model === 'late-0') return fail('The model late-0 does not exist or you do not have access to it.', 'modelNotFound');
  if (/fail plainly/.test(text)) return fail('The service is overloaded. Try again.', 'serverOverloaded');
  const answer = `Answer from ${thread.model} at ${params.effort} reasoning.` +
    (requestOf(params.input) === 'first question'
      ? '\n\n**Review ready**\n\n- First item\n\n| Check | Status |\n| --- | --- |\n| UI | Done |' +
        Array.from({ length: 20 }, (_, i) => '\n\nProgress update ' + (i + 1)).join('')
      : '');
  send({ method: 'thread/settings/updated', params: { threadId, threadSettings: { model: thread.model, modelProvider: 'openai', effort: params.effort } } });
  send({ method: 'item/agentMessage/delta', params: { threadId, turnId, delta: answer } });
  send({ method: 'item/completed', params: { threadId, turnId, item: { type: 'agentMessage', id: `item-${turnId}`, text: answer } } });
  send({ method: 'thread/tokenUsage/updated', params: { threadId, turnId, tokenUsage: { last: { totalTokens: 1200, inputTokens: 1000, cachedInputTokens: 0, outputTokens: 200, reasoningOutputTokens: 0 }, total: { totalTokens: 1200 * turnCount, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, modelContextWindow: 400000 } } });
  send({ method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'completed', durationMs: 42 } } });
}

const methods = {
  initialize: () => ({ userAgent: 'mrmak_desktop/9.8.7 (Test OS 1.0; x86_64) test (mrmak_desktop; 0.1.0)', codexHome: 'C:\\Users\\someone\\.codex', platformFamily: 'windows', platformOs: 'windows' }),
  'account/read': () => ({ account: { type: 'chatgpt', email: 'private@example.com', planType: 'plus', workspaceName: 'Private Workspace' }, requiresOpenaiAuth: true, userId: 'user-private-1' }),
  'config/read': () => ({ config: { model: configured, model_reasoning_effort: 'high', profile: 'private-profile' }, origins: {} }),
  'model/list': params => ({ data: catalog.filter(item => params?.includeHidden || !item.hidden), nextCursor: null }),
  'thread/start': params => {
    if (params.model === 'nostart-0') throw new Error('unknown model nostart-0');
    const thread = { id: `thread-${++threadCount}`, model: params.model || configured || 'alpha-1' };
    threads.set(thread.id, thread); calls.push({ method: 'thread/start', model: params.model ?? null, sandbox: params.sandbox, approvalPolicy: params.approvalPolicy, tools: params.dynamicTools?.length || 0, config: params.config });
    return { thread: { id: thread.id }, model: thread.model, modelProvider: 'openai', reasoningEffort: 'high', serviceTier: null, cwd: params.cwd, approvalPolicy: params.approvalPolicy, sandbox: { type: 'readOnly' } };
  },
  'turn/start': params => {
    const thread = threads.get(params.threadId);
    if (!thread) throw new Error('thread not found');
    calls.push({ method: 'turn/start', threadId: thread.id, model: params.model ?? null, effort: params.effort, request: requestOf(params.input) });
    if (params.model === 'broken-0') throw new Error('unknown model broken-0');
    if (params.model) thread.model = params.model;
    const turnId = `turn-${++turnCount}`;
    setTimeout(() => runTurn(thread, turnId, params).catch(error => process.stderr.write(String(error) + '\n')), 5);
    return { turn: { id: turnId, status: 'inProgress' } };
  },
  'turn/interrupt': () => ({}),
  // Test-only: what the app asked this process for.
  'test/calls': () => ({ calls }),
};

createInterface({ input: process.stdin }).on('line', line => {
  let message; try { message = JSON.parse(line); } catch { return; }
  if (message.id != null && !message.method) { waiting.get(message.id)?.(message); waiting.delete(message.id); return; }
  if (message.id == null) return;
  const handler = methods[message.method];
  if (!handler) { send({ id: message.id, error: { code: -32601, message: `Method not found: ${message.method}` } }); return; }
  try { send({ id: message.id, result: handler(message.params) }); } catch (error) { send({ id: message.id, error: { code: -32000, message: error.message } }); }
});
