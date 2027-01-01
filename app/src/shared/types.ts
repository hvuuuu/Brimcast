export type Mode = 'auto' | 'fit' | 'fill' | 'stretch'
/** đang xem gì: hình có viền đen, tràn màn, hay cầm dọc. Mỗi loại nhớ một kiểu hình riêng */
export type Scene = 'video' | 'game' | 'portrait'
export type Preset = 'auto' | 'smooth' | 'sharp' | 'max' | 'custom'
export type Lang = 'vi' | 'en'
export type Theme = 'system' | 'light' | 'dark'
export type Sample = 'video' | 'film' | 'full' | 'portrait'

export interface Settings {
  lang: Lang
  theme: Theme
  name: string
  modes: Record<Scene, Mode>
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
  /** hướng dẫn phím tắt trên hình */
  keys: boolean
  youtube: boolean
  /** có bản mới thì tự cài lúc không chiếu */
  autoUpdate: boolean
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
  /** chế độ đặt trong Windows; w, h, hz là chế độ lúc này, có thể đang đổi tạm để chiếu */
  home?: [number, number, number]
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
  scene: Scene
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
  /** đang giật và còn hạ được: mời bấm R ngay trên hình; giá trị là mức sẽ hạ xuống */
  offer: { height: number; fps: number } | null
  /** đang hiện hướng dẫn phím trên hình dù không bật số liệu; settings.keys tắt thì không hiện */
  hint: boolean
  /** kiểu hình vừa đổi, báo to giữa mép trên của hình */
  toast: { scene: Scene; mode: Mode } | null
  /** tên file nhật ký vừa lưu */
  logSaved: string
  version: string
  /** cài từ Microsoft Store: Store tự cập nhật nên app không kiểm tra nữa */
  store: boolean
  update: Update
}

export interface Update {
  phase: 'none' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'installing' | 'failed'
  version: string
  percent: number
  /** bản cài đặt thì cập nhật ngay trong app được, bản zip thì phải mở trang tải */
  canInstall: boolean
}

export type Notice = 'downgraded' | 'lost' | 'display-mode' | 'engine-missing' | 'engine-crash' | 'log-failed'

export interface Api {
  get(): Promise<State>
  set(patch: Partial<Settings>): Promise<void>
  demo(sample: Sample | null): Promise<void>
  reconnect(): Promise<void>
  dismiss(): Promise<void>
  /** lưu nhật ký đã lọc thông tin riêng vào thư mục Tải xuống; không gửi đi đâu */
  saveLog(): Promise<void>
  openHelp(what: 'repo' | 'issues'): Promise<void>
  /** kiểm tra, cài, hoặc mở trang tải, tuỳ đang ở bước nào */
  update(): Promise<void>
  onState(fn: (s: State) => void): () => void
}
