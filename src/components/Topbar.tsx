import type { WorkspaceEntity } from '../types'
import { isDesktop } from '../desktop/client'
import BrowserSettings from './BrowserSettings'
import { EntityStatusButton } from './EntityControls'
import NewCard from './NewCard'
import { setActive, useAnnotate } from '../annotate/store'

interface TopbarProps {
  entity: WorkspaceEntity | null
  stepIndex: number
  onStep: (id: string, index: number) => void
  onHome: () => void
  /** Reload the registry and the open page. */
  onRefresh: () => void
  reportUrl: string | null
  /** A page without a card, such as the task board. */
  page?: string
  tasksTab?: { count: number; active: boolean; onSelect: (id: string) => void }
}

// Back and Forward walk the window's own history: cards, tabs and the pages a report moved
// through inside its frame all sit in it, in the order they were opened.
const navIcons = { back: 'M19 12H5M11 6l-6 6 6 6', forward: 'M5 12h14M13 6l6 6-6 6', refresh: 'M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7' }
const NavIcon = ({ name }: { name: keyof typeof navIcons }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={navIcons[name]} /></svg>

export default function Topbar({ entity, stepIndex, onStep, onHome, onRefresh, reportUrl, page, tasksTab }: TopbarProps) {
  const annotate = useAnnotate()
  return (
    <div className="topbar">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        {isDesktop && (
          <span className="nav-actions" role="group" aria-label="Page navigation">
            <button type="button" onClick={() => history.back()} title="Back" aria-label="Back"><NavIcon name="back" /></button>
            <button type="button" onClick={() => history.forward()} title="Forward" aria-label="Forward"><NavIcon name="forward" /></button>
            <button type="button" onClick={onRefresh} title="Refresh this page" aria-label="Refresh"><NavIcon name="refresh" /></button>
          </span>
        )}
        <button className="crumb-link" onClick={onHome}>
          Workspace
        </button>
        {entity && (
          <>
            <span className="crumb-sep">/</span>
            <span className="crumb-current">{entity.title}</span>
            <EntityStatusButton entity={entity} />
          </>
        )}
        {!entity && page && (
          <>
            <span className="crumb-sep">/</span>
            <span className="crumb-current">{page}</span>
          </>
        )}
        {!isDesktop && <BrowserSettings />}
        {isDesktop && <NewCard />}
      </nav>

      {entity && (
        <div className="topbar-right">
          {(entity.steps.length > 0 || tasksTab) && (
            <div className="step-tabs" role="tablist">
              {entity.steps.map((s, i) => (
                <button
                  key={i}
                  role="tab"
                  aria-selected={i === stepIndex}
                  className={`step-tab${i === stepIndex ? ' active' : ''}`}
                  onClick={() => { if (i !== stepIndex) onStep(entity.id, i) }}
                  title={s.name}
                >
                  {s.name}
                </button>
              ))}
              {tasksTab && (
                <button
                  role="tab"
                  aria-selected={tasksTab.active}
                  className={`step-tab tasks-tab${tasksTab.active ? ' active' : ''}`}
                  onClick={() => { if (!tasksTab.active) tasksTab.onSelect(entity.id) }}
                  title="This project's tasks"
                >
                  Tasks{tasksTab.count > 0 && <small>{tasksTab.count}</small>}
                </button>
              )}
            </div>
          )}
          {isDesktop && annotate.target && (
            <button
              type="button"
              className="annotate-toggle"
              aria-pressed={annotate.active}
              onClick={() => setActive(!annotate.active)}
              title="Mark places on this page and send notes to a chat (Esc to stop)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 10-10-3-3L5 16zM14 7l3 3" /></svg>Annotate
            </button>
          )}
          {reportUrl && (
            <a
              className="open-ext"
              href={reportUrl}
              target="_blank"
              rel="noreferrer"
              title="Open report in a new tab"
            >
              ↗
            </a>
          )}
        </div>
      )}
    </div>
  )
}
