import { desktopState } from '../desktop/client'

// A desktop report runs on a local port of its own folder, which the app does not track:
// a message comes from a report when it comes from the content service's loopback host,
// on any port. Callers also check that it comes from their own frame, and answer the
// origin the frame last wrote from.
export function isReportOrigin(origin: string) {
  try {
    const base = new URL(desktopState().contentBase), from = new URL(origin)
    return from.protocol === base.protocol && from.hostname === base.hostname
  } catch { return false }
}
