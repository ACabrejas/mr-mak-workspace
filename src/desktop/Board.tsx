import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { api, desktopState, surface, useDesktop } from './client'
import { useWorkspaceTheme } from '../lib/workspace-theme'
import { themePalette, themeVariables } from '../../desktop/service/appearance.mjs'
import { showBoard, useBoardView } from './boardView'
import { makView } from './makView'
import { Icon } from './Icons'
import type { ChatSession } from './types'
import './board.css'

const modes = ['disabled', 'manual', 'autonomous'] as const
type Mode = typeof modes[number]
type Member = { id: string; handle: string; wake: boolean; pending: number; reconnect: boolean }
type Group = {
  id: string; name: string; status: 'running' | 'stopped' | 'starting' | 'error'; error?: string
  showTab: boolean; pending: number; unread: number; tasks: number; members: Member[]; generation?: string | number
  mode: Mode; paused: boolean; tripped: boolean; count: number; limit: number | null; cooldown: number
  active: number; concurrency: number; total: number
}
type Summary = { groups: Group[]; paused: boolean }
type Configuration = Pick<Group, 'mode' | 'showTab' | 'limit' | 'cooldown' | 'concurrency'>
type Action = Partial<Configuration> & {
  action: 'open' | 'restart' | 'pause' | 'resume' | 'configure' | 'member'
  groupId?: string; sessionId?: string; handle?: string; wake?: boolean
}
type BoardContext = {
  data?: Summary; offline: string
  request: (action?: Action) => Promise<string | undefined>
  unread: (id: string, count: number) => void
}
const Boards = createContext<BoardContext>(null!)
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error)

export function BoardsProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Summary>()
  const [offline, setOffline] = useState('')
  const version = useRef(0)
  const pending = useRef(0)
  const request = useCallback(async (action?: Action) => {
    const current = ++version.current
    pending.current++
    try {
      // The one-time sign-in URL belongs to the requesting frame only.
      const { url, ...summary } = await api<Summary & { url?: string }>('/boards', action)
      if (!Array.isArray(summary.groups)) throw new Error('Board service unavailable')
      if (current === version.current) { setData(summary); setOffline('') }
      return url
    } finally { pending.current-- }
  }, [])
  useEffect(() => {
    const refresh = () => {
      if (!pending.current && !document.hidden) request().catch(error => setOffline(errorMessage(error)))
    }
    refresh()
    const timer = window.setInterval(refresh, 5000)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [request])
  const unread = useCallback((id: string, count: number) => setData(value => value && ({
    ...value, groups: value.groups.map(g => g.id === id ? { ...g, unread: count } : g),
  })), [])
  return <Boards.Provider value={{ data, offline, request, unread }}>{children}</Boards.Provider>
}

function groupFor(data: Summary | undefined, session: ChatSession) {
  // A tab can move between groups before the next board refresh.
  return data?.groups.find(g => (!session.group || g.name === session.group) && g.members.some(m => m.id === session.id))
}

function enter(group: Group, memberId?: string) {
  if (desktopState().settings.coordinatorPresentation === 'chats') makView.close()
  showBoard({ groupId: group.id, memberId })
}

function Badge({ group }: { group?: Group }) {
  if (!group || group.mode === 'disabled' || !(group.unread || group.tasks)) return null
  return <b className="mb-badge" title={`${group.unread} unread · ${group.tasks} pending tasks`}>{group.unread || group.tasks}</b>
}

function WakeControls({ group, global = false }: { group: Group; global?: boolean }) {
  const { data, request } = useContext(Boards)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const paused = global ? data?.paused : group.paused || group.tripped
  const label = global ? (paused ? 'Resume all' : 'Pause all')
    : group.tripped ? 'Reset & resume' : paused ? 'Resume project' : 'Pause project'
  return <>
    <button type="button" className={global ? 'mb-toggle' : 'mb-project-toggle'} disabled={busy}
      onClick={async () => {
        setBusy(true)
        setError('')
        try { await request({ action: paused ? 'resume' : 'pause', groupId: global ? undefined : group.id }) }
        catch (e) { setError(errorMessage(e)) }
        finally { setBusy(false) }
      }}>
      <Icon name={paused ? 'play' : 'pause'} size={13} />{label}
    </button>
    {error && <span role="alert">{error}</span>}
  </>
}

