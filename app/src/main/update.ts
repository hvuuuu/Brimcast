import { spawn } from 'node:child_process'
import type { Update } from '../shared/types'

/** Phần của electron-updater mà app dùng; tách ra để test không cần mạng. */
export interface Feed {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  checkForUpdates(): Promise<unknown>
  downloadUpdate(): Promise<unknown>
  on(e: 'update-available' | 'update-not-available', fn: (i: { version: string }) => void): unknown
  on(e: 'download-progress', fn: (p: { percent: number }) => void): unknown
  on(e: 'update-downloaded', fn: (i: { version: string; downloadedFile: string }) => void): unknown
  on(e: 'error', fn: (e: Error) => void): unknown
}

export interface UpdaterOptions {
  feed: Feed
  /** bản zip không có bộ cài nên chỉ báo có bản mới */
  canInstall: boolean
  /** đang chiếu thì khoan tải, để dành wifi cho hình */
  busy(): boolean
  /** người dùng bật tự cập nhật và app đang rảnh */
  auto(): boolean
  changed(u: Update): void
  log(l: string): void
  /** chạy bộ cài; false nếu người dùng không cho phép */
  run(file: string): Promise<boolean>
  /** đóng app để bộ cài ghi đè */
  quit(): void
}

export class Updater {
  private u: Update
  private file = ''
  private manual = false
  /** đã bấm Cập nhật: tải xong là cài luôn */
  private wanted = false
  /** vừa từ chối quyền thì không tự hỏi lại cho tới lần mở app sau */
  private declined = false
  private soon: ReturnType<typeof setTimeout> | undefined

  constructor(private o: UpdaterOptions) {
    this.u = { phase: 'none', version: '', percent: 0, canInstall: o.canInstall }
    const f = o.feed
    f.autoDownload = false
    f.autoInstallOnAppQuit = false
    f.on('update-available', (i) => { this.set({ phase: 'available', version: i.version, percent: 0 }); this.resume() })
    f.on('update-not-available', () => this.set({ phase: this.manual ? 'latest' : 'none', version: '' }))
    f.on('download-progress', (p) => { const percent = Math.floor(p.percent); if (percent !== this.u.percent) this.set({ percent }) })
    f.on('update-downloaded', (i) => { this.file = i.downloadedFile; this.set({ phase: 'ready', version: i.version, percent: 100 }); if (this.wanted) void this.install(); else this.resume() })
    // mất mạng, GitHub không trả lời: chỉ nói khi chính người dùng bấm kiểm tra
    f.on('error', (e) => { o.log(`cập nhật: ${e.message}`); this.wanted = false; this.set({ phase: this.manual ? 'failed' : 'none' }) })
  }

  get state(): Update { return this.u }

  private set(p: Partial<Update>): void {
    const before = this.u.phase
    this.u = { ...this.u, ...p }
    if (before !== this.u.phase) this.o.log(`cập nhật: ${this.u.phase} ${this.u.version}`)
    this.o.changed(this.u)
  }

  check(manual = false): void {
    if (['checking', 'available', 'downloading', 'ready', 'installing'].includes(this.u.phase)) return
    this.manual = manual
    this.set({ phase: 'checking' })
    // lỗi đã được báo qua sự kiện 'error'; trả về null là bản chưa đóng gói
    this.o.feed.checkForUpdates().then((r) => { if (r === null) this.set({ phase: 'none' }) }, () => {})
  }

  /** Gọi khi có bản mới, khi tải xong, mỗi lần chiếu xong và khi đổi cài đặt. */
  resume(): void {
    if (this.u.phase === 'ready') {
      // đợi một chút: hình có thể chỉ tắt chớp nhoáng, người dùng có thể vừa mở app để chiếu
      clearTimeout(this.soon)
      if (!this.declined && this.o.auto()) this.soon = setTimeout(() => { if (!this.declined && this.o.auto()) void this.install() }, 10000)
      return
    }
    if (this.o.busy()) return
    this.download()
  }

  /** Người dùng bấm Cập nhật: làm luôn, kể cả đang chiếu. */
  now(): Promise<void> | void {
    if (this.u.phase === 'ready') return this.install()
    this.wanted = true; this.manual = true
    this.download()
  }

  private download(): void {
    if (this.u.phase !== 'available' || !this.o.canInstall) return
    this.set({ phase: 'downloading' })
    this.o.feed.downloadUpdate().catch(() => {})
  }

  async install(): Promise<void> {
    if (this.u.phase !== 'ready') return
    clearTimeout(this.soon); this.wanted = false
    this.set({ phase: 'installing' })
    if (await this.o.run(this.file)) this.o.quit()
    else { this.declined = true; this.set({ phase: 'ready' }) }
  }
}

/** elevate.exe đi kèm app: trả về ngay sau khi người dùng trả lời bảng hỏi quyền của Windows, khác 0 là không cho phép. */
export function runInstaller(elevate: string, file: string, log: (l: string) => void): Promise<boolean> {
  return new Promise((done) => {
    const c = spawn(elevate, [file, '--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true })
    c.on('error', (e) => { log(`không gọi được bộ cài: ${e.message}`); done(false) })
    c.on('exit', (code) => { log(`gọi bộ cài: ${code}`); done(code === 0) })
  })
}
