// Grouping and labels for the Tasks panel. The task files themselves are read and
// written by the service (desktop/service/tasks.mjs).
export type TaskStatus = 'todo' | 'doing' | 'done' | 'dismissed'
export type TaskLevel = 'high' | 'medium' | 'low'
export interface TaskSource { from?: string; account?: string; subject?: string; received?: string; messageId?: string; link?: string; followUps?: string[] }
export interface Task {
  id: string; path: string; revision: string; title: string; status: TaskStatus; project?: string | null; area?: string | null
  assignee?: string | null; categories: string[]; urgency?: TaskLevel | null; importance?: TaskLevel | null; due?: string | null
  needsReview: boolean; type: 'manual' | 'email' | 'agent'; source: TaskSource; links: string[]
  created?: string | null; updated?: string | null; completed?: string | null; body: string; error?: string
}
export interface TaskProject { id: string; title: string; status: string; pinned: boolean; area: string | null; matchHints: string[] }
export interface TaskSettings { areas: string[]; categories: string[]; people: string[]; defaultAssignee: string | null }
export interface TaskData { tasks: Task[]; settings: TaskSettings; projects: TaskProject[] }
export type TaskView = 'open' | 'review' | 'done' | 'dismissed' | 'all'
export interface TaskGroup { key: string; label: string; tasks: Task[] }

const pad = (value: number) => String(value).padStart(2, '0')
export const localDay = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const dayNumber = (value: string) => { const [year, month, day] = value.split('-').map(Number); return Date.UTC(year, month - 1, day) / 86400000 }
export const daysFrom = (today: string, due: string) => Math.round(dayNumber(due) - dayNumber(today))
export const isOpen = (task: Task) => task.status === 'todo' || task.status === 'doing'
export const isImportant = (task: Task) => task.urgency === 'high' || task.importance === 'high'
/** Tasks that ask for attention now: overdue, due today, or waiting to be filed. */
export const needsAttention = (task: Task, today: string) => isOpen(task) && (task.needsReview || (!!task.due && daysFrom(today, task.due) <= 0))

export function dueLabel(due: string, today: string) {
  const days = daysFrom(today, due)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days < 0) return days === -1 ? 'Yesterday' : `${-days} days overdue`
  const [year, month, day] = due.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return days < 7 ? date.toLocaleDateString('en-GB', { weekday: 'long' }) : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year !== Number(today.slice(0, 4)) ? { year: 'numeric' } : {}) })
}

const rank = (task: Task) => (task.urgency === 'high' ? 0 : task.urgency === 'medium' ? 1 : 2) + (task.importance === 'high' ? 0 : task.importance === 'medium' ? 0.5 : 1)
const byDue = (a: Task, b: Task) => (a.due || '9999').localeCompare(b.due || '9999') || rank(a) - rank(b) || (b.created || '').localeCompare(a.created || '')
const byFinished = (a: Task, b: Task) => (b.completed || b.updated || '').localeCompare(a.completed || a.updated || '')

/** `keep`: tasks just finished from the list, still shown where they were. */
export function filterTasks(tasks: Task[], { view, project, person, query }: { view: TaskView; project: string; person: string; query: string }, keep?: Set<string>) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return tasks.filter(task => {
    const open = isOpen(task) || !!keep?.has(task.id)
    if (view === 'open' && !open) return false
    if (view === 'review' && !(open && task.needsReview)) return false
    if ((view === 'done' || view === 'dismissed') && task.status !== view) return false
    if (project === 'none' ? !!task.project : project !== 'all' && task.project !== project) return false
    if (person !== 'all' && (task.assignee || '') !== person) return false
    const text = `${task.title} ${task.source?.from || ''} ${task.source?.subject || ''} ${task.categories.join(' ')} ${task.area || ''}`.toLowerCase()
    return words.every(word => text.includes(word))
  })
}

/** Open tasks fall into the first group that fits; finished ones are listed newest first. */
export function groupTasks(tasks: Task[], view: TaskView, today: string, keep?: Set<string>): TaskGroup[] {
  if (view === 'done' || view === 'dismissed') return [{ key: view, label: view === 'done' ? 'Done' : 'Dismissed', tasks: [...tasks].sort(byFinished) }]
  const groups: TaskGroup[] = [
    { key: 'review', label: 'Needs review', tasks: [] }, { key: 'overdue', label: 'Overdue', tasks: [] }, { key: 'today', label: 'Today', tasks: [] },
    { key: 'week', label: 'Next 7 days', tasks: [] }, { key: 'later', label: 'Later', tasks: [] }, { key: 'nodate', label: 'No date', tasks: [] },
    { key: 'finished', label: 'Done and dismissed', tasks: [] },
  ]
  const group = (key: string) => groups.find(item => item.key === key)!.tasks
  for (const task of tasks) {
    if (!isOpen(task) && !keep?.has(task.id)) group('finished').push(task)
    else if (task.needsReview) group('review').push(task)
    else if (!task.due) group('nodate').push(task)
    else {
      const days = daysFrom(today, task.due)
      group(days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 7 ? 'week' : 'later').push(task)
    }
  }
  for (const item of groups) item.tasks.sort(item.key === 'finished' ? byFinished : byDue)
  return groups.filter(item => item.tasks.length)
}
