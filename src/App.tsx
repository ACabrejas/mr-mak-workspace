import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { WorkspaceEntity } from './types'
import { useWorkspace, archiveCutoff } from './lib/workspace'
import { parseHash, entityHash, resolveStep, tasksHash, type Route } from './lib/route'
import MakLogo from './components/MakLogo'
import Sidebar from './components/Sidebar'
import Topbar from './components/Topbar'
import HomeGrid from './components/HomeGrid'
import EntityControls from './components/EntityControls'
import ReportBoundary from './components/ReportBoundary'
import { contentUrl, isDesktop } from './desktop/client'
import { useTasks } from './desktop/taskStore'

const Compare3D = lazy(() => import('./components/Compare3D'))
const ReportViewer = lazy(() => import('./components/ReportViewer'))
const EditableCard = lazy(() => import('./components/EditableCard'))
const TaskBoard = lazy(() => import('./desktop/TaskBoard'))

// Freshly-touched work always burns at the top: sort by `updated` (falls back
// to `created`), regardless of status — a report Mak just edited must not sink
// under long-lived "active" entities. Status only breaks ties.
const lastTouched = (e: WorkspaceEntity) => e.updated ?? e.created
const statusRank = (e: WorkspaceEntity) => (e.status === 'active' ? 0 : 1)
const byFreshness = (a: WorkspaceEntity, b: WorkspaceEntity) =>
  lastTouched(b).localeCompare(lastTouched(a)) || statusRank(a) - statusRank(b)

