import { useSyncExternalStore } from 'react'
import { api, apiUpload, onServiceEvent } from '../desktop/client'
import type { ServiceEvent } from '../desktop/types'
import { isReportOrigin } from '../lib/report-origin'

// Annotation mode for the Workspace window: which tab is annotated, the review
// of that tab, and the conversation with the page layer that the desktop
// prelude puts into every report (desktop/service/annotate-layer.mjs). Only the
// registered report frame, at its report folder's origin, is listened to; a mark
// becomes a note whose screenshot the service asks the native shell for.

export type Mode = 'element' | 'box' | 'text' | 'point'
export type NoteStatus = 'open' | 'sent' | 'done'
export interface Anchor {
  page?: string; pageTitle?: string; source?: string; heading?: string; selector?: string; role?: string; quote?: string; url?: string
  rect?: { x?: number; y?: number; width?: number; height?: number }
  image?: { src: string; x?: number; y?: number }
  model?: { id: string; label: string; url: string; point?: number[] }
}
export interface ReviewNote {
  id: string; status: NoteStatus; kind: string; anchor: Anchor; text: string
  screenshot: string | null; images: string[]; links: { label: string; target: string }[]
  reply: string | null; error: string | null; created: string | null; sent: string | null; sentTo: string | null; done: string | null
}
export interface Review { key: string; card: { id: string; title: string }; tab: { name: string; path: string }; page: string; folder: string; dir: string; notes: ReviewNote[] }
export interface Target { card: string; step: number }
interface State {
  target: Target | null; active: boolean; mode: Mode; review: Review | null; selected: string | null
  marking: boolean; error: string; message: string; pages: { id: string; title: string }[]
}

let state: State = { target: null, active: false, mode: 'element', review: null, selected: null, marking: false, error: '', message: '', pages: [] }
const listeners = new Set<() => void>()
let frame: HTMLIFrameElement | null = null
// The page says where it runs: its report folder's port, learned from its messages.
// A message to an origin the frame has left is dropped by the browser.
let frameOrigin = ''
let loadSerial = 0

function set(values: Partial<State>) {
  state = { ...state, ...values }
  listeners.forEach(listener => listener())
  syncFrame()
}
export const annotateState = () => state
export const useAnnotate = () => useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener) }, annotateState)

function toFrame(message: unknown) {
  if (frame?.contentWindow && frameOrigin) frame.contentWindow.postMessage(message, frameOrigin)
}
const pins = () => (state.review?.notes || []).map(n => ({ id: n.id, n: Number(n.id.slice(1)), status: n.status, kind: n.kind, anchor: n.anchor, text: n.text }))
function syncFrame() {
  toFrame({ type: 'mrmak:annotate', on: state.active, mode: state.mode })
  toFrame({ type: 'mrmak:annotate-pins', pins: state.active ? pins() : [] })
}

const same = (a: Target | null, b: Target | null) => a?.card === b?.card && a?.step === b?.step
const query = () => `card=${encodeURIComponent(state.target!.card)}&step=${state.target!.step}`

/** The annotatable tab now shown (an HTML report), or null. */
export function setTarget(target: Target | null) {
  if (same(target, state.target)) return
  set({ target, review: null, selected: null, error: '', message: '', pages: [], active: target ? state.active : false })
  if (target && state.active) void load()
}

export function registerFrame(element: HTMLIFrameElement | null) {
  frame = element
  syncFrame()
}

export function setActive(active: boolean) {
  if (active && !state.target) return
  set({ active, message: '', error: '' })
  if (active) void load()
}
export const setMode = (mode: Mode) => set({ mode })

export function select(id: string | null) {
  set({ selected: id })
  toFrame({ type: 'mrmak:annotate-focus', id })
}

async function load() {
  if (!state.target) return
  const serial = ++loadSerial, target = state.target
  try {
    const review = await api<Review>(`/reviews?${query()}`)
    if (serial === loadSerial && same(target, state.target)) set({ review })
  } catch (error) { set({ error: message(error) }) }
}