const modeDescription = {
  disabled: 'Stops this board and revokes agent access. Saved messages stay here.',
  manual: 'Agents use this board when instructed. Messages never start turns automatically.',
  autonomous: 'Mentions and replies can start agent turns and consume quota. A human message resets the count until the limit is reached.',
}

function ConfigurationForm({ group }: { group: Group }) {
  const { request } = useContext(Boards)
  const [mode, setMode] = useState(group.mode)
  const [showTab, setShowTab] = useState(group.showTab)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  return <form className="mb-config" onChange={() => setSaved(false)} onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const values = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await request({ action: 'configure', groupId: group.id, mode, showTab, ...(mode === 'autonomous' && {
        limit: values.get('limit') === '' ? null : Number(values.get('limit')), cooldown: Number(values.get('cooldown')), concurrency: Number(values.get('concurrency')),
      }) })
      setSaved(true)
    } catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }}>
    <fieldset disabled={busy}>
      <legend>Board mode</legend>
      <div className="mb-modes">
        {modes.map(value => <label key={value}><input type="radio" name="mode" value={value}
          checked={mode === value} onChange={() => setMode(value)} />{value[0].toUpperCase() + value.slice(1)}</label>)}
      </div>
      <p>{modeDescription[mode]}</p>
      {mode !== 'disabled' && <label><input type="checkbox" checked={showTab}
        onChange={event => setShowTab(event.target.checked)} />Show Board tab</label>}
      {mode === 'autonomous' && <div className="mb-limits">
        <label>Wakeup limit<input type="number" name="limit" min={1} max={500} placeholder="Unlimited" title="Leave blank for unlimited wakeups" defaultValue={group.limit ?? ''} /></label>
        <label>Cooldown (seconds)<input type="number" name="cooldown" min={1} max={3600} required defaultValue={group.cooldown} /></label>
        <label>Concurrent agents<input type="number" name="concurrency" min={1} max={20} required defaultValue={group.concurrency} /></label>
      </div>}
      <button type="submit" className="mb-apply">{busy ? 'Applying…' : saved ? 'Saved' : 'Apply settings'}</button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>
}

function ProjectSettings({ group, open }: { group: Group; open?: () => void }) {
  const { data } = useContext(Boards)
  const reconnect = group.members.filter(m => m.reconnect).length
  return <>
    <ConfigurationForm key={[group.id, group.mode, group.showTab, group.limit, group.cooldown, group.concurrency].join('/')} group={group} />
    {group.mode !== 'disabled' && reconnect > 0 && <p role="status">Relaunch {reconnect} {reconnect === 1 ? 'chat' : 'chats'} to connect to this board. Finish active work first.</p>}
    {group.mode === 'autonomous' && <div className="mb-usage">
      <strong>{group.count} / {group.limit ?? 'Unlimited'} wakeups</strong>
      <span>{group.active} active · {group.pending} queued · {group.total} total</span>
      {group.tripped ? <b>Paused at limit</b> : group.paused && <b>Project paused</b>}
      {data?.paused && <b>All projects paused</b>}
    </div>}
    {open && <div className="mb-actions">
      {group.mode !== 'disabled' && <button type="button" onClick={open}>Open Board</button>}
      {group.mode === 'autonomous' && <WakeControls group={group} />}
      <WakeControls group={group} global />
    </div>}
  </>
}

