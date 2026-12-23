import { useEffect, useRef, useState } from 'react'
import { api } from './client'
import { AgentLogo, Icon } from './Icons'
import type { ChatSession } from './types'
import './GeminiSubagents.css'

interface GeminiJob {
  id: string
  model: string
  prompt: string
  status: 'running' | 'completed' | 'failed' | 'cancelled'
  step: string
  result: string
  startedAt: string
}

const message = (error: unknown) => error instanceof Error ? error.message : String(error)

export default function GeminiSubagents({ session, connected }: { session: ChatSession; connected: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [jobs, setJobs] = useState<GeminiJob[]>([])
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState('')
  const [prompt, setPrompt] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [modelError, setModelError] = useState('')
  const path = `/sessions/${session.id}/gemini`

  useEffect(() => {
    if (!open || !connected) return
    let stopped = false
    api<{ models: string[] }>(path + '?models=1').then(({ models }) => {
      if (stopped) return
      setModels(models)
      setModel(previous => models.includes(previous) ? previous : '')
      setModelError(models.length ? '' : 'Antigravity returned no Gemini models.')
    }).catch(error => { if (!stopped) setModelError(message(error)) })
    return () => { stopped = true }
  }, [open, connected, path])

  // Keep prior results available even if model discovery fails. Refresh immediately
  // after a start or cancellation without racing a poll from before that action.
  useEffect(() => {
    if (!open || !connected || pending) return
    let stopped = false, timer = 0
    async function refresh() {
      try {
        const { jobs } = await api<{ jobs: GeminiJob[] }>(path)
        if (!stopped) { setJobs(jobs); setReadError('') }
      } catch (error) { if (!stopped) setReadError(message(error)) }
      if (!stopped) timer = window.setTimeout(refresh, 2500)
    }
    void refresh()
    return () => { stopped = true; clearTimeout(timer) }
  }, [open, connected, pending, path])

  async function submit(cancelId?: string) {
    if (pending) return
    setPending(cancelId || 'start')
    setError('')
    try {
      if (cancelId) await api(`${path}/${cancelId}/cancel`, {})
      else {
        await api(path, { model, prompt: prompt.trim() })
        setPrompt('')
      }
    } catch (error) { setError(message(error)) }
    finally { setPending('') }
  }

  return <>
    <button className="gemini-launch" aria-haspopup="dialog" aria-label="Gemini subagents"
      onClick={() => { setOpen(true); dialog.current?.showModal() }}>
      <AgentLogo agent="antigravity" size={13} />Gemini
    </button>
    <dialog className="desk-dialog gemini-dialog" ref={dialog} aria-label="Gemini subagents"
      onClose={() => setOpen(false)} onKeyDown={event => event.stopPropagation()}>
      <div className="desk-dialog-heading">
        <div><span className="desk-eyebrow">ANTIGRAVITY CLI</span><h2>Gemini subagents</h2></div>
        <button className="desk-icon" aria-label="Close Gemini subagents" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </div>
      <p>Uses your Antigravity quota. The subagent shares this chat’s working folder and receives the task you enter here.</p>
      <code>{session.cwd}</code>
      <form onSubmit={event => { event.preventDefault(); void submit() }}>
        <label className="desk-field">Gemini model
          <select required value={model} disabled={!models.length || !!pending} onChange={event => setModel(event.target.value)}>
            <option value="">{models.length ? 'Choose a model and effort' : modelError ? 'Models unavailable' : 'Loading models…'}</option>
            {models.map(id => <option key={id} value={id}>{id}</option>)}
          </select>
        </label>
        <label className="desk-field">Task
          <textarea required rows={3} disabled={pending === 'start'} value={prompt} onChange={event => setPrompt(event.target.value)}
            placeholder="Describe the work, files in scope and checks to run." />
        </label>
        <button className="desk-primary" disabled={!connected || session.status !== 'running' || !!pending || !!modelError || !model || !prompt.trim()}>
          {pending === 'start' ? 'Starting…' : 'Start subagent'}<Icon name="arrow" size={14} />
        </button>
      </form>
      {!connected && <p role="status">Reconnecting to Mr. Mak…</p>}
      {[...new Set([error, readError, modelError].filter(Boolean))].map(text => <p key={text} role="alert">{text}</p>)}
      {jobs.map(job => <article key={job.id} className="gemini-job">
        <header><strong>{job.model}</strong><span data-state={job.status}>{job.status}</span>
          {job.status === 'running' && <button disabled={!connected || !!pending} onClick={() => submit(job.id)}>
            {pending === job.id ? 'Cancelling…' : 'Cancel'}
          </button>}
        </header>
        <p>{job.prompt}</p>
        {job.status === 'running' ? <p role="status">{job.step}</p> :
          <pre role={job.status === 'failed' ? 'alert' : undefined}>{job.result || job.step}</pre>}
      </article>)}
    </dialog>
  </>
}