const message = (error: unknown) => error instanceof Error ? error.message : String(error)
async function act(run: () => Promise<Review | { review: Review }>) {
  try {
    const result = await run()
    set({ review: 'review' in result ? result.review : result, error: '' })
  } catch (error) { set({ error: message(error) }) }
}

/** A mark from the page: crop the screen around it (padded, inside the frame) and add the note. */
async function addNote(data: { kind: string; anchor: Anchor; view: { x: number; y: number; width: number; height: number } }) {
  if (!frame || !state.target || state.marking) return
  const r = frame.getBoundingClientRect(), v = data.view, pad = 28
  let x = r.left + v.x - pad, y = r.top + v.y - pad, w = v.width + pad * 2, h = v.height + pad * 2
  if (!v.width && !v.height) { w = 440; h = 280; x = r.left + v.x - w / 2; y = r.top + v.y - h / 2 }
  if (w < 280) { x -= (280 - w) / 2; w = 280 }
  if (h < 140) { y -= (140 - h) / 2; h = 140 }
  const left = Math.max(x, r.left), top = Math.max(y, r.top), right = Math.min(x + w, r.right), bottom = Math.min(y + h, r.bottom)
  const clip = { x: Math.round(left), y: Math.round(top), width: Math.round(right - left), height: Math.round(bottom - top), scale: window.devicePixelRatio || 1 }
  set({ marking: true, message: '' })
  try {
    const review = await api<Review>('/reviews/notes', { ...state.target, kind: data.kind, anchor: data.anchor, clip })
    const added = review.notes[review.notes.length - 1]
    set({ review, selected: added?.id || null, error: '' })
    toFrame({ type: 'mrmak:annotate-focus', id: added?.id || null })
  } catch (error) { set({ error: message(error) }) }
  finally { set({ marking: false }) }
}

export const updateNote = (id: string, patch: { text?: string; links?: ReviewNote['links']; status?: 'open' | 'done' }) =>
  act(() => api<Review>('/reviews/notes', { ...state.target, id, ...patch }, 'PATCH'))
export const removeNote = (id: string) => act(() => api<Review>('/reviews/notes', { ...state.target, id }, 'DELETE'))
export const clearDone = () => act(() => api<Review>('/reviews/clear', { ...state.target }))
export const addImage = (id: string, image: Blob) => act(() => apiUpload<Review>(`/reviews/image?${query()}&note=${encodeURIComponent(id)}`, image))

/** Draft the open notes into a chat (unsent), or start a new chat with them. */
export async function send(sessionId: string | null) {
  try {
    const result = await api<{ review: Review; chat: string; submitted: boolean }>('/reviews/send', { ...state.target, ...(sessionId ? { sessionId } : { newChat: true }) })
    set({ review: result.review, error: '', message: result.submitted
      ? `Started “${result.chat}” with these notes.`
      : `Typed into “${result.chat}”. Read it there, then press Enter to send.` })
  } catch (error) { set({ error: message(error) }) }
}

window.addEventListener('message', event => {
  if (!frame || event.source !== frame.contentWindow || !isReportOrigin(event.origin)) return
  frameOrigin = event.origin
  const data = event.data as { type?: string; id?: string; page?: string; pages?: State['pages'] }
  if (data?.type === 'mrmak:annotate-ready') { set({ pages: Array.isArray(data.pages) ? data.pages : [] }); return }
  if (!state.active) return
  if (data?.type === 'mrmak:annotate-mark') void addNote(event.data)
  else if (data?.type === 'mrmak:annotate-pin' && data.id) set({ selected: data.id })
  else if (data?.type === 'mrmak:annotate-exit') set({ active: false })
})

onServiceEvent((event: ServiceEvent & { key?: string }) => {
  if (event.type === 'review-changed' && state.active && event.key === state.review?.key) void load()
  if (event.type === 'connected' && state.active) void load()
})
