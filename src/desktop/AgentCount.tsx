import { useState } from 'react'
import type { WorkingAgent } from '../mobile/BackgroundWork'
import { modelLabel } from './chatModel'
import type { ChatSession } from './types'
import './agentCount.css'

function titleCase(text: string) {
  return text.replace(/\b[a-z]/gi, letter => letter.toUpperCase())
}

function workerModel(model: string) {
  const codex = /^gpt-(\d+(?:\.\d+)*)-(astra|sol|terra|luna)$/i.exec(model)
  if (codex) return `${titleCase(codex[2])} ${codex[1]}`
  if (/^gemini-/i.test(model)) return titleCase(model.replace(/-/g, ' '))
  return modelLabel(model)
}

function workerStatus({ model, effort, step }: WorkingAgent) {
  const assignment = [
    model && workerModel(model),
    effort && (/^xhigh$/i.test(effort) ? 'Extra High' : titleCase(effort)),
  ].filter(Boolean).join(' ')
  return [assignment, step || 'Working'].filter(Boolean).join(' - ')
}

export default function AgentCount({ session, workers }: { session: ChatSession; workers: WorkingAgent[] }) {
  const [expanded, setExpanded] = useState(false)
  const main = session.activity === 'working'
  const count = workers.length + Number(main)
  if (!count) return null
  const label = `${count} agent${count === 1 ? '' : 's'} working on ${session.name}`
  return <>
    <button className="agent-count" aria-expanded={expanded} aria-label={label} title={label}
      onClick={() => setExpanded(value => !value)}>
      <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="7" cy="6" r="3" /><path d="M1.5 17v-1a5.5 5.5 0 0 1 11 0v1M13 3a3 3 0 0 1 0 6m1 2a5 5 0 0 1 4.5 5v1" />
      </svg>{count}
    </button>
    {expanded && <ul className="agent-roster" aria-label={label}>
      {main && <li><strong>{session.agent === 'codex' ? 'Codex' : session.agent === 'antigravity' ? 'Antigravity' : 'Claude'} · Main agent</strong>Working</li>}
      {workers.map(worker => <li key={worker.id}><strong>{worker.name}</strong>{workerStatus(worker)}</li>)}
    </ul>}
  </>
}