export function BoardToggle({ session }: { session: ChatSession }) {
  const { data, offline } = useContext(Boards)
  const group = groupFor(data, session)
  const popover = useRef<HTMLDivElement>(null)
  const id = useId()
  const [open, setOpen] = useState(false)
  if (!group) return null
  const activity = group.mode !== 'disabled' && (group.unread || group.tasks) ? ` · ${group.unread} unread · ${group.tasks} pending tasks` : ''
  return <>
    <button type="button" className="mb-cards" data-mode={group.mode} popoverTarget={id} aria-haspopup="dialog"
      aria-label={`Board tab for ${group.name}`} title={`Board settings · ${group.mode}${activity}`} onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        const popup = popover.current
        if (!popup) return
        popup.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 328)) + 'px'
        popup.style.top = Math.max(8, Math.min(rect.bottom + 5, window.innerHeight - 490)) + 'px'
      }}>
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 8V5h7l2-2h5v5M3 9h18v11H3zM7 13h10M7 16h6" />
        {group.mode === 'autonomous' && <path d="M21 7l-8 10h5l-1 7 8-11h-5z" fill="currentColor" stroke="var(--surface-solid)" />}
      </svg>
      {activity && <i aria-hidden="true" />}
    </button>
    <div id={id} ref={popover} popover="auto" role="dialog" aria-label="Board settings" className="mb-popover"
      onToggle={event => setOpen(event.newState === 'open')}>
      {open && <>
        <div className="mb-pop-header"><strong>{group.name}</strong><Close label="Close board settings" close={() => popover.current?.hidePopover()} /></div>
        <ProjectSettings group={group} open={() => { popover.current?.hidePopover(); enter(group) }} />
        {(offline || group.error) && <p role="alert">{offline || group.error}</p>}
      </>}
    </div>
  </>
}

export function BoardEntry({ session }: { session: ChatSession }) {
  const { data } = useContext(Boards)
  const group = groupFor(data, session)
  const view = useBoardView()
  if (!group?.showTab || group.mode === 'disabled') return null
  return <button className="mb-entry" aria-pressed={view?.groupId === group.id} title={`Open ${group.name} board`}
    aria-label={`Open ${group.name} board`} onClick={() => enter(group)}>
    <Icon name="chats" size={14} />Board<Badge group={group} />
    {group.mode === 'autonomous' && group.tripped && <span className="mb-warning" title="Auto-wakeups paused at the limit">!</span>}
  </button>
}

export function BoardOptions({ session }: { session: ChatSession }) {
  const { data } = useContext(Boards)
  const group = groupFor(data, session)
  const member = group?.members.find(m => m.id === session.id)
  return group && member ? <button onClick={() => enter(group, session.id)}>
    Board · {group.mode === 'disabled' ? 'Disabled' : '@' + member.handle.replace(/^@/, '')}{group.mode === 'autonomous' && (member.wake ? ' · Wake on' : ' · Wake off')}
  </button> : null
}

export function BoardRail({ onOpen }: { onOpen: () => void }) {
  const view = useBoardView()
  const { data } = useContext(Boards)
  const state = useDesktop()
  const selected = state.sessions.find(s => s.id === state.selectedId)
  const current = view ? data?.groups.find(g => g.id === view.groupId) : selected && groupFor(data, selected)
  return <button className={`rail-tool mb-rail ${view ? 'active' : ''}`} aria-pressed={!!view}
    aria-label="Toggle Board" title={current ? `Board · ${current.name}` : 'Board'} onClick={() => {
      if (view) showBoard(null)
      else { onOpen(); showBoard({ groupId: current?.id ?? '' }) }
    }}><Icon name="chats" size={18} /><span>Board</span><Badge group={current} /></button>
}

