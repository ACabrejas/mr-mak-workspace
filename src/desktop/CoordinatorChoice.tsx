import { useState } from 'react'
import { api, useDesktop } from './client'
import type { CoordinatorModel, CoordinatorStatus } from './types'

// Mr. Mak's coordinator runs at medium or high reasoning; a model must offer the effort too.
const efforts = [['medium', 'Medium'], ['high', 'High']] as const
type Effort = typeof efforts[number][0]
const message = (error: unknown) => error instanceof Error ? error.message : String(error)
const clock = (at: string) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// The kind of sign-in the provider reports. It is that provider's own account; no other CLI's plan stands in for it.
function accountLabel(provider: CoordinatorStatus['provider']) {
  const account = provider.account
  if (!account) return 'sign-in not read yet'
  if (account.type === 'chatgpt') return `ChatGPT${account.plan ? ` ${account.plan.replace(/^./, letter => letter.toUpperCase())}` : ''} sign-in`
  if (account.type === 'subscription') return `${account.plan || 'subscription'} sign-in`
  if (account.type === 'apiKey') return provider.id === 'claude' ? 'Anthropic API key' : 'OpenAI API key'
  if (account.type === 'none') return 'not signed in'
  return `${account.type} account`
}
const defaultSource = { thread: 'this conversation started on it', config: 'named in your Codex configuration', catalog: 'the default of Codex\'s model list', session: 'what Claude Code applies when no model is chosen' }
const defaultHint: Record<string, string> = {
  codex: 'The model your Codex configuration chooses. Codex names it when the conversation starts.',
  claude: 'The model Claude Code applies by itself for your sign-in. It names it when its process starts.',
}

/**
 * The line that says which provider and model Mr. Mak's coordinator uses, and the place to choose
 * others. Three things are kept apart: the saved choice, what the provider's default resolves to
 * (only the provider knows, and only says so once it runs), and the model the conversation is
 * running on now. The provider is Codex or Claude Code, each on its own sign-in.
 */