export default function App() {
  const { workspace, offline, lastSync, reload } = useWorkspace()
  const [route, setRoute] = useState<Route>(parseHash)
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  // Counts Refresh presses; the open page reloads on each (see the content below).
  const [refreshes, setRefreshes] = useState(0)
  const [collapsed, setCollapsed] = useState(
    () => isDesktop || localStorage.getItem('mak.sidebarCollapsed') === '1',
  )
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    localStorage.setItem('mak.sidebarCollapsed', collapsed ? '1' : '0')
  }, [collapsed])

  const entities = workspace?.entities ?? []
  const entity = entities.find(e => e.id === route.id) ?? null
  const { data: taskData } = useTasks()
  // The board has its own address; a card that happens to be called `tasks` wins.
  const board = isDesktop && route.id === 'tasks' && !entity && !!workspace
  // A project card gets a Tasks tab when it has tasks or declares how tasks reach it.
  const cardTasks = entity && taskData ? taskData.tasks.filter(task => task.project === entity.id) : []
  const hasTasksTab = isDesktop && !!entity && (cardTasks.length > 0 || !!entity.area || !!entity.matchHints?.length)
  const tasksView = hasTasksTab && route.view === 'tasks'

  const stepIndex = entity
    ? resolveStep(entity.steps.length, route.step, entity.defaultStep)
    : -1
  const step = tasksView ? undefined : entity?.steps[stepIndex]
  const reportUrl = entity && step ? contentUrl(`/workspace/${entity.folder}/${step.path}`) : null
  // An HTML page reloads inside its frame and keeps its place; any other view is opened again.
  const reloadsInPlace = !!step && /\.html?$/i.test(step.path)

  // Hash → state: entity links navigate natively; this also covers back/forward.
  useEffect(() => {
    const onHash = () => { setRoute(parseHash()); if (isDesktop) setCollapsed(true) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // "/" focuses search; "[" toggles the sidebar (handy for a clean screen recording).
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null
      const typing =
        t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      if (typing) return
      if (ev.key === '/') {
        ev.preventDefault()
        searchRef.current?.focus()
      } else if (ev.key === '[') {
        ev.preventDefault()
        setCollapsed(v => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    document.title = entity ? `Mr. Mak — ${entity.title}` : board ? 'Mr. Mak — Tasks' : 'Mr. Mak — Workspace'
  }, [entity, board])

  const goHome = useCallback(() => {
    history.pushState(null, '', window.location.pathname + window.location.search)
    setRoute({ id: null, step: -1 })
  }, [])

  // A tab is a place to come back to, so Back and Forward step through tabs as well as cards.
  const selectStep = useCallback((id: string, index: number) => {
    history.pushState(null, '', entityHash(id, index))
    setRoute({ id, step: index })
  }, [])
  const selectTasks = useCallback((id: string) => {
    history.pushState(null, '', tasksHash(id))
    setRoute({ id, step: -1, view: 'tasks' })
  }, [])

  // Refresh reads the registry again and shows the open page as it is on disk now.
  const refresh = useCallback(() => { void reload(); setRefreshes(count => count + 1) }, [reload])

  if (!workspace) {
    return (
      <div className="boot">
        <MakLogo size={76} />
      </div>
    )
  }

  const q = query.trim().toLowerCase()
  const searching = q.length > 0
  const cutoff = archiveCutoff()
  // An explicit `archived` status always wins, so a card can be put away by hand
  // while it is still inside the 7-day window. Otherwise it is the date rule,
  // which `pinned` overrides in the other direction.
  const isArchived = (e: WorkspaceEntity) =>
    e.status === 'archived' || (!e.pinned && !e.sample && lastTouched(e) < cutoff)
  const matchesQuery = (e: WorkspaceEntity) =>
    !searching ||
    [e.title, e.description, e.category, e.id].some(s => s && s.toLowerCase().includes(q))

  // Search digs through everything, archive included; otherwise the
  // archive stays hidden behind the toggle.
  const visible = entities.filter(
    e => matchesQuery(e) && (searching || showArchived || !isArchived(e)),
  )
  const archivedCount = entities.filter(isArchived).length

  const pinned = visible.filter(e => e.pinned).sort(byFreshness)
  const rest = visible.filter(e => !e.pinned).sort(byFreshness)
  // Category grouping is for the short working set only. With the archive open or a
  // search running the list is long and the useful order is purely "what did I touch
  // last", so buckets are dropped and everything stays in one date-sorted run.
  const flat = showArchived || searching
  const grouped = new Map<string, WorkspaceEntity[]>()
  for (const e of rest) {
    const cat = flat ? 'by date' : e.category || 'other'
    if (!grouped.has(cat)) grouped.set(cat, [])
    grouped.get(cat)!.push(e)
  }

  return (
    <EntityControls entities={entities} onChanged={reload}>
    <div className={`app-layout${collapsed ? ' sidebar-collapsed' : ''}`} data-entity={route.id}>
      <Sidebar
        pinned={pinned}
        grouped={grouped}
        activeId={route.id}
        query={query}
        onQuery={setQuery}
        searchRef={searchRef}
        archivedCount={archivedCount}
        showArchived={showArchived}
        onToggleArchived={() => setShowArchived(v => !v)}
        total={entities.length}
        offline={offline}
        lastSync={lastSync}
        onCollapse={() => setCollapsed(true)}
      />

      <button
        className="sidebar-reopen"
        onClick={() => setCollapsed(false)}
        title="Show menu — press Mr. Mak's nose ( [ )"
        aria-label="Show menu"
      >
        <MakLogo size={38} animated={route.id !== 'my-dream-game'} />
      </button>

      <main className="main">
        <Topbar
          entity={entity}
          stepIndex={tasksView ? -1 : stepIndex}
          onStep={selectStep}
          onHome={goHome}
          onRefresh={refresh}
          page={board ? 'Tasks' : undefined}
          tasksTab={hasTasksTab ? { count: cardTasks.filter(task => task.status === 'todo' || task.status === 'doing').length, active: tasksView, onSelect: selectTasks } : undefined}
          // A compare3d step's "report" is a JSON manifest — opening it raw in a
          // tab helps nobody, so the external link is hidden for those.
          reportUrl={step?.viewer === 'compare3d' || step?.viewer === 'card' ? null : reportUrl}
        />

        <div className="content">
          <ReportBoundary key={tasksView ? `tasks:${entity!.id}` : board ? 'tasks' : reportUrl || 'home'} onHome={goHome}>
          {tasksView || board ? (
            <Suspense fallback={<div className="report-loading">Opening tasks…</div>}><TaskBoard project={tasksView ? entity!.id : undefined} /></Suspense>
          ) : entity && reportUrl && step?.viewer === 'card' ? (
            <Suspense fallback={<div className="report-loading">Opening card…</div>}><EditableCard key={`${entity.id}:${stepIndex}:${refreshes}`} url={reportUrl} entityId={entity.id} step={stepIndex} /></Suspense>
          ) : entity && reportUrl && step?.viewer === 'compare3d' ? (
            <Suspense fallback={<div className="boot"><MakLogo size={56} animated={false} /></div>}><Compare3D
              key={`${reportUrl}|${refreshes}`}
              manifestUrl={reportUrl}
              baseUrl={reportUrl.slice(0, reportUrl.lastIndexOf('/'))}
            /></Suspense>
          ) : entity && reportUrl ? (
            <Suspense fallback={<div className="boot"><MakLogo size={56} animated={false} /></div>}><ReportViewer key={reloadsInPlace ? reportUrl : `${reportUrl}|${refreshes}`} url={reportUrl} title={step?.name ?? entity.title} relativePath={`workspace/${entity.folder}/${step?.path}`} card={entity.id} step={stepIndex} reloads={refreshes} /></Suspense>
          ) : (
            <HomeGrid
              entities={entities}
              pinned={pinned}
              grouped={grouped}
              offline={offline}
              searching={searching}
              query={query}
            />
          )}
          </ReportBoundary>
        </div>
      </main>
    </div>
    </EntityControls>
  )
}