function Dashboard({ group }: { group: Group }) {
  const { request, unread } = useContext(Boards)
  const { resolved } = useWorkspaceTheme(surface === 'chats' ? 'chat' : 'workspace')
  const frame = useRef<HTMLIFrameElement>(null)
  const [url, setUrl] = useState<URL>()
  const sendTheme = useCallback(() => {
    const target = frame.current?.contentWindow
    if (!target || !url) return
    const colors = themeVariables(resolved)
    target.postMessage({
      type: 'mrmak:theme', theme: themePalette(resolved).scheme,
      variables: {
        '--mak-bg': colors['--bg'], '--mak-panel': colors['--surface-solid'], '--mak-raised': colors['--surface-2'],
        '--mak-text': colors['--text'], '--mak-bright': colors['--text-bright'], '--mak-muted': colors['--text-dim'],
        '--mak-line': colors['--hairline'], '--mak-accent': colors['--pink'],
        '--mak-font': getComputedStyle(document.documentElement).getPropertyValue('--font-body').trim(),
      },
    }, url.origin)
  }, [resolved, url])
  useEffect(sendTheme, [sendTheme])
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [generation, setGeneration] = useState<Group['generation']>()
  useEffect(() => {
    if (ready && generation == null && group.status === 'running') setGeneration(group.generation)
  }, [ready, generation, group.status, group.generation])
  const id = group.id
  useEffect(() => {
    let closed = false
    const load = async () => {
      if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) throw new Error('Open the board on the desktop. Remote access to the local dashboard is disabled.')
      const endpoint = await request({ action: 'open', groupId: id })
      if (closed) return
      if (!endpoint) throw new Error('The board did not return a sign-in URL.')
      const src = new URL(endpoint)
      if (src.protocol !== 'http:' || src.hostname !== '127.0.0.1' || src.origin === location.origin) throw new Error('Unexpected board address.')
      if (src.searchParams.get('embed') !== location.origin) throw new Error('The board belongs to a different workspace window.')
      // Seed the initial paint only. Reusing the ticket on theme changes would lose the draft.
      src.searchParams.set('makTheme', document.documentElement.dataset.colorScheme === 'light' ? 'light' : 'dark')
      setUrl(src)
    }
    const timer = window.setTimeout(() => load().catch(e => { if (!closed) setError(errorMessage(e)) }), 0)
    return () => { closed = true; window.clearTimeout(timer) }
  }, [id, request])
  useEffect(() => {
    if (!url) return
    const target = frame.current?.contentWindow
    const visibility = () => target?.postMessage({ type: 'msgboard:active', active: !document.hidden }, url.origin)
    const receive = (event: MessageEvent) => {
      if (!target || event.source !== target || event.origin !== url.origin) return
      const msg = event.data
      if (msg?.type === 'msgboard:hello') {
        sendTheme()
        setReady(true)
        visibility()
      }
      if (msg?.type === 'msgboard:unread' && Number.isSafeInteger(msg.count) && msg.count >= 0) unread(id, msg.count)
    }
    window.addEventListener('message', receive)
    document.addEventListener('visibilitychange', visibility)
    target?.postMessage({ type: 'msgboard:ping' }, url.origin)
    return () => {
      window.removeEventListener('message', receive)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [id, url, unread, sendTheme])
  useEffect(() => {
    if (ready || error) return
    const timer = window.setTimeout(() => setError('The board did not respond. Try reopening it.'), 30000)
    return () => window.clearTimeout(timer)
  }, [ready, error])
  if (error) return <p className="mb-message" role="alert">{error}</p>
  return <div className="mb-frame">
    {ready && generation != null && group.generation != null && generation !== group.generation &&
      <div className="mb-notice" role="status">Board restarted. Copy any unsent text, then choose Reopen.</div>}
    {!ready && <p className="mb-message" role="status">Opening {group.name}…</p>}
    {url && <iframe title={`${group.name} message board`} src={url.href} ref={frame} referrerPolicy="no-referrer"
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals"
      onLoad={() => {
        sendTheme()
        frame.current?.contentWindow?.postMessage({ type: 'msgboard:ping' }, url.origin)
      }} />}
  </div>
}

function MemberSettings({ member, save, busy }: { member: Member; save: (values: Partial<Member>) => void; busy: boolean }) {
  const { sessions } = useDesktop()
  const session = sessions.find(s => s.id === member.id)
  const handle = member.handle.replace(/^@/, '')
  const [draft, setDraft] = useState(handle)
  const next = draft.trim().replace(/^@/, '')
  return <form className="mb-member" onSubmit={event => {
    event.preventDefault()
    if (!busy && next && next !== handle) save({ handle: next })
  }}>
    <strong>{session?.name || handle}</strong>
    <label title="Allow automatic wakeups for this chat"><input type="checkbox" checked={member.wake} disabled={busy}
      onChange={event => save({ wake: event.target.checked })} />Wake</label>
    <label className="mb-handle">@<input aria-label={`Board handle for ${session?.name || handle}`} required
      maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9_.\-]{0,63}" title="Start with a letter or digit. Letters, digits, dot, dash and underscore are allowed."
      value={draft} onChange={event => setDraft(event.target.value.replace(/^@/, ''))} /></label>
    <button disabled={busy || !next || next === handle}>Save</button>
    {next !== handle && <small className="mb-rename">A new handle creates a new board identity. The old name stays reserved.</small>}
    {member.reconnect && <small className="mb-rename">Relaunch this chat to connect.</small>}
    {!!member.pending && <small>{member.pending} queued</small>}
  </form>
}