export default function CoordinatorChoice() {
  const { coordinatorRuntime: { status }, connected, voice } = useDesktop()
  const [open, setOpen] = useState(false)
  // The models of each provider, as that provider listed them for this window.
  const [lists, setLists] = useState<Record<string, CoordinatorModel[]>>({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  if (!status) return <div className="coordinator-choice"><div className="coordinator-line static"><span className="coordinator-provider">Coordinator</span><strong>Reading the coordinator's settings…</strong></div></div>

  const provider = status.provider, label = provider.label
  const models = lists[provider.id] || null
  const load = (refresh = false, id = provider.id, name = label) => {
    setLoading(true); setError('')
    api<{ models: CoordinatorModel[] }>(`/coordinator/models?provider=${id}${refresh ? '&refresh=1' : ''}`).then(value => setLists(current => ({ ...current, [id]: value.models }))).catch(error => setError(`${name} could not list its models: ${message(error)}`)).finally(() => setLoading(false))
  }
  // The list is the provider's own; asking for it starts that provider's process.
  const toggle = () => { setNote(''); if (!open && !models && !loading && connected) load(); setOpen(!open) }
  const name = (id: string | null | undefined) => id ? models?.find(item => item.id === id)?.name || status.names[id] || id : ''
  const saved = status.saved.model, running = status.running?.model || null, working = status.state === 'working'
  const refused = !!status.failure && status.failure.model === saved
  // What the compact line names: the running model when there is one, otherwise the saved choice and nothing more exact.
  const line = running ? (saved ? name(running) : `${label} default · ${name(running)}`) : saved ? name(saved) : `${label} default`
  const state = provider.busyOn ? `${label} from the next request` : refused ? `${name(saved)} refused` : status.pending ? `${name(status.pending)} from the next request` : running ? '' : 'not started yet'
  // A model can be chosen at an effort it offers: the saved one, or the other of the two Mr. Mak uses.
  const effortFor = (model: CoordinatorModel | null): Effort | null => {
    if (!model || !model.efforts.length) return status.saved.effort
    return [status.saved.effort, ...efforts.map(([value]) => value)].find(value => model.efforts.includes(value)) || null
  }
  const current = models?.find(item => item.id === (saved || running || status.default?.model)) || null

  async function choose(model: string | null, effort: Effort) {
    setSaving(true); setError(''); setNote('')
    try {
      const next = await api<CoordinatorStatus>('/coordinator/model', { provider: provider.id, model, effort })
      const target = model ? name(model) : `the ${label} default`
      setNote(!next.running ? `Saved. ${label} starts on ${target} with Mr. Mak's next request.`
        : next.pending ? `Saved. ${next.state === 'working' ? `The request that is running finishes on ${name(next.running.model)}. ` : ''}Mr. Mak's next request runs on ${name(next.pending)}, in the same conversation.`
        : `Saved. Mr. Mak is running on ${name(next.running.model) || target}; ${effort} reasoning applies from the next request.`)
    } catch (error) { setError(message(error)) } finally { setSaving(false) }
  }
  async function change(id: string, to: string) {
    setSaving(true); setError(''); setNote('')
    try {
      const next = await api<CoordinatorStatus>('/coordinator/provider', { provider: id })
      setNote(`Saved. ${next.provider.busyOn ? `The request that is running finishes on ${next.provider.busyOn}. ` : ''}Mr. Mak's next request goes to ${to}, in a new conversation; the last requests are passed along.`)
      if (!lists[id]) load(false, id, to)
    } catch (error) { setError(message(error)) } finally { setSaving(false) }
  }

  return <div className={`coordinator-choice ${open ? 'open' : ''}`}>
    <button type="button" className="coordinator-line" aria-expanded={open} aria-controls="coordinator-detail" title="Coordinator provider and model" onClick={toggle}>
      <span className="coordinator-provider">{label}</span><strong>{line}</strong><small>{status.saved.effort} reasoning</small>{state && <em className={refused && !provider.busyOn ? 'refused' : ''}>{state}</em>}<i aria-hidden="true">{open ? '▴' : '▾'}</i>
    </button>
    {open && <div className="coordinator-detail" id="coordinator-detail">
      <dl>
        <dt>Provider</dt><dd>
          <div className="coordinator-providers" role="radiogroup" aria-label="Coordinator provider">{provider.options.map(option => <button type="button" role="radio" key={option.id} aria-checked={option.id === provider.id} className={option.id === provider.id ? 'selected' : ''} disabled={saving || !connected || !option.available} title={option.available ? `Run Mr. Mak's coordinator on ${option.label}` : `${option.label} is not installed on this computer`} onClick={() => { if (option.id !== provider.id) void change(option.id, option.label) }}>{option.label}</button>)}</div>
          <strong>{label}</strong> · {accountLabel(provider)}
          <small>Each provider is its own program on its own sign-in: Codex on your ChatGPT plan, Claude Code on your Claude plan. Neither plan covers the other, and a change starts a new conversation with the next request. The other CLIs are worker chats and cannot run the coordinator.</small>
          {provider.busyOn && <small className="coordinator-busy">A request is still running on {provider.busyOn} and finishes there.</small>}
        </dd>
        <dt>Saved choice</dt><dd><strong>{saved ? name(saved) : `${label} default`}</strong>{!saved && <small>{status.default ? <>{label} decides. So far: {name(status.default.model)} ({defaultSource[status.default.source]}).</> : `${label} decides, and has not said which model yet.`}</small>}</dd>
        <dt>Running now</dt><dd>{status.running ? <><strong>{name(running) || `A model ${label} did not name`}</strong>{status.running.provider && <> through {status.running.provider}</>} · since {clock(status.running.since)}{status.running.effort && <> · {status.running.effort} reasoning</>}{status.running.rerouted && <small>{label} rerouted the last request to {name(status.running.rerouted)} by its own decision.</small>}</> : <>Nothing yet<small>{label} names the model when Mr. Mak's first request starts. Until then no exact model is shown here.</small></>}</dd>
        <dt>Voice</dt><dd>{status.voice.provider} · {status.voice.model}<small>{voice.configured ? 'Listening and speaking only, billed to your OpenAI API key. It is a different provider from the coordinator and is not changed here.' : 'No OpenAI key in .env, so voice is off. Typing to Mr. Mak works without it.'}</small></dd>
      </dl>
      {status.failure && <p className="coordinator-alert" role="alert">{label} did not accept {name(status.failure.model)} at {clock(status.failure.at)}: {status.failure.message} Mr. Mak answered on {name(running) || `the ${label} default`} and stays there until you choose again.</p>}
      {status.pending && !status.failure && <p className="coordinator-pending" role="status">{working && !provider.busyOn ? `A request is running on ${name(running)} and finishes there. ` : ''}The next request switches to {name(status.pending)}, in the same conversation.</p>}
      <div className="coordinator-models">
        <div className="coordinator-models-head"><span>Models {label} offers this sign-in</span><button type="button" className="coordinator-refresh" disabled={loading || !connected} onClick={() => load(true)}>{loading ? `Asking ${label}…` : `Ask ${label} again`}</button></div>
        <div className="coordinator-model-list" role="radiogroup" aria-label="Coordinator model">
          <button type="button" role="radio" aria-checked={!saved} className={!saved ? 'selected' : ''} disabled={saving || !connected} onClick={() => void choose(null, status.saved.effort)}><span>{label} default</span><small>{defaultHint[provider.id] || `The model ${label} chooses by itself.`}</small></button>
          {saved && models && !models.some(item => item.id === saved) && <button type="button" role="radio" aria-checked className="selected" disabled><span>{saved}</span><small>Saved earlier. {label} does not list it for this sign-in.</small></button>}
          {models?.map(model => {
            const effort = effortFor(model), isRunning = !!running && (running === model.id || running === model.resolved)
            return <button type="button" role="radio" key={model.id} aria-checked={saved === model.id} className={saved === model.id ? 'selected' : ''} disabled={saving || !connected || !effort} title={effort ? model.resolved || model.id : `${model.name} offers neither medium nor high reasoning`} onClick={() => effort && void choose(model.id, effort)}>
              <span>{model.name}{isRunning && <b>running</b>}{status.failure?.model === model.id && <b className="refused">refused</b>}</span>
              <small>{model.description}{!effort && ' Offers neither medium nor high reasoning, which Mr. Mak uses.'}{!model.images && ' No image input: attached images would not be read.'}</small>
            </button>
          })}
          {!models && !error && <p className="desk-muted">{loading ? `Asking ${label} for its models…` : `The list comes from ${label}.`}</p>}
        </div>
      </div>
      <div className="coordinator-efforts" role="group" aria-label="Coordinator reasoning">
        <span>Reasoning</span>
        {efforts.map(([value, text]) => {
          const offered = !current || !current.efforts.length || current.efforts.includes(value)
          return <button type="button" key={value} aria-pressed={status.saved.effort === value} disabled={saving || !connected || !offered} title={offered ? `${text} reasoning, from the next request` : `${current?.name} does not offer ${value} reasoning`} onClick={() => void choose(saved, value)}>{text}</button>
        })}
        <small>From the next request. Other efforts stay with worker chats.</small>
      </div>
      {error && <p className="coordinator-alert" role="alert">{error}{!models && <> <button type="button" className="coordinator-refresh" onClick={() => load(true)}>Try again</button></>}</p>}
      {note && <p className="coordinator-note" role="status">{note}</p>}
    </div>}
  </div>
}
