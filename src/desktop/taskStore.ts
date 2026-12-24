import { useEffect, useSyncExternalStore } from 'react'
import { api, isDesktop, onServiceEvent } from './client'
import type { Task, TaskData } from '../lib/tasks'
import { isReportOrigin } from '../lib/report-origin'

// One copy of the task list for the panel, the board, card tabs and the rail's
// count, reloaded when a task file changes on disk (the app, an agent or a routine
// wrote it). Only the desktop app has the local service behind it.
let state: { data: TaskData | null; error: string } = { data: null, error: '' }
const listeners = new Set<() => void>()
let generation = 0, started = false
export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)
const publish = (next: Partial<typeof state>) => { state = { ...state, ...next }; listeners.forEach(listener => listener()) }
export async function loadTasks() {
  const request = ++generation
  try { const data = await api<TaskData>('/tasks'); if (request === generation) publish({ data, error: '' }) }
  catch (error) { if (request === generation) publish({ error: errorText(error) }) }
}
export const putTask = (task: Task) => { if (state.data) publish({ data: { ...state.data, tasks: state.data.tasks.some(item => item.id === task.id) ? state.data.tasks.map(item => item.id === task.id ? task : item) : [...state.data.tasks, task] } }) }
function start() {
  if (started || !isDesktop) return
  started = true
  onServiceEvent(event => { if (event.type === 'tasks-changed' || event.type === 'connected') void loadTasks() })
  window.addEventListener('mrmak-workspace-changed', () => void loadTasks())
  // A `task:` link on a report page (on its folder's own port) asks the app to open that task.
  window.addEventListener('message', event => {
    const data = event.data as { type?: string; id?: unknown }
    if (data?.type !== 'mrmak:open-task' || typeof data.id !== 'string') return
    if (!isReportOrigin(event.origin)) return
    openTask(data.id)
  })
  void loadTasks()
}
export function useTasks() {
  useEffect(start, [])
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => state)
}

// Changes go out one at a time, each with the newest revision of its task.
let saving: Promise<unknown> = Promise.resolve()
export function saveTask(id: string, fields: Partial<Task>) {
  const result = saving.then(async () => {
    const current = state.data?.tasks.find(task => task.id === id)
    if (!current) throw new Error('This task is no longer there.')
    try { const task = await api<Task>('/tasks', { id, revision: current.revision, fields }, 'PATCH'); putTask(task); return task }
    catch (error) { void loadTasks(); throw error }
  })
  saving = result.catch(() => {})
  return result
}
export async function createTask(fields: Partial<Task>) {
  const task = await api<Task>('/tasks', { fields })
  putTask(task)
  return task
}

// Opening a task shows it in the Tasks panel. The panel may not be mounted yet,
// so the request waits here until it takes it.
let requested: string | null = null
export function openTask(id: string) {
  requested = id.replace(/^task:/, '')
  window.dispatchEvent(new CustomEvent('mrmak-open-task', { detail: requested }))
}
export function takeRequestedTask() { const id = requested; requested = null; return id }
/** A Markdown or report link to a task: `task:<id>`. */
export const taskLink = (href?: string) => href?.startsWith('task:') ? href.slice(5) : null
