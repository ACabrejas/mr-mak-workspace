import { useSyncExternalStore } from 'react'

// Each window navigates independently. A board is never a selected PTY.
type View = { groupId: string; memberId?: string } | null
let view: View = null
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function showBoard(next: View) {
  if (next === view) return
  view = next
  listeners.forEach(fn => fn())
}
export const useBoardView = () => useSyncExternalStore(subscribe, () => view)
