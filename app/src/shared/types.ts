export type Mode = 'auto' | 'fit' | 'fill' | 'stretch'
export type Preset = 'auto' | 'smooth' | 'sharp' | 'max' | 'custom'
export type Lang = 'vi' | 'en'
export type Theme = 'system' | 'light' | 'dark'
export type Sample = 'video' | 'film' | 'full' | 'portrait'

export interface Settings {
  lang: Lang
  theme: Theme
  name: string
  mode: Mode
  preset: Preset
  /** mức mà preset Tự động đang dùng: 0 = 4K60, 1 = 1080p60, 2 = 1080p30 */
  autoTier: number
  custom: { height: 720 | 1080 | 1440 | 2160; fps: 30 | 60; lowLatency: boolean }
  /** id màn hình của Windows, rỗng là màn chính */
  monitor: string
  /** "3840x2160@60", rỗng là giữ nguyên */
  display: string
  fullscreen: boolean
  onTop: boolean
  hud: boolean
  youtube: boolean
}

export interface Monitor {
  id: string
  name: string
  primary: boolean
  x: number
  y: number
  w: number
  h: number
  hz: number
  modes: [number, number, number][]
}

export interface Stats {
  rx: number
  shown: number
  dropped: number
  mbps: number
  late: number
  w: number
  h: number
  codec: string
  mode: Mode
  crop: [number, number, number, number]
  /** hình đang được kéo cho kín màn */
  stretch: boolean
}

export type Phase = 'starting' | 'waiting' | 'streaming' | 'failed'

export interface State {
  settings: Settings
  monitors: Monitor[]
  phase: Phase
  /** tên iPhone đang kết nối */
  client: string
  stats: Stats | null
  demo: Sample | null
  /** đã đổi thông số cần kết nối lại mới có tác dụng */
  needsReconnect: boolean
  notice: Notice | null
  version: string
  update: Update
}

export interface Update {
  phase: 'none' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'installing' | 'failed'
  version: string
  percent: number
}

export type Notice = 'downgraded' | 'lost' | 'display-mode' | 'engine-missing' | 'engine-crash'

export interface Api {
  get(): Promise<State>
  set(patch: Partial<Settings>): Promise<void>
  demo(sample: Sample | null): Promise<void>
  reconnect(): Promise<void>
  dismiss(): Promise<void>
  openHelp(what: 'repo' | 'issues'): Promise<void>
  /** kiểm tra, cài, hoặc mở trang tải, tuỳ đang ở bước nào */
  update(): Promise<void>
  onState(fn: (s: State) => void): () => void
}
