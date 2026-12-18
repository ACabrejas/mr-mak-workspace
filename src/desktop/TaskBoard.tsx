import { useState } from 'react'
import type { DragEvent } from 'react'
import { createTask, errorText, openTask, saveTask, useTasks } from './taskStore'
import { daysFrom, dueLabel, filterTasks, isImportant, localDay } from '../lib/tasks'
import type { Task, TaskStatus } from '../lib/tasks'
import { Icon } from './Icons'
import './tasks.css'

// The full board in the Workspace area: every task, or one project's on its card's
// Tasks tab. Cards move between columns by drag and drop; a click opens the task
// in the Tasks panel, where every field can be changed.
const columns: [TaskStatus, string][] = [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']]
const rank = (task: Task) => (task.needsReview ? 0 : 4) + (task.urgency === 'high' ? 0 : task.urgency === 'medium' ? 1 : 2) + (task.importance === 'high' ? 0 : 1)
const order = (status: TaskStatus) => (a: Task, b: Task) => status === 'done'
  ? (b.completed || '').localeCompare(a.completed || '')
  : Number(!a.needsReview) - Number(!b.needsReview) || (a.due || '9999').localeCompare(b.due || '9999') || rank(a) - rank(b)

export default function TaskBoard({ project }: { project?: string }) {
  const { data, error } = useTasks()
  const [person, setPerson] = useState('all')
  const [area, setArea] = useState('all')
  const [scope, setScope] = useState(project || 'all')
  const [query, setQuery] = useState('')
  const [title, setTitle] = useState('')
  const [allDone, setAllDone] = useState(false)
  const [notice, setNotice] = useState('')
  const [over, setOver] = useState<TaskStatus | null>(null)
  const today = localDay()
  const projects = data?.projects || []
  const projectTitle = (id?: string | null) => projects.find(item => item.id === id)?.title || id || ''
  const tasks = filterTasks(data?.tasks || [], { view: 'all', project: project || scope, person, query })
    .filter(task => area === 'all' || (task.area || '') === area)
  const visible = (status: TaskStatus) => tasks.filter(task => task.status === status && (status !== 'done' || allDone || !task.completed || daysFrom(task.completed.slice(0, 10), today) <= 14)).sort(order(status))
  const hiddenDone = tasks.filter(task => task.status === 'done').length - visible('done').length
  const move = (id: string, status: TaskStatus) => { setNotice(''); saveTask(id, { status }).catch(failure => setNotice(errorText(failure))) }
  const drop = (event: DragEvent, status: TaskStatus) => {
    event.preventDefault(); setOver(null)
    const id = event.dataTransfer.getData('application/x-mrmak-task')
    const task = data?.tasks.find(item => item.id === id)
    if (task && task.status !== status) move(id, status)
  }
  const add = async () => {
    if (!title.trim()) return
    try { await createTask({ title: title.trim(), ...(project || (scope !== 'all' && scope !== 'none') ? { project: project || scope } : {}) }); setTitle(''); setNotice('') }
    catch (failure) { setNotice(errorText(failure)) }
  }
  const areas = data?.settings.areas || []
  const people = data?.settings.people || []
  return <section className={`task-board${project ? ' in-card' : ''}`} aria-label={project ? `Tasks of ${projectTitle(project)}` : 'Task board'}>
    <header className="task-board-head">
      {!project && <h1>Tasks</h1>}
      <form className="task-add" onSubmit={event => { event.preventDefault(); void add() }}>
        <Icon name="plus" size={14} /><input value={title} maxLength={200} onChange={event => setTitle(event.target.value)} aria-label="New task title" placeholder={project ? `Add a task to ${projectTitle(project)}…` : 'Add a task…'} />
      </form>
      <div className="task-board-filters">
        {!project && <select aria-label="Filter the board by project" value={scope} onChange={event => setScope(event.target.value)}><option value="all">All projects</option><option value="none">No project</option>{projects.filter(item => item.status !== 'archived' || data?.tasks.some(task => task.project === item.id)).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>}
        {areas.length > 0 && <select aria-label="Filter the board by area" value={area} onChange={event => setArea(event.target.value)}><option value="all">All areas</option>{areas.map(item => <option key={item} value={item}>{item}</option>)}</select>}
        {people.length > 0 && <select aria-label="Filter the board by person" value={person} onChange={event => setPerson(event.target.value)}><option value="all">Everyone</option>{people.map(item => <option key={item} value={item}>{item}</option>)}</select>}
        <label className="task-board-find"><Icon name="search" size={13} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Find…" aria-label="Find a task on the board" /></label>
      </div>
    </header>
    {(notice || error) && <p className="desk-error-inline" role="alert">{notice || error}</p>}
    {!data && !error && <p className="task-empty">Reading tasks…</p>}
    {data && <div className="task-columns">
      {columns.map(([status, label]) => {
        const items = visible(status)
        return <div key={status} className={`task-column ${status}${over === status ? ' drop' : ''}`} aria-label={label}
          onDragOver={event => { if (event.dataTransfer.types.includes('application/x-mrmak-task')) { event.preventDefault(); setOver(status) } }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null) }}
          onDrop={event => drop(event, status)}>
          <h2>{label}<small>{items.length}</small></h2>
          <ul>{items.map(task => <li key={task.id}>
            <button className={`task-card${isImportant(task) && status !== 'done' ? ' important' : ''}${task.error ? ' broken' : ''}`} draggable={!task.error}
              onDragStart={event => { event.dataTransfer.setData('application/x-mrmak-task', task.id); event.dataTransfer.effectAllowed = 'move' }}
              onClick={() => openTask(task.id)}>
              <span className="task-card-title">{task.title}</span>
              <span className="task-card-meta">
                {task.needsReview && <em className="review">Needs review</em>}
                {task.error && <em className="late">Cannot be read</em>}
                {task.due && status !== 'done' && <em className={daysFrom(today, task.due) < 0 ? 'late' : daysFrom(today, task.due) === 0 ? 'today' : ''}>{dueLabel(task.due, today)}</em>}
                {!project && task.project && <em>{projectTitle(task.project)}</em>}
                {task.assignee && task.assignee !== data.settings.defaultAssignee && <em>{task.assignee}</em>}
                {task.type === 'email' && <em>Email</em>}
              </span>
            </button>
          </li>)}</ul>
          {!items.length && <p className="task-column-empty">{status === 'doing' ? 'Drag a task here when you start it.' : status === 'done' ? 'Finished tasks land here.' : 'Nothing to do.'}</p>}
          {status === 'done' && (hiddenDone > 0 || allDone) && <button className="task-more" onClick={() => setAllDone(value => !value)}>{allDone ? 'Show the last two weeks' : `Show ${hiddenDone} older`}</button>}
        </div>
      })}
    </div>}
  </section>
}
