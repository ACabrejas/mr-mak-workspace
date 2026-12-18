import { useEffect, useRef } from 'react'
import { useDesktop } from './client'

const clock = (at: string) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const count = (value: number) => value.toLocaleString('en')
const sentence = (text: string) => text.replace(/^./, letter => letter.toUpperCase())

/**
 * The third tab of Mr. Mak's panel. The coordinator has no terminal: it is a CLI run without one
 * (Codex as an app-server, or Claude Code in its programmatic mode), exchanging JSON messages on
 * its standard streams. This shows what that process reported and did, as the service recorded
 * it. It is read-only, and it never carries a message, a tool argument or the program's own
 * diagnostic output.
 */
export default function MakRuntime({ shown }: { shown: boolean }) {
  const { coordinatorRuntime: { status, log } } = useDesktop()
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { if (shown) end.current?.scrollIntoView({ block: 'nearest' }) }, [log.length, shown])
  const usage = status?.usage, label = status?.provider.label || 'The provider'
  return <div className="mak-runtime">
    <p className="mak-runtime-note" role="note"><strong>Not a terminal.</strong> Mr. Mak's coordinator is {status?.provider.runtime || 'a program run without a terminal'}. It exchanges JSON messages on its standard streams and has no shell to show or type into. This is a read-only record of what that process did. Messages, tool arguments and the program's own diagnostic output are left out.</p>
    <dl className="mak-runtime-facts">
      <dt>Process</dt><dd>{status?.process ? <>Running since {clock(status.process.startedAt)}{status.process.cli && <> · {status.provider.id === 'codex' ? 'Codex CLI' : label} {status.process.cli}</>}</> : `Not running. ${label} starts with Mr. Mak's first request, or when its model list is opened.`}</dd>
      <dt>Conversation</dt><dd>{status?.running ? <>Started {clock(status.running.since)} on {status.running.model || `a model ${label} did not name`}{status.running.provider && <> through {status.running.provider}</>}</> : `None yet. ${label} names the model when the first request starts.`}</dd>
      <dt>Limits</dt><dd>{status ? sentence(status.limits.join(' · ')) : 'Not read yet.'}</dd>
      <dt>Context</dt><dd>{usage?.context != null ? <>{count(usage.context)} tokens in the last request{usage.window ? <> of {count(usage.window)} ({Math.round(usage.context / usage.window * 100)}%)</> : ''}{usage.total != null && <> · {count(usage.total)} in this conversation</>}</> : 'Not reported yet.'}</dd>
      <dt>Withheld</dt><dd>{status ? <>{count(status.diagnostics)} diagnostic {status.diagnostics === 1 ? 'line' : 'lines'} and {count(status.warnings)} {status.warnings === 1 ? 'warning' : 'warnings'} from {label}. They can name local files and accounts, so only their number is kept.</> : 'Not read yet.'}</dd>
    </dl>
    {log.length === 0 ? <p className="desk-muted">Nothing has run since Mr. Mak started. The record begins with the first request.</p> : <ol className="mak-runtime-log" aria-label="Coordinator runtime record">
      {log.map(entry => <li key={entry.id} className={`runtime-${entry.kind}`}><time dateTime={entry.at}>{clock(entry.at)}</time><span>{entry.kind}</span><p>{entry.text}</p></li>)}
    </ol>}
    <div ref={end} />
  </div>
}
