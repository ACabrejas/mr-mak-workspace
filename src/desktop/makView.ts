import { useSyncExternalStore } from 'react'

// Whether Mr. Mak's panel is in sight in this window, and where.
// There is one coordinator panel per window, mounted once (VoiceDock). It either floats over the
// window or, in the Chats window with Mr. Mak set to show in the chat list, fills the main area:
// `slot` is the element there that holds it. The panel is moved into place, never rendered a
// second time, so a draft, a request being sent and the voice connection are the same whichever
// way Mr. Mak is shown, and changing the way keeps the panel open.
export interface MakView { open: boolean; slot: HTMLElement | null; seen: string | null }

let view: MakView = { open: false, slot: null, seen: null }
const listeners = new Set<() => void>()
const update = (values: Partial<MakView>) => {
  if ((Object.keys(values) as (keyof MakView)[]).every(name => view[name] === values[name])) return
  view = { ...view, ...values }
  listeners.forEach(listener => listener())
}

export const makView = {
  get: () => view,
  subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
  open() { update({ open: true }) },
  close() { update({ open: false }) },
  toggle() { update({ open: !view.open }) },
  setSlot(slot: HTMLElement | null) { update({ slot }) },
  /** The newest answer the person has had in front of them; a later one marks the list entry. */
  markSeen(id: string | null) { update({ seen: id }) },
}
export const useMakView = () => useSyncExternalStore(makView.subscribe, makView.get)
