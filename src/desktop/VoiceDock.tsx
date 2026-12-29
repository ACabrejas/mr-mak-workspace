import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { clientId, onServiceEvent, surface, useDesktop } from './client'
import { liveVoice } from './live'
import { Icon, Nose } from './Icons'
import MakPanel from './MakPanel'
import { makView, useMakView } from './makView'

export default function VoiceDock() {
  const state = useDesktop()
  const live = useSyncExternalStore(liveVoice.subscribe, liveVoice.snapshot)
  const view = useMakView()
  const active = ['live', 'connecting', 'closing'].includes(live.status)
  const otherVoice = state.voice.owner && state.voice.owner.clientId !== clientId
  // In the Chats window Mr. Mak can be the first entry of the chat list instead of this floating
  // panel. The Workspace window has no chat list and keeps the panel.
  const integrated = surface === 'chats' && state.settings.coordinatorPresentation === 'chats'
  // One panel, in an element of its own that is moved between this dock and the Chats window's
  // main area. Moving the element keeps the panel's state; rendering it in two places would not.
  const [host] = useState(() => { const element = document.createElement('div'); element.className = 'mak-host'; return element })
  const dockSlot = useRef<HTMLElement>(null)
  const conversationScroll = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const target = integrated ? (view.open ? view.slot : null) : dockSlot.current
    if (!target) host.remove()
    else if (host.parentElement !== target) {
      target.appendChild(host)
      // The panel's layout effect may have run while the portal was detached.
      const box = conversationScroll.current
      if (box && view.open) box.scrollTop = box.scrollHeight
    }
  }, [integrated, view.open, view.slot, host])
  useEffect(() => onServiceEvent(event => {
    if (event.type === 'disconnected') liveVoice.disconnect()
    if (event.type === 'notice' && event.notice) liveVoice.announce(`Verified terminal event: ${event.notice.text}. This does not by itself confirm that the project task succeeded.`)
    if (['session', 'navigate', 'connected'].includes(event.type)) liveVoice.context()
  }), [])
  // In sight: the floating panel is open, or Mr. Mak's page is the one in the Chats window's main area.
  const floating = !integrated && view.open
  const shown = integrated ? view.open && !!view.slot : view.open
  const toggle = () => { if (active) liveVoice.stop(); else { makView.open(); liveVoice.start() } }
  return <div className={`voice-dock ${surface} ${active ? 'is-live' : ''} ${shown ? 'panel-open' : ''} ${integrated ? 'in-chats' : ''}`}>
    {createPortal(<MakPanel integrated={integrated} shown={shown} scrollRef={conversationScroll} onHide={makView.close} />, host)}
    <section ref={dockSlot} className="voice-panel" hidden={!floating} style={{ display: floating ? undefined : 'none' }} aria-label="Mr. Mak conversation" />
    <div className="voice-controls"><button className="voice-nose" title={active ? 'Stop voice conversation' : 'Talk to Mr. Mak'} aria-label={active ? 'Stop voice' : 'Start voice'} aria-pressed={active} onClick={toggle} disabled={!!otherVoice || !state.connected || live.status === 'closing'}><Nose size={35} /><span>{live.status === 'live' ? 'Listening' : live.status === 'connecting' ? 'Connecting' : live.status === 'closing' ? 'Finishing' : 'Talk to Mak'}</span>{live.status === 'live' && <div className="voice-wave"><i /><i /><i /><i /></div>}</button><button className={`voice-caption-toggle ${view.open ? 'selected' : ''}`} title={integrated ? (view.open ? 'Back to the selected chat' : 'Show Mr. Mak') : view.open ? 'Hide conversation' : 'Conversation and activity'} onClick={makView.toggle} aria-label="Toggle conversation"><Icon name="chats" size={17} />{state.notices.some(notice => state.sessions.find(item => item.id === notice.sessionId)?.attention) && <i />}</button></div>
  </div>
}
