import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { api, clientId, reportError, surface, useDesktop } from './client'
import { liveVoice } from './live'
import { Icon, Nose } from './Icons'
import CoordinatorChoice from './CoordinatorChoice'
import MakComposer from './MakComposer'
import MakImages from './MakImages'
import MakRuntime from './MakRuntime'
import { makView } from './makView'
import type { Operation } from './types'

type Tab = 'conversation' | 'activity' | 'runtime'

/**
 * Mr. Mak's conversation: the same panel whether it floats over the window or fills the Chats
 * window's main area. VoiceDock mounts it once and moves it between the two places, so the draft,
 * a request being sent and the chosen tab are the same panel's, not copies.
 */
export default function MakPanel({ integrated, shown, onHide }: { integrated: boolean; shown: boolean; onHide: () => void }) {
  const state = useDesktop()
  const live = useSyncExternalStore(liveVoice.subscribe, liveVoice.snapshot)
  const [tab, setTab] = useState<Tab>('conversation')
  const [sending, setSending] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const otherVoice = state.voice.owner && state.voice.owner.clientId !== clientId
  const latest = state.operations.length ? state.operations[state.operations.length - 1].id : ''
  useEffect(() => { if (shown) bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [live.captions, state.operations, shown, tab])
  // An answer that arrives while the panel is in front of the person needs no mark on the list entry.
  useEffect(() => { if (shown) makView.markSeen(latest) }, [shown, latest])
  async function send(text: string, images: string[]) {
    setSending(true)
    try {
      const result = await api<Operation>('/coordinator', { id: crypto.randomUUID(), text, images, selectedId: state.selectedId })
      if (result.status !== 'completed') throw new Error(result.result || 'Mr. Mak could not complete this request.')
    } finally { setSending(false) }
  }
  const present = () => api('/settings', { coordinatorPresentation: integrated ? 'dock' : 'chats' }).catch(reportError)
  return <div className={`mak-panel ${integrated ? 'integrated' : ''}`}>
    <header><span><Nose size={24} /><strong>Mr. Mak</strong><small>{live.status === 'live' ? 'Listening' : live.status === 'connecting' ? 'Connecting…' : live.status === 'closing' ? 'Finishing…' : state.coordinator === 'working' ? 'Working…' : 'At your service'}</small></span>
      <span className="mak-panel-actions">
        {surface === 'chats' && <button className="desk-icon" title={integrated ? 'Show Mr. Mak as a separate panel' : 'Show Mr. Mak in the chat list, first and outside the groups'} aria-label={integrated ? 'Show Mr. Mak as a separate panel' : 'Show Mr. Mak in the chat list'} onClick={present}><Icon name={integrated ? 'external' : 'side-panel'} size={15} /></button>}
        {!integrated && <button className="desk-icon" title="Hide conversation · voice stays as selected" aria-label="Hide Mr. Mak's panel" onClick={onHide}><Icon name="close" size={16} /></button>}
      </span>
    </header>
    <div className="voice-tabs" role="tablist" aria-label="Mr. Mak">
      <button role="tab" aria-selected={tab === 'conversation'} className={tab === 'conversation' ? 'selected' : ''} onClick={() => setTab('conversation')}>Conversation</button>
      <button role="tab" aria-selected={tab === 'activity'} className={tab === 'activity' ? 'selected' : ''} onClick={() => setTab('activity')}>Activity{state.notices.length > 0 && <span>{state.notices.length}</span>}</button>
      <button role="tab" aria-selected={tab === 'runtime'} className={tab === 'runtime' ? 'selected' : ''} title="What the coordinator's Codex process did. It has no terminal." onClick={() => setTab('runtime')}>Runtime</button>
    </div>
    <CoordinatorChoice />
    <div className="voice-messages" aria-live={tab === 'runtime' ? 'off' : 'polite'}>
      {tab === 'conversation' ? <>{live.captions.length === 0 && state.operations.length === 0 && <div className="voice-welcome"><p>One conversation.<br />All your agents.</p><span>“Open the Dream Game chat.”<br />“Ask Claude to check the animation.”</span></div>}{state.operations.slice(-15).map(operation => <div key={operation.id} className="mak-exchange"><p className="caption user"><span>You</span>{operation.text}</p>{!!operation.images?.length && <MakImages paths={operation.images} />}<p className={`caption assistant ${operation.status !== 'completed' ? 'failed' : ''}`}><span>Mr. Mak</span>{operation.result || 'Working…'}</p></div>)}{!live.captions.length && state.voiceHistory.length > 0 && <details className="previous-voice"><summary>Previous voice conversation</summary>{state.voiceHistory[state.voiceHistory.length - 1].captions.map((caption, index) => <p key={index} className={`caption ${caption.role}`}><span>{caption.role === 'user' ? 'You' : 'Mr. Mak'}</span>{caption.text}</p>)}</details>}{live.captions.map((caption, index) => <p key={`${caption.start}-${index}`} className={`caption ${caption.role}`}><span>{caption.role === 'user' ? 'You' : 'Mr. Mak'}</span>{caption.text}</p>)}{(sending || state.coordinator === 'working') && <p className="voice-working"><i /><i /><i />Checking your workspace</p>}<div ref={bottom} /></>
        : tab === 'activity' ? <>{state.notices.length === 0 && <p className="desk-muted">Terminal attention requests and exits appear here.</p>}{[...state.notices].reverse().map(notice => <button className="activity-item" key={notice.id} onClick={() => api(`/sessions/${notice.sessionId}/focus`, {}).catch(reportError)}><Icon name="bell" size={16} /><span><strong>{notice.name}</strong><small>{notice.text}</small></span><time>{new Date(notice.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></button>)}</>
        : <MakRuntime shown={shown} />}
    </div>{live.error && <div className="voice-error" role="alert"><span>{live.error}</span><button className="desk-icon" aria-label="Dismiss voice error" onClick={() => liveVoice.dismissError()}><Icon name="close" size={14} /></button></div>}{!live.audible && <button className="desk-secondary" onClick={() => liveVoice.enablePlayback()}>Enable speaker audio</button>}{otherVoice && <div className="voice-hint">Voice is active in {state.voice.owner?.surface}. Use that window to stop it.</div>}<MakComposer connected={state.connected} sending={sending} onSend={send} />
  </div>
}
