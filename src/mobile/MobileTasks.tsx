import { useCallback, useEffect, useState } from 'react'
import { Icon } from '../desktop/Icons'
import { MarkdownView } from '../components/MarkdownDocument'
import { dueLabel, filterTasks, groupTasks, isImportant, isOpen, localDay } from '../lib/tasks'
import type { Task, TaskData } from '../lib/tasks'
import { mobileApi, onMobileEvent } from './client'
import './mobile-tasks.css'

// Tasks on the phone: the open list, a quick add, ticking off and the notes with
// their links. Fields beyond status, date and review stay on the computer.
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

export default function MobileTasks({ active }: { active: boolean }) {
  const [data, setData] = useState<TaskData | null>(null)
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(() => new Set())
  const load = useCallback(() => mobileApi<TaskData>('/tasks').then(next => { setData(next); setError('') }).catch(failure => setError(errorText(failure))), [])
  useEffect(() => {
    if (!active) return
    void load()
    return onMobileEvent(event => { if (event.type === 'tasks-changed' || event.type === 'connected') void load() })
  }, [active, load])
  const today = localDay()
  const projectTitle = (id?: string | null) => data?.projects.find(project => project.id === id)?.title || id || ''
  const change = async (task: Task, fields: Partial<Task>) => {
    setError('')
    try { const next = await mobileApi<Task>('/tasks/update', { id: task.id, revision: task.revision, fields }); setData(current => current && { ...current, tasks: current.tasks.map(item => item.id === next.id ? next : item) }) }
    catch (failure) { setError(errorText(failure)); void load() }
  }
  const tick = (task: Task) => { if (task.status !== 'done') setTicked(current => new Set([...current, task.id])); void change(task, { status: task.status === 'done' ? 'todo' : 'done' }) }
  const add = async () => {
    if (!title.trim()) return
    try { const task = await mobileApi<Task>('/tasks', { title: title.trim() }); setData(current => current && { ...current, tasks: [...current.tasks, task] }); setTitle('') }
    catch (failure) { setError(errorText(failure)) }
  }
  const groups = groupTasks(filterTasks(data?.tasks || [], { view: 'open', project: 'all', person: 'all', query }, ticked), 'open', today, ticked)
  return <main className="mobile-tasks">
    <form className="mobile-search mobile-task-add" onSubmit={event => { event.preventDefault(); void add() }}><Icon name="plus" size={17} /><input aria-label="New task title" placeholder="Add a task…" value={title} maxLength={200} onChange={event => setTitle(event.target.value)} /></form>
    <label className="mobile-search"><Icon name="search" size={17} /><input aria-label="Find a task" placeholder="Find a task…" value={query} onChange={event => setQuery(event.target.value)} /></label>
    {error && <p className="mobile-error" role="alert">{error}</p>}
    {!data && !error && <p className="mobile-list-empty">Reading tasks…</p>}
    {data && !groups.length && <p className="mobile-list-empty">{query ? 'No matching tasks.' : 'Nothing to do.'}</p>}
    {groups.map(group => <section key={group.key} className={`mobile-task-group ${group.key}`} aria-label={group.label}>
      <h2>{group.label}<small>{group.tasks.length}</small></h2>
      {group.tasks.map(task => <article key={task.id} className={`mobile-task ${task.status}${isImportant(task) && isOpen(task) ? ' important' : ''}`}>
        <div className="mobile-task-row">
          <input type="checkbox" checked={task.status === 'done'} disabled={!!task.error} onChange={() => tick(task)} aria-label={`${task.status === 'done' ? 'Reopen' : 'Finish'} ${task.title}`} />
          <button onClick={() => setOpen(open === task.id ? null : task.id)} aria-expanded={open === task.id}>
            <strong>{task.title}</strong>
            <small>{[task.due && isOpen(task) ? dueLabel(task.due, today) : '', projectTitle(task.project), task.type === 'email' ? 'Email' : ''].filter(Boolean).join(' · ')}</small>
          </button>
        </div>
        {open === task.id && <div className="mobile-task-detail">
          {task.needsReview && <p className="mobile-task-review">Filed without a sure project.<button onClick={() => void change(task, { needsReview: false })}>Reviewed</button></p>}
          {task.source?.from && <p className="mobile-task-from">{task.source.from}{task.source.subject ? ` · ${task.source.subject}` : ''}</p>}
          {task.body.trim() ? <MarkdownView text={task.body} /> : <p className="mobile-task-from">No notes.</p>}
          <div className="mobile-task-actions">
            <label>Due<input type="date" value={task.due || ''} onChange={event => void change(task, { due: event.target.value || null })} /></label>
            {isOpen(task) && <button onClick={() => void change(task, { status: 'dismissed' })}>Dismiss</button>}
          </div>
        </div>}
      </article>)}
    </section>)}
    <p className="mobile-list-foot">Change projects and the rest on your computer.</p>
  </main>
}
