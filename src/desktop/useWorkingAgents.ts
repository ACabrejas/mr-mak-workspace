import { useEffect, useState } from 'react'
import type { WorkingAgent } from '../mobile/BackgroundWork'
import type { ChatSession } from './types'
import { api } from './client'

type Workers = Record<string, WorkingAgent[]>

export function useWorkingAgents(items: ChatSession[]) {
  const [workers, setWorkers] = useState<Workers>({})
  const enabled = items.some(item => (item.status === 'running' || item.status === 'observing') && ['codex', 'claude', 'antigravity'].includes(item.agent))
  useEffect(() => {
    if (!enabled) return
    let stopped = false, busy = false
    async function refresh() {
      if (busy || document.hidden) return
      busy = true
      const next = await api<Workers>('/working-agents').catch(() => ({}))
      busy = false
      if (!stopped) setWorkers(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
    }
    void refresh()
    const timer = window.setInterval(refresh, 3000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [enabled])
  return workers
}
