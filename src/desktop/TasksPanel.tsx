import { useEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { api, setPreview } from './client'
import { createTask, errorText, saveTask, takeRequestedTask, useTasks } from './taskStore'
import { Icon } from './Icons'
import { MarkdownView } from '../components/MarkdownDocument'
import { dueLabel, filterTasks, groupTasks, isImportant, isOpen, localDay, needsAttention } from '../lib/tasks'
import type { Task, TaskData, TaskLevel, TaskStatus, TaskView } from '../lib/tasks'
import type { Preview } from './types'
import './tasks.css'

export function TaskCount() {
  const { data } = useTasks()
  const today = localDay()
  const count = data?.tasks.filter(task => needsAttention(task, today)).length || 0
  return count ? <b className="rail-count" aria-label={`${count} tasks need attention`}>{count > 99 ? '99+' : count}</b> : null
}

const views: [TaskView, string][] = [['open', 'Open'], ['review', 'Needs review'], ['done', 'Done'], ['dismissed', 'Dismissed'], ['all', 'All']]
const statuses: [TaskStatus, string][] = [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done'], ['dismissed', 'Dismissed']]
const levels: TaskLevel[] = ['high', 'medium', 'low']
const remembered = () => { try { return JSON.parse(localStorage.getItem('mrmak.tasks.filters') || '{}') as Record<string, string> } catch { return {} } }
const withCurrent = (items: string[], current?: string | null) => current && !items.includes(current) ? [...items, current] : items

export default function TasksPanel({ onClose }: { onClose: () => void }) {
  const { data, error } = useTasks()
  const [filters, setFilters] = useState(() => ({ view: 'open' as TaskView, project: 'all', person: 'all', ...remembered() }))
  const [query, setQuery] = useState('')
  const [title, setTitle] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(takeRequestedTask)
  const [notice, setNotice] = useState('')
  // A task ticked in the list stays in its place, struck through, until the view
  // changes, so a slip of the mouse can be undone where it happened.
  const [ticked, setTicked] = useState<Set<string>>(() => new Set())
  // A task opened from a link, the board or a card while the panel is open.
  useEffect(() => {
    const open = () => { const id = takeRequestedTask(); if (id) { setSelectedId(id); setNotice('') } }
    window.addEventListener('mrmak-open-task', open)
    return () => window.removeEventListener('mrmak-open-task', open)
  }, [])
  useEffect(() => { try { localStorage.setItem('mrmak.tasks.filters', JSON.stringify(filters)) } catch { /* The filters reset next time. */ } }, [filters])
  const today = localDay()
  const tasks = data?.tasks || []
  const projects = data?.projects || []
  const projectTitle = (id?: string | null) => projects.find(project => project.id === id)?.title || id || ''
  const selected = tasks.find(task => task.id === selectedId)
  const shown = filterTasks(tasks, { ...filters, query }, ticked)
  const groups = groupTasks(shown, filters.view, today, ticked)
  const counts = Object.fromEntries(views.map(([view]) => [view, filterTasks(tasks, { ...filters, view, query: '' }).length]))
  const set = (name: keyof typeof filters, value: string) => { setTicked(new Set()); setFilters(current => ({ ...current, [name]: value })) }
  const tick = (task: Task) => {
    if (task.status !== 'done') setTicked(current => new Set([...current, task.id]))
    update(task, { status: task.status === 'done' ? 'todo' : 'done' })
  }
  const update = (task: Task, fields: Partial<Task>) => { setNotice(''); saveTask(task.id, fields).catch(error => setNotice(errorText(error))) }
  const add = async () => {
    const text = title.trim()
    if (!text) return
    setNotice('')
    try {
      const task = await createTask({ title: text, ...(filters.project !== 'all' && filters.project !== 'none' ? { project: filters.project } : {}) })
      setTitle('')
      if (!filterTasks([task], { ...filters, query: '' }).length) setNotice(`Added “${task.title}”. The current filters hide it.`)
    } catch (error) { setNotice(errorText(error)) }
  }
  if (selectedId && data && !selected) return <div className="files-panel tasks-panel"><header><button className="task-back" onClick={() => setSelectedId(null)}><Icon name="back" size={14} />Tasks</button></header><p className="task-empty task-missing">There is no task “{selectedId}”. It may have been renamed or removed.</p></div>
  if (selected) return <TaskDetail key={selected.id} task={selected} data={data!} notice={notice} onBack={() => { setSelectedId(null); setNotice('') }} onClose={onClose} onChange={fields => update(selected, fields)} />
  const visibleProjects = projects.filter(project => project.status !== 'archived' || tasks.some(task => task.project === project.id))
  const people = withCurrent(data?.settings.people || [], filters.person === 'all' ? null : filters.person)
  return <div className="files-panel tasks-panel">
    <header><h2>Tasks{data && <small>{tasks.filter(isOpen).length} open</small>}</h2><div>
      <button className="desk-icon" onClick={() => { setPreview(null); location.hash = '#/tasks' }} aria-label="Open the task board" title="Open the task board"><Icon name="board" size={16} /></button>
      <button className="desk-icon" onClick={onClose} aria-label="Close tasks" title="Close tasks"><Icon name="close" size={17} /></button>
    </div></header>
    <form className="task-add" onSubmit={event => { event.preventDefault(); void add() }}>
      <Icon name="plus" size={14} /><input value={title} onChange={event => setTitle(event.target.value)} placeholder={filters.project !== 'all' && filters.project !== 'none' ? `Add a task to ${projectTitle(filters.project)}…` : 'Add a task…'} aria-label="New task title" maxLength={200} />
    </form>
    <div className="task-filters">
      <label>Show<select aria-label="Which tasks" value={filters.view} onChange={event => set('view', event.target.value)}>{views.map(([view, label]) => <option key={view} value={view}>{label} ({counts[view]})</option>)}</select></label>
      <label>Project<select aria-label="Filter tasks by project" value={filters.project} onChange={event => set('project', event.target.value)}><option value="all">All projects</option><option value="none">No project</option>{visibleProjects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label>
      {people.length > 0 && <label>Person<select aria-label="Filter tasks by person" value={filters.person} onChange={event => set('person', event.target.value)}><option value="all">Everyone</option>{people.map(person => <option key={person} value={person}>{person}</option>)}</select></label>}
    </div>
    <div className="file-filter"><Icon name="search" size={14} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a task…" aria-label="Find a task" /></div>
    <div className="task-scroll">
      {(error || notice) && <p className="desk-error-inline" role="alert">{notice || error}</p>}
      {!data && !error && <p className="task-empty">Reading tasks…</p>}
      {data && !tasks.length && <p className="task-empty">No tasks yet. Add one above, or ask an agent to add one; agents use <code>node scripts/tasks.mjs</code>.</p>}
      {data && tasks.length > 0 && !groups.length && <p className="task-empty">No tasks match these filters.</p>}
      {groups.map(group => <section key={group.key} className={`task-group ${group.key}`} aria-label={group.label}>
        <h3>{group.label}<small>{group.tasks.length}</small></h3>
        <ul>{group.tasks.map(task => <li key={task.id} className={`task-row ${task.status}${isImportant(task) ? ' important' : ''}${task.error ? ' broken' : ''}`}>
          <input type="checkbox" checked={task.status === 'done'} disabled={!!task.error} onChange={() => tick(task)} aria-label={`${task.status === 'done' ? 'Reopen' : 'Finish'} ${task.title}`} />
          <button className="task-open" onClick={() => { setSelectedId(task.id); setNotice('') }}>
            <span>{task.title}</span>
            <small>{[task.error ? 'Cannot be read' : '', task.status === 'doing' ? 'Doing' : '', task.due && isOpen(task) ? dueLabel(task.due, today) : '', projectTitle(task.project), task.assignee && task.assignee !== data?.settings.defaultAssignee ? task.assignee : '', task.type === 'email' ? 'Email' : ''].filter(Boolean).join(' · ')}</small>
          </button>
          {isImportant(task) && isOpen(task) && <i className="task-flag" title={`${task.urgency === 'high' ? 'Urgent' : ''}${task.urgency === 'high' && task.importance === 'high' ? ' and important' : task.importance === 'high' ? 'Important' : ''}`} />}
        </li>)}</ul>
      </section>)}
    </div>
    <footer><span>Task files live in <code>tasks/</code>, outside Git.</span></footer>
  </div>
}

function TaskDetail({ task, data, notice, onBack, onClose, onChange }: { task: Task; data: TaskData; notice: string; onBack: () => void; onClose: () => void; onChange: (fields: Partial<Task>) => void }) {
  // Title and categories are typed freely and saved on Enter or when leaving the
  // field; a saved change from elsewhere replaces them (their key changes).
  const today = localDay()
  const openNote = () => api<Preview>(`/preview?path=${encodeURIComponent(task.path)}`).then(setPreview).catch(() => {})
  const commit = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur()
    if (event.key === 'Escape') { event.currentTarget.value = event.currentTarget.defaultValue; onBack() }
  }
  const categoryText = task.categories.join(', ')
  const projects = data.projects.filter(project => project.status !== 'archived' || project.id === task.project)
  const source = task.source || {}
  const received = source.received && !Number.isNaN(Date.parse(source.received)) ? new Date(source.received).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : source.received
  return <div className="files-panel tasks-panel task-detail" onKeyDown={event => { if (event.key === 'Escape' && (event.target as Element).tagName !== 'INPUT') onBack() }}>
    <header><button className="task-back" onClick={onBack}><Icon name="back" size={14} />Tasks</button><div>
      <button className="desk-icon" onClick={() => void openNote()} title="Open the task file" aria-label="Open the task file"><Icon name="edit" size={15} /></button>
      <button className="desk-icon" onClick={onClose} aria-label="Close tasks" title="Close tasks"><Icon name="close" size={17} /></button>
    </div></header>
    <div className="task-scroll">
      {notice && <p className="desk-error-inline" role="alert">{notice}</p>}
      {task.error ? <div className="task-broken"><p>This task file cannot be read: {task.error}</p><button className="desk-secondary" onClick={() => void openNote()}>Open the file to fix it</button></div> : <>
        <input key={task.title} className="task-title-input" aria-label="Task title" defaultValue={task.title} maxLength={200} onKeyDown={commit} onBlur={event => { const value = event.currentTarget.value.trim(); if (value && value !== task.title) onChange({ title: value }); else event.currentTarget.value = task.title }} />
        <div className="task-status" role="group" aria-label="Status">{statuses.map(([status, label]) => <button key={status} aria-pressed={task.status === status} onClick={() => onChange({ status })}>{label}</button>)}</div>
        {task.needsReview && <div className="task-review"><p>Filed by a routine without a sure project. Choose one, then mark it reviewed.</p><button onClick={() => onChange({ needsReview: false })}>Reviewed</button></div>}
        <div className="task-fields">
          <label>Project<select value={task.project || ''} onChange={event => onChange({ project: event.target.value || null })}><option value="">No project</option>{projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}{task.project && !projects.some(project => project.id === task.project) && <option value={task.project}>{task.project}</option>}</select></label>
          <label>Due<input type="date" value={task.due || ''} onChange={event => onChange({ due: event.target.value || null })} />{task.due && isOpen(task) && <small className={task.due < today ? 'late' : ''}>{dueLabel(task.due, today)}</small>}</label>
          <label>Urgency<select value={task.urgency || ''} onChange={event => onChange({ urgency: (event.target.value || null) as TaskLevel | null })}><option value="">Not set</option>{levels.map(level => <option key={level} value={level}>{level[0].toUpperCase() + level.slice(1)}</option>)}</select></label>
          <label>Importance<select value={task.importance || ''} onChange={event => onChange({ importance: (event.target.value || null) as TaskLevel | null })}><option value="">Not set</option>{levels.map(level => <option key={level} value={level}>{level[0].toUpperCase() + level.slice(1)}</option>)}</select></label>
          <label>Area<select value={task.area || ''} onChange={event => onChange({ area: event.target.value || null })}><option value="">Not set</option>{withCurrent(data.settings.areas, task.area).map(area => <option key={area} value={area}>{area}</option>)}</select></label>
          <label>Person<select value={task.assignee || ''} onChange={event => onChange({ assignee: event.target.value || null })}><option value="">Nobody</option>{withCurrent(data.settings.people, task.assignee).map(person => <option key={person} value={person}>{person}</option>)}</select></label>
          <label className="wide">Categories<input key={categoryText} defaultValue={categoryText} list="task-categories" placeholder="Finance, Admin" onKeyDown={commit} onBlur={event => { const next = event.currentTarget.value.split(',').map(item => item.trim()).filter(Boolean); if (next.join(', ') !== categoryText) onChange({ categories: next }) }} /></label>
          <datalist id="task-categories">{data.settings.categories.map(category => <option key={category} value={category} />)}</datalist>
        </div>
        {(source.from || source.link) && <section className="task-source" aria-label="Email">
          <h3>Email</h3>
          {source.from && <p>{source.from}</p>}
          {source.subject && <p className="task-subject">{source.subject}</p>}
          <small>{[received, source.account, source.followUps?.length ? `${source.followUps.length} follow-up${source.followUps.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')}</small>
          {source.link && /^https?:\/\//.test(source.link) && <a href={source.link} target="_blank" rel="noreferrer">Open the email <Icon name="external" size={12} /></a>}
        </section>}
        <section className="task-notes" aria-label="Notes">
          <h3>Notes<button onClick={() => void openNote()}>Edit</button></h3>
          {task.body.trim() ? <MarkdownView text={task.body} /> : <p className="task-empty">No notes. Edit opens the task file, where you can write below its fields.</p>}
        </section>
        <p className="task-dates">{[task.created && `Added ${new Date(task.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`, task.completed && `${task.status === 'done' ? 'Done' : 'Dismissed'} ${new Date(task.completed).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, task.type === 'email' ? 'from email' : task.type === 'agent' ? 'by an agent' : ''].filter(Boolean).join(' · ')}<br /><code>{task.id}</code></p>
      </>}
    </div>
  </div>
}
