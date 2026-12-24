import { useCallback, useEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { api, onServiceEvent, selectChat, setPreview, useDesktop, windowAction } from './client'
import { Icon } from './Icons'
import { MarkdownView } from '../components/MarkdownDocument'
import type { ChatSession, Preview } from './types'
import './tasks.css'

interface Run { id: string; at: string; due: string; trigger: 'schedule' | 'catch-up' | 'manual'; sessionId?: string; chat?: string; bypass?: boolean; error?: string; missed?: boolean }
interface Routine {
  id: string; path: string; revision: string; name: string; description?: string | null; schedule: string; time?: string | null; days: string[]
  minute?: number | null; cron?: string | null; agent?: string; effort?: string | null; folder?: string | null; catchUp?: boolean
  instructions: string; error?: string; label: string; enabled: boolean; bypass: boolean; bypassChanged: boolean; next: string | null; runs: Run[]
}
interface Data { routines: Routine[]; agents: { id: string; label: string; available: boolean }[]; repo: string; defaultAgent: string }
const schedules: [string, string][] = [['manual', 'By hand'], ['hourly', 'Hourly'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['cron', 'Custom']]
const days: [string, string][] = [['mon', 'Mo'], ['tue', 'Tu'], ['wed', 'We'], ['thu', 'Th'], ['fri', 'Fr'], ['sat', 'Sa'], ['sun', 'Su']]
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

function when(value: string) {
  const date = new Date(value), today = new Date()
  const day = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000)
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return `${day === 0 ? 'Today' : day === 1 ? 'Tomorrow' : day === -1 ? 'Yesterday' : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`
}
/** What the run's chat is doing now, read from the open chats. */
function runState(run: Run, sessions: ChatSession[]) {
  if (run.missed) return { label: 'Missed', tone: 'muted' }
  if (run.error) return { label: run.error, tone: 'late' }
  const session = sessions.find(item => item.id === run.sessionId)
  if (!session) return { label: 'Chat closed', tone: 'muted' }
  if (session.status === 'starting') return { label: 'Starting', tone: '' }
  if (session.attention || session.activity === 'waiting') return { label: 'Waiting for you', tone: 'today' }
  if (session.activity === 'working') return { label: 'Working', tone: 'today' }
  if (session.status === 'exited' || session.status === 'stopped') return { label: 'Ended', tone: 'muted' }
  return { label: session.completionVersion > 0 ? 'Finished' : 'Started', tone: 'done' }
}
const openChat = (id: string) => { selectChat(id); void windowAction('chats') }
const trigger = { schedule: 'on time', 'catch-up': 'caught up', manual: 'by hand' }

export default function RoutinesPanel({ onClose }: { onClose: () => void }) {
  const { sessions } = useDesktop()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState('')
  const load = useCallback(() => api<Data>('/routines').then(result => { setData(result); setError('') }).catch(failure => setError(errorText(failure))), [])
  useEffect(() => {
    void load()
    return onServiceEvent(event => { if (event.type === 'routines-changed' || event.type === 'connected') void load() })
  }, [load])
  const change = async (routine: Routine, values: Record<string, unknown>) => {
    setError('')
    // Switches answer at once; the saved state replaces this a moment later.
    const shown = { ...(typeof values.enabled === 'boolean' ? { enabled: values.enabled } : {}), ...(typeof values.bypass === 'boolean' ? { bypass: values.bypass, bypassChanged: false } : {}) }
    if (Object.keys(shown).length) setData(current => current && { ...current, routines: current.routines.map(item => item.id === routine.id ? { ...item, ...shown } : item) })
    try { const next = await api<Routine>('/routines', { id: routine.id, revision: routine.revision, ...values }, 'PATCH'); setData(current => current && { ...current, routines: current.routines.map(item => item.id === next.id ? next : item) }) }
    catch (failure) { setError(errorText(failure)); void load() }
  }
  const run = async (routine: Routine) => {
    setBusy(routine.id); setError('')
    try { const result = await api<Run>('/routines/run', { id: routine.id }); if (result.error) setError(result.error); await load() }
    catch (failure) { setError(errorText(failure)) }
    finally { setBusy('') }
  }
  const create = async () => {
    setError('')
    try {
      const routine = await api<Routine>('/routines', { fields: { name: `New routine ${(data?.routines.length || 0) + 1}`, schedule: 'manual', agent: data?.defaultAgent === 'codex' ? 'codex' : 'claude' }, instructions: 'Describe what the agent should do on each run, step by step.' })
      await load(); setSelectedId(routine.id)
    } catch (failure) { setError(errorText(failure)) }
  }
  const selected = data?.routines.find(item => item.id === selectedId)
  if (selected && data) return <RoutineDetail key={selected.id} routine={selected} data={data} sessions={sessions} error={error} busy={busy === selected.id} onBack={() => { setSelectedId(null); setError('') }} onClose={onClose} onChange={values => void change(selected, values)} onRun={() => void run(selected)} />
  return <div className="files-panel tasks-panel routines-panel">
    <header><h2>Routines{data && <small>{data.routines.filter(item => item.enabled).length} on</small>}</h2><div>
      <button className="desk-icon" onClick={() => void create()} aria-label="New routine" title="New routine"><Icon name="plus" size={16} /></button>
      <button className="desk-icon" onClick={onClose} aria-label="Close routines" title="Close routines"><Icon name="close" size={17} /></button>
    </div></header>
    <p className="routine-intro">A routine starts a chat with its instructions at its time, while Mr. Mak is running. A run missed while it was closed starts once when it opens again, within a day.</p>
    <div className="task-scroll">
      {error && <p className="desk-error-inline" role="alert">{error}</p>}
      {!data && !error && <p className="task-empty">Reading routines…</p>}
      {data && !data.routines.length && <p className="task-empty">No routines yet. Press + to make one, or ask an agent to write one in <code>routines/</code>; you turn it on here.</p>}
      {data?.routines.map(routine => {
        const last = routine.runs[0], state = last && runState(last, sessions)
        return <article key={routine.id} className={`routine-card${routine.enabled ? '' : ' off'}`} aria-label={routine.name}>
          <div className="routine-title"><button className="task-open" onClick={() => setSelectedId(routine.id)}><span>{routine.name}</span><small>{routine.label}{routine.agent ? ` · ${data.agents.find(agent => agent.id === routine.agent)?.label || routine.agent}` : ''}{routine.bypass ? ' · bypass' : ''}</small></button>
            <label className="routine-switch" title={routine.enabled ? 'Turn off' : 'Turn on'}><input type="checkbox" role="switch" checked={routine.enabled} disabled={!!routine.error} onChange={event => void change(routine, { enabled: event.target.checked })} aria-label={`${routine.name} on`} /><i /></label></div>
          <p className="routine-line">{routine.error ? <em className="late">Cannot be read: {routine.error}</em> : routine.enabled ? routine.next ? <>Next: {when(routine.next)}</> : 'Runs when you start it.' : routine.runs.length ? 'Off.' : 'New. Check it, then turn it on.'}</p>
          {routine.bypassChanged && <p className="routine-line"><em className="today">The file changed after you allowed bypass; it runs with normal permissions until you allow it again.</em></p>}
          {last && <p className="routine-line">Last: {when(last.at)} · <em className={state!.tone}>{state!.label}</em>{last.sessionId && sessions.some(item => item.id === last.sessionId) && <button className="routine-link" onClick={() => openChat(last.sessionId!)}>Open chat</button>}</p>}
          <div className="routine-actions"><button onClick={() => void run(routine)} disabled={busy === routine.id || !!routine.error}>{busy === routine.id ? 'Starting…' : 'Run now'}</button><button onClick={() => setSelectedId(routine.id)}>Edit</button></div>
        </article>
      })}
    </div>
    <footer><span>Routine files live in <code>routines/</code>, outside Git.</span></footer>
  </div>
}

function RoutineDetail({ routine, data, sessions, error, busy, onBack, onClose, onChange, onRun }: { routine: Routine; data: Data; sessions: ChatSession[]; error: string; busy: boolean; onBack: () => void; onClose: () => void; onChange: (values: Record<string, unknown>) => void; onRun: () => void }) {
  const set = (fields: Record<string, unknown>) => onChange({ fields })
  const openFile = () => api<Preview>(`/preview?path=${encodeURIComponent(routine.path)}`).then(setPreview).catch(() => {})
  // Text fields save on Enter or when leaving them; a change from elsewhere resets them.
  const commit = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.currentTarget.value = event.currentTarget.defaultValue; event.currentTarget.blur() } }
  const textField = (name: string, value: string | null | undefined, props: Record<string, unknown> = {}) => <input key={`${name}:${value ?? ''}`} defaultValue={value ?? ''} onKeyDown={commit} onBlur={event => { const next = event.currentTarget.value.trim(); if (next !== (value ?? '')) set({ [name]: next || null }) }} {...props} />
  const timed = ['daily', 'weekdays', 'weekly'].includes(routine.schedule)
  return <div className="files-panel tasks-panel routines-panel task-detail">
    <header><button className="task-back" onClick={onBack}><Icon name="back" size={14} />Routines</button><div>
      <button className="desk-icon" onClick={() => void openFile()} title="Open the routine file" aria-label="Open the routine file"><Icon name="edit" size={15} /></button>
      <button className="desk-icon" onClick={onClose} aria-label="Close routines" title="Close routines"><Icon name="close" size={17} /></button>
    </div></header>
    <div className="task-scroll">
      {error && <p className="desk-error-inline" role="alert">{error}</p>}
      {routine.error ? <div className="task-broken"><p>This routine file cannot be read: {routine.error}</p><button className="desk-secondary" onClick={() => void openFile()}>Open the file to fix it</button></div> : <>
        {textField('name', routine.name, { className: 'task-title-input', 'aria-label': 'Routine name', maxLength: 80 })}
        <div className="routine-run"><label className="routine-switch"><input type="checkbox" role="switch" checked={routine.enabled} onChange={event => onChange({ enabled: event.target.checked })} aria-label="Routine on" /><i /></label><span>{routine.enabled ? routine.next ? `On · next ${when(routine.next)}` : 'On · runs when you start it' : 'Off'}</span><button onClick={onRun} disabled={busy}>{busy ? 'Starting…' : 'Run now'}</button></div>
        <div className="task-fields">
          <label className="wide">Description{textField('description', routine.description, { 'aria-label': 'Description', maxLength: 300, placeholder: 'What it is for' })}</label>
        </div>
        <div className="task-status routine-schedule" role="group" aria-label="Schedule">{schedules.map(([value, label]) => <button key={value} aria-pressed={routine.schedule === value} onClick={() => set({ schedule: value, ...(['daily', 'weekdays', 'weekly'].includes(value) && !routine.time ? { time: '07:00' } : {}), ...(value === 'weekly' && !routine.days.length ? { days: ['mon'] } : {}), ...(value === 'cron' && !routine.cron ? { cron: '0 7 * * 1-5' } : {}) })}>{label}</button>)}</div>
        <div className="task-fields">
          {timed && <label>Time<input key={`time:${routine.time}`} type="time" aria-label="Time" defaultValue={routine.time || '07:00'} onBlur={event => { if (event.currentTarget.value && event.currentTarget.value !== routine.time) set({ time: event.currentTarget.value }) }} onKeyDown={commit} /></label>}
          {routine.schedule === 'hourly' && <label>Minute past the hour<input key={`minute:${routine.minute}`} type="number" aria-label="Minute past the hour" min={0} max={59} defaultValue={routine.minute ?? 0} onBlur={event => { const next = Number(event.currentTarget.value); if (next !== (routine.minute ?? 0)) set({ minute: next }) }} onKeyDown={commit} /></label>}
          {routine.schedule === 'cron' && <label className="wide">Cron line (minute hour day month weekday){textField('cron', routine.cron, { 'aria-label': 'Cron line', spellCheck: false, placeholder: '0 7 * * 1-5' })}</label>}
          {routine.schedule === 'weekly' && <div className="wide routine-days" role="group" aria-label="Days">{days.map(([day, label]) => <button key={day} aria-pressed={routine.days.includes(day)} onClick={() => { const next = routine.days.includes(day) ? routine.days.filter(item => item !== day) : [...routine.days, day]; if (next.length) set({ days: next }) }}>{label}</button>)}</div>}
          <label>Agent<select aria-label="Agent" value={routine.agent || 'claude'} onChange={event => set({ agent: event.target.value })}>{data.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.label}{agent.available ? '' : ' (not installed)'}</option>)}</select></label>
          <label>Effort<select aria-label="Effort" value={routine.effort || ''} onChange={event => set({ effort: event.target.value || null })}><option value="">Default</option>{['medium', 'high', 'xhigh', 'max'].map(effort => <option key={effort} value={effort}>{effort}</option>)}</select></label>
          <label className="wide">Working folder{textField('folder', routine.folder, { 'aria-label': 'Working folder', spellCheck: false, placeholder: `${data.repo} (this Workspace)` })}</label>
          <label className="wide routine-check"><input type="checkbox" checked={routine.catchUp !== false} onChange={event => set({ catchUp: event.target.checked })} />Catch up a run missed while Mr. Mak was closed</label>
        </div>
        <section className="task-source routine-permission" aria-label="Permissions">
          <h3>Permissions</h3>
          <label className="routine-check"><input type="radio" name="permission" checked={!routine.bypass} onChange={() => onChange({ bypass: false })} />Ask as usual. A run waits for you at a permission prompt; allow its commands in that folder's agent settings so it can finish alone.</label>
          <label className="routine-check"><input type="radio" name="permission" checked={routine.bypass} onChange={() => onChange({ bypass: true })} />Bypass permissions. The agent runs every command without asking. Allowed for this version of the file only; a change made outside this panel asks again.</label>
          {routine.bypassChanged && <p className="routine-warning">The file changed after you allowed bypass. Read the instructions, then choose Bypass again to allow this version.</p>}
        </section>
        <section className="task-notes" aria-label="Instructions">
          <h3>Instructions<button onClick={() => void openFile()}>Edit</button></h3>
          {routine.instructions.trim() ? <div className="routine-instructions"><MarkdownView text={routine.instructions} /></div> : <p className="task-empty">No instructions yet.</p>}
        </section>
        <section className="task-notes" aria-label="Recent runs">
          <h3>Recent runs</h3>
          {routine.runs.length ? <ul className="routine-runs">{routine.runs.map(run => { const state = runState(run, sessions); return <li key={run.id}><span>{when(run.at)}<small>{run.missed ? `due ${when(run.due)}` : trigger[run.trigger]}{run.bypass ? ' · bypass' : ''}</small></span><em className={state.tone}>{state.label}</em>{run.sessionId && sessions.some(item => item.id === run.sessionId) && <button className="routine-link" onClick={() => openChat(run.sessionId!)}>Open chat</button>}</li> })}</ul> : <p className="task-empty">No runs yet.</p>}
        </section>
        <p className="task-dates"><code>{routine.path}</code></p>
      </>}
    </div>
  </div>
}
