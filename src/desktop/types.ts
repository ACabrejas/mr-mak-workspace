import type { ThemePreference } from '../../desktop/service/appearance.mjs'

export type AgentId = 'codex' | 'claude' | 'antigravity' | 'opencode' | 'kimi' | 'shell'
export type Effort = 'medium' | 'high' | 'xhigh' | 'max'
export interface AgentInfo { id: AgentId; label: string; color: string; available: boolean; subscription: boolean }
export interface ChatSession {
  id: string; name: string; agent: AgentId; cwd: string; bypass: boolean
  /** The footer menu can also choose low for a Claude chat. */
  effort?: Effort | 'low'
  /** The model chosen in the chat footer; the CLI's default when absent. */
  model?: string
  status: 'starting' | 'running' | 'stopped' | 'exited' | 'observing'; createdAt: string
  lastOutputAt: string | null; lastInputAt: string | null; nativeId: string | null
  attention: boolean; cols: number; rows: number; exitCode?: number | null
  activity: 'idle' | 'working' | 'waiting'; unread: boolean; completionVersion: number
  tabOrder: number; tabColor: string | null; group: string | null
  open: boolean; pinned: boolean; updatedAt: string; preview?: string; hasConversation?: boolean; restoreError?: string | null
  handoffSnooze?: { never?: boolean; until?: string } | null
  contextUsage?: ContextUsage
}
export interface ContextUsage {
  usedTokens: number | null; limitTokens: number | null; source: AgentId
  updatedAt: string | null; reason: 'waiting' | 'compacted' | 'unavailable'
}
export interface RecentProject { path: string; name: string; sources: ('workspace' | 'mrmak' | 'claude' | 'codex')[]; pinned: boolean; lastUsedAt: string | null }
export interface Handoff { status: 'summarizing' | 'opening' | 'done' | 'failed'; error?: string | null; sessionId?: string | null; file?: string | null; at: string }
export interface Notice { id: string; sessionId: string; name: string; kind: string; text: string; at: string }
export interface Operation { id: string; text: string; status: string; result?: string; at: string; images?: string[] }
export interface Settings { defaultAgent: AgentId; transcribeProvider?: 'local' | 'openai' | 'openrouter' | 'off'; defaultBypass: boolean; defaultEffort?: Effort; terminalFontSize?: number; terminalAppearance?: 'focus' | 'original'; workspaceTheme?: ThemePreference; chatTheme?: ThemePreference; workspaceRoute?: string | null; selectedId?: string | null; coordinatorEffort?: 'medium' | 'high'; voiceName?: string; voiceStyle?: string; handoffAfter?: number; handoffAt?: number; terminalOptionMeta?: boolean; collapsedGroups?: string[]; groupColors?: Record<string, string>; systemEvents?: SystemEventsMode; chatTabsLayout?: ChatTabsLayout; chatSidebarWidth?: number; coordinatorModel?: string | null; coordinatorProvider?: 'codex' | 'claude'; coordinatorClaudeModel?: string | null; coordinatorPresentation?: CoordinatorPresentation }
/** Mr. Mak in the Chats window: its own panel, or the first entry of the chat list. */
export type CoordinatorPresentation = 'dock' | 'chats'
/** A model the coordinator's provider lists for the signed-in account. `resolved` is what an alias stands for. */
export interface CoordinatorModel { id: string; name: string; description: string; catalogDefault: boolean; efforts: string[]; images: boolean; resolved?: string }
/** What the coordinator's process has reported. null means the provider has not said yet; nothing is guessed. */
export interface CoordinatorStatus {
  /** The program that runs the coordinator, the ones that could, and one still finishing a request after a change. */
  provider: { id: string; label: string; account: { type: string; plan: string | null } | null; runtime: string; options: { id: string; label: string; available: boolean }[]; busyOn: string | null }
  /** The provider's names for the model IDs below, where its list has been read. */
  names: Record<string, string>
  state: string
  saved: { model: string | null; effort: 'medium' | 'high' }
  default: { model: string; source: 'thread' | 'config' | 'catalog' | 'session' } | null
  running: { model: string | null; provider: string | null; effort: string | null; since: string; rerouted: string | null } | null
  pending: string | null
  failure: { model: string; message: string; at: string } | null
  process: { startedAt: string; cli: string | null } | null
  usage: { context: number | null; total: number | null; window: number | null } | null
  diagnostics: number; warnings: number
  limits: string[]
  voice: { provider: string; model: string }
}
export interface RuntimeEntry { id: number; at: string; kind: string; text: string }
export interface CoordinatorRuntime { status: CoordinatorStatus | null; log: RuntimeEntry[] }
export type ChatTabsLayout = 'top' | 'side'
export type SystemEventsMode = 'full' | 'compact' | 'hidden'
export interface VoiceOwner { clientId: string; surface: 'chats' | 'workspace' }
export interface FileEntry { name: string; path: string; directory: boolean; size: number; modifiedAt: string | null }
export interface Folder { path: string; parent: string; entries: FileEntry[]; truncated: boolean; mode: string }
export interface FolderMapData { path: string; name: string; parent: string; size: number; complete: boolean; children: { name: string; path: string; directory: boolean; size: number; files: number }[] }
export interface Preview { path: string; name: string; size: number; kind: 'document' | 'image' | 'video' | 'audio' | 'text' | 'unsupported' | 'diff' | 'map'; url?: string; text?: string; revision?: string; reason?: string; map?: FolderMapData }
export interface DesktopState {
  ready: boolean; connected: boolean; error: string | null; repo: string; contentBase: string
  agents: AgentInfo[]; sessions: ChatSession[]; selectedId: string | null; notices: Notice[]
  settings: Settings; coordinator: string; voice: { configured: boolean; owner: VoiceOwner | null }
  operations: Operation[]; preview: Preview | null; coordinatorRuntime: CoordinatorRuntime
  voiceHistory: { id: string; at: string; captions: { role: 'user' | 'assistant'; text: string; start: number; end: number }[] }[]
}
export interface ServiceEvent {
  type: string; id?: string; data?: string; sequence?: number; session?: ChatSession; sessions?: ChatSession[]
  selectedId?: string; sessionId?: string; state?: string; error?: string; notice?: Notice
  operation?: Operation; settings?: Settings; owner?: VoiceOwner | null; window?: string; route?: string; preview?: Preview; handoff?: Handoff
  runtime?: CoordinatorStatus; entries?: RuntimeEntry[]
}