function BoardPanel({ group, memberId }: { group: Group; memberId?: string }) {
  const { data, offline, request } = useContext(Boards)
  const [settings, setSettings] = useState(!!memberId)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  if (!data) return null
  const disabled = group.mode === 'disabled'
  const autonomous = group.mode === 'autonomous'
  const run = async (action: Action) => {
    setBusy(action.action)
    setError('')
    try {
      await request(action)
      if (action.action === 'restart') setVersion(v => v + 1)
    } catch (e) { setError(errorMessage(e)) }
    finally { setBusy('') }
  }
  const members = [...group.members].sort((a, b) => Number(b.id === memberId) - Number(a.id === memberId))
  return <>
    <div className="mb-controls">
      <strong className="mb-mode-label">{group.mode}</strong>
      {!disabled && <>
        <span className="mb-health" data-health={group.status}>{group.status}</span>
        <button title="Restart this board service" disabled={!!busy} onClick={() => run({ action: 'restart', groupId: group.id })}>Restart</button>
        <button onClick={() => setVersion(v => v + 1)} title="Reopen the dashboard without restarting the board">Reopen</button>
      </>}
      {autonomous && <>
        <div className="mb-meter">Wakeups <b>{group.count} / {group.limit ?? 'Unlimited'}</b></div>
        <WakeControls group={group} />
      </>}
      <WakeControls group={group} global />
      {!disabled && <button aria-expanded={settings} onClick={() => setSettings(!settings)}><Icon name="settings" size={14} />Agents &amp; settings</button>}
    </div>
    {(data.paused || (autonomous && (group.paused || group.tripped || group.pending > 0))) && <div role="status" className="mb-notice">
      {data.paused && <span>Auto-wakeups paused globally</span>}
      {autonomous && (group.tripped ? 'Project paused at limit' : group.paused ? 'Project paused' : '')}
      {autonomous && group.pending > 0 && <span>{group.pending} queued in {group.name}</span>}
    </div>}
    {(error || offline || group.error) && <div role="alert" className="mb-notice">{error || offline || group.error}</div>}
    <div className="mb-body">
      {disabled ? <div className="mb-disabled">
        <strong>{group.name}</strong>
        <ProjectSettings group={group} />
      </div> : busy === 'restart' ? <p className="mb-message" role="status">Restarting…</p> : <Dashboard key={version} group={group} />}
      {!disabled && settings && <aside className="mb-settings" aria-label="Board settings">
        <div><strong>{group.name}</strong><Close label="Close board settings" close={() => setSettings(false)} /></div>
        <ProjectSettings group={group} />
        <strong>Agents · {members.length}</strong>
        <p>Wake preferences apply only in Autonomous mode.</p>
        {members.map(m => <MemberSettings key={m.id + ':' + m.handle} member={m} busy={!!busy}
          save={values => run({ action: 'member', groupId: group.id, sessionId: m.id, ...values })} />)}
      </aside>}
    </div>
  </>
}

function Close({ close, label }: { close: () => void; label: string }) {
  return <button className="desk-icon" onClick={close} title={label} aria-label={label}><Icon name="close" size={17} /></button>
}

export function Board() {
  const view = useBoardView()
  const { data, offline } = useContext(Boards)
  if (!view) return null
  const group = data?.groups.find(g => g.id === view.groupId)
  return <section className="mb-panel" aria-label="Message board">
    <div className="mb-title">
      <Icon name="chats" size={17} /><strong>Board</strong>
      <select aria-label="Board group" value={group?.id || ''} onChange={e => showBoard({ groupId: e.target.value })}>
        {!group && <option value="" disabled>Choose a group</option>}
        {data?.groups.map(g => <option value={g.id} key={g.id}>{g.name}</option>)}
      </select>
      {group?.mode !== 'disabled' && !!group?.tasks && <span>{group.tasks} pending tasks</span>}
      <Close close={() => showBoard(null)} label="Close board" />
    </div>
    {group ? <BoardPanel key={group.id} group={group} memberId={view.memberId} />
      : <p className="mb-message">{offline || (!data ? 'Loading groups…' : !data.groups.length ? 'Open a chat to start a board.' : 'Choose a group to view its messages and tasks.')}</p>}
  </section>
}
