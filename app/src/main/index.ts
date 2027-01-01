import { appendFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { hostname, release } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { app, BrowserWindow, ipcMain, nativeTheme, screen, shell } from 'electron'
import electronUpdater from 'electron-updater'
import { NAME } from '../shared/brand'
import type { Notice, Sample, Scene, Settings, State } from '../shared/types'
import { LoadWatch } from './adapt'
import { effectiveTier, liveOptions, sessionArgs, TIERS } from './args'
import { Engine } from './engine'
import type { EngineEvent } from './protocol'
import { cleanOld, dataDir, storeDir } from './migrate'
import { buildReport, rotate } from './report'
import { load, merge, save } from './settings'
import { runInstaller, Updater } from './update'

const REPO = 'https://github.com/hvuuuu/Brimcast'
// test tự động: --shot=<thư mục> chụp giao diện rồi thoát
const shotDir = process.argv.find((a) => a.startsWith('--shot='))?.slice(7)

// chạy luồng chính mà không mở cửa sổ nào của app (Wine không vẽ được cửa sổ Electron)
const noWindow = !!shotDir && process.argv.includes('--no-window')
// lúc chụp, cửa sổ app có thể nằm dưới cửa sổ hình
if (shotDir) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

// thư mục dữ liệu không dấu, để không phụ thuộc bảng mã của thư viện bên dưới
// bản Microsoft Store: Store lo việc cập nhật, và Windows giữ dữ liệu riêng trong gói
const store = !!process.windowsStore
app.setPath('userData', (store ? storeDir : dataDir)(app.getPath('appData'), shotDir ? '-test' : ''))
if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(main)

async function main(): Promise<void> {
  const data = app.getPath('userData')
  mkdirSync(data, { recursive: true })
  if (app.isPackaged && !store && process.env.LOCALAPPDATA) cleanOld(process.env.LOCALAPPDATA)
  const settingsFile = join(data, 'settings.json')
  const logFile = join(data, 'brimcast.log')
  const header = (): string => `${NAME} ${app.getVersion()}${store ? ' (Store)' : ''} ${new Date().toISOString()}`
  rotate(logFile, header())
  const log = (l: string): void => {
    try { if (statSync(logFile).size > 4e6) rotate(logFile, `${header()} (tiếp)`); appendFileSync(logFile, `${new Date().toISOString().slice(11, 23)} ${l}\n`) } catch { /* đĩa đầy: bỏ qua */ }
  }

  const state: State = {
    settings: load(settingsFile, app.getLocale().startsWith('vi') ? 'vi' : 'en'),
    monitors: [], phase: 'starting', client: '', stats: null, demo: null, needsReconnect: false, notice: null, offer: null, hint: false, toast: null, logSaved: '', version: app.getVersion(), store,
    update: { phase: 'none', version: '', percent: 0, canInstall: false }
  }
  nativeTheme.themeSource = state.settings.theme      // CSS đọc qua prefers-color-scheme
  const watch = new LoadWatch()
  let win: BrowserWindow | null = null
  let hud: BrowserWindow | null = null
  let video: Extract<EngineEvent, { ev: 'window' }> | null = null
  let crashes = 0
  let quitting = false
  let runningArgs = ''
  let slowStart: NodeJS.Timeout | undefined

  const engine = new Engine({
    dir: app.isPackaged ? join(process.resourcesPath, 'engine') : (process.env.BRIMCAST_ENGINE_DIR ?? join(app.getAppPath(), '..', 'dist-engine')),
    registry: join(data, 'gstreamer-registry.bin'),
    lang: state.settings.lang,
    onEvent, onLog: log,
    onExit(code, expected) {
      log(`engine exit ${code}${expected ? '' : ' (bất ngờ)'}`)
      if (expected || quitting) return
      video = null
      Object.assign(state, { stats: null, client: '', demo: null })
      if (++crashes > 3) { state.phase = 'failed'; notice('engine-crash'); return }
      state.phase = 'starting'; push()
      setTimeout(() => { if (!quitting) void start() }, 1000 * crashes)
    }
  })

  const monitor = () => state.monitors.find((m) => m.id === state.settings.monitor) ?? state.monitors.find((m) => m.primary) ?? state.monitors[0]
  const push = (): void => {
    for (const w of [win, hud]) if (w && !w.isDestroyed()) w.webContents.send('state', state)
    placeHud()
  }
  const notice = (n: Notice | null): void => { state.notice = n; push() }

  function samplePath(s: Sample): string {
    const dir = app.isPackaged ? join(process.resourcesPath, 'samples') : join(app.getAppPath(), '..', 'samples')
    const q = sessionArgs(state.settings, monitor())
    return join(dir, s === 'video' && q.includes('-h265') ? 'video4k.kmv' : `${s}.kmv`)
  }

  async function start(): Promise<void> {
    if (!engine.installed) { state.phase = 'failed'; notice('engine-missing'); return }
    video = null; links = 0; clearTimeout(idle)
    Object.assign(state, { phase: 'starting', stats: null, client: '', needsReconnect: false }); offer(null); hint(0); toast(null)
    push()
    const args = sessionArgs(state.settings, monitor())
    runningArgs = args.join('\n')
    if (state.demo) args.push('-kmo', 'demo', samplePath(state.demo), '-as', '0')
    watch.reset()
    await engine.start(args, liveOptions(state.settings))
    // lần đầu GStreamer phải quét plugin nên có thể lâu; quá 45 giây là treo
    clearTimeout(slowStart)
    slowStart = setTimeout(() => { if (state.phase === 'starting') { log('engine không sẵn sàng sau 45 giây'); engine.kill() } }, 45000)
  }

  /** Độ phân giải chốt lúc iPhone kết nối nên không hạ giữa chừng được: mời bấm R để kết nối lại ở mức thấp hơn. */
  let offerTimer: NodeJS.Timeout | undefined
  function offer(tier: number | null): void {
    clearTimeout(offerTimer)
    state.offer = tier === null ? null : { height: TIERS[tier]!.height, fps: TIERS[tier]!.fps }
    if (tier !== null) offerTimer = setTimeout(() => { offer(null); push() }, 30000)
  }

  /** Nhắc phím tắt lúc hình vừa lên và mỗi khi bấm M, rồi tự ẩn cho khỏi vướng. Đang bật số liệu thì luôn hiện cạnh đó. */
  let hintTimer: NodeJS.Timeout | undefined
  function hint(ms: number): void {
    clearTimeout(hintTimer)
    state.hint = ms > 0
    if (ms > 0) hintTimer = setTimeout(() => { state.hint = false; push() }, ms)
  }

  /** Báo kiểu hình vừa đổi, dù đổi bằng phím M hay trong app */
  let toastTimer: NodeJS.Timeout | undefined
  function toast(scene: Scene | null): void {
    clearTimeout(toastTimer)
    state.toast = scene && { scene, mode: state.settings.modes[scene] }
    if (scene) toastTimer = setTimeout(() => { state.toast = null; push() }, 2500)
  }

  let idle: NodeJS.Timeout | undefined
  let links = 0
  let ticks = 0
  function onEvent(e: EngineEvent): void {
    if (e.ev !== 'stats') log(`@ ${JSON.stringify(e)}`)
    switch (e.ev) {
      case 'ready': clearTimeout(slowStart); state.phase = 'waiting'; push(); updater.resume(); break
      case 'client': state.client = e.name; push(); break
      case 'connections': links = e.n; if (e.n === 0) { state.client = ''; push() } break
      case 'stream':
        clearTimeout(idle)
        if (e.on) { if (state.phase !== 'streaming') hint(10000); state.phase = 'streaming'; crashes = 0; watch.reset(); state.notice = null; push() }
        // đang chuyển giữa phản chiếu và YouTube thì hình tắt chừng một giây rồi có lại, đừng vội coi là xong
        else idle = setTimeout(() => {
          if (state.phase !== 'streaming') return
          state.phase = 'waiting'; state.stats = null; offer(null); hint(0); toast(null); push()
          updater.resume()
          if (state.needsReconnect && !state.demo) void start()
        }, links > 0 ? 2500 : 0)
        break
      case 'stats': {
        const { ev: _ev, ...s } = e
        state.stats = s
        if (++ticks % 10 === 0) log(`= ${JSON.stringify(s)}`)
        if (state.settings.preset === 'auto' && s.codec !== 'hls' && !state.demo && watch.add(s)) {
          const t = effectiveTier(state.settings, monitor())
          if (t < TIERS.length - 1) {
            log(`hạ bậc ${t} -> ${t + 1}: ${JSON.stringify(s)}`)
            state.settings.autoTier = t + 1
            save(settingsFile, state.settings)
            state.needsReconnect = true
            state.notice = 'downgraded'
            offer(t + 1)
          }
        }
        push(); break
      }
      case 'mode':
        if (state.stats) Object.assign(state.stats, { scene: e.scene, mode: e.mode })
        // khác với cài đặt nghĩa là vừa bấm M trên hình
        if (state.settings.modes[e.scene] !== e.mode) { state.settings.modes[e.scene] = e.mode; save(settingsFile, state.settings); toast(e.scene); hint(5000) }
        push(); break
      case 'window':
        video = e
        if (e.visible && state.settings.fullscreen !== e.fullscreen) { state.settings.fullscreen = e.fullscreen; save(settingsFile, state.settings) }
        push(); break
      case 'key':
        if (e.key === 'stats') void apply({ hud: !state.settings.hud })
        else if (e.key === 'keys') {      // đang hiện thì ẩn hẳn, đang ẩn thì hiện lại
          const shown = state.settings.keys && (state.settings.hud || state.hint)
          hint(shown ? 0 : 10000); void apply({ keys: !shown })
        }
        else if (e.key === 'lower') { if (state.offer) { state.notice = null; void start() } }
        else { state.demo = null; void start() }      // đóng cửa sổ hình = ngắt kết nối
        break
      case 'error':
        if (e.code === 'lost') notice('lost')
        else if (e.code === 'display-mode') { state.settings.display = ''; save(settingsFile, state.settings); notice('display-mode') }
        break
    }
  }

  async function apply(patch: Partial<Settings>): Promise<void> {
    const old = state.settings
    const next = merge(old, { ...old, ...patch })
    if (patch.preset === 'auto') next.autoTier = 0      // chọn lại Tự động là cho thử lại từ mức cao nhất
    if (next.monitor !== old.monitor) next.display = '' // chế độ màn chỉ đúng cho từng màn
    state.settings = next
    nativeTheme.themeSource = next.theme
    save(settingsFile, next)
    const now = state.stats?.scene
    if (now && next.modes[now] !== old.modes[now]) toast(now)
    const before = liveOptions(old)
    liveOptions(next).forEach(([k, v], i) => { if (v !== before[i]![1]) engine.send(k, v) })
    if (sessionArgs(next, monitor()).join('\n') !== runningArgs) {
      if (state.phase === 'streaming' && !state.demo) state.needsReconnect = true
      else if (state.phase !== 'failed') { push(); await start(); return }
    } else state.needsReconnect = false
    if (patch.autoUpdate) updater.resume()
    push()
  }

  /* ---------- cập nhật ---------- */
  const feed = electronUpdater.autoUpdater
  feed.disableWebInstaller = true
  feed.logger = { info: (m: unknown) => log(`cập nhật: ${m}`), warn: (m: unknown) => log(`cập nhật: ${m}`), error: () => {} }
  const updater = new Updater({
    feed,
    canInstall: process.platform === 'win32' && existsSync(join(dirname(process.execPath), `Uninstall ${NAME}.exe`)),
    busy: () => state.phase === 'streaming' && !state.demo,
    auto: () => state.settings.autoUpdate && state.phase !== 'streaming',
    changed: (u) => { state.update = u; push() },
    log,
    run: (file) => runInstaller(join(process.resourcesPath, 'elevate.exe'), file, log),
    quit: () => app.quit()
  })

  state.update = updater.state

  /* ---------- bảng số liệu nổi trên hình ---------- */
  function placeHud(): void {
    if (!hud || hud.isDestroyed() || noWindow) return
    const v = video
    if (!v?.visible || (!state.settings.hud && !state.offer && !(state.hint && state.settings.keys) && !state.toast) || v.w < 300) { if (hud.isVisible()) hud.hide(); return }
    const r = { x: v.x, y: v.y, width: v.w, height: v.h }
    const dip = process.platform === 'win32' ? screen.screenToDipRect(null, r) : r
    const b = { x: Math.round(dip.x) + 16, y: Math.round(dip.y) + 16, width: Math.round(dip.width) - 32, height: state.offer || dip.width < 1412 ? 420 : 125 }
    const c = hud.getBounds()
    if (c.x !== b.x || c.y !== b.y || c.width !== b.width || c.height !== b.height) hud.setBounds(b)
    if (!hud.isVisible()) { hud.showInactive(); hud.setAlwaysOnTop(true, 'screen-saver') }
  }

  const prefs = { preload: join(import.meta.dirname, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false }
  const loadPage = (w: BrowserWindow, page: string): Promise<void> =>
    process.env.ELECTRON_RENDERER_URL ? w.loadURL(`${process.env.ELECTRON_RENDERER_URL}/${page}`) : w.loadFile(join(import.meta.dirname, '../renderer', page))

  hud = new BrowserWindow({ width: 960, height: 125, show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, webPreferences: prefs })
  hud.setIgnoreMouseEvents(true)
  void loadPage(hud, 'hud.html')

  const backdrop = (): string => (nativeTheme.shouldUseDarkColors ? '#141c2c' : '#e6eaf0')
  nativeTheme.on('updated', () => { if (win && !win.isDestroyed()) win.setBackgroundColor(backdrop()) })
  win = new BrowserWindow({
    width: 1000, height: 750, minWidth: 820, minHeight: 600, show: false, title: NAME, autoHideMenuBar: true,
    backgroundColor: backdrop(), webPreferences: prefs
  })
  win.removeMenu()
  for (const w of [win, hud]) {
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    w.webContents.on('will-navigate', (ev) => ev.preventDefault())
  }
  win.once('ready-to-show', () => { if (!noWindow) win?.show() })
  win.on('closed', () => { win = null; app.quit() })
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', (ev) => {
    if (quitting) return
    quitting = true
    ev.preventDefault()
    void engine.stop().finally(() => app.quit())
  })

  ipcMain.handle('get', () => state)
  ipcMain.handle('set', (_e, p: Partial<Settings>) => apply(p))
  ipcMain.handle('demo', async (_e, s: Sample | null) => {
    if (s !== null && !['video', 'film', 'full', 'portrait'].includes(s)) return
    state.demo = s; state.notice = null; crashes = 0
    await start()
  })
  ipcMain.handle('reconnect', () => { state.demo = null; crashes = 0; state.notice = null; return start() })
  ipcMain.handle('dismiss', () => { state.logSaved = ''; notice(null) })
  const saveLog = (dir: string): string => {
    const name = `${NAME}-log-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.txt`
    const file = join(dir, name)
    const { preset, autoTier, modes, youtube } = state.settings
    const own = state.settings.name.startsWith(NAME) ? [] : [state.settings.name]
    writeFileSync(file, buildReport(logFile, [header(), `Windows ${release()}`, `phase ${state.phase}, notice ${state.notice}`, JSON.stringify({ preset, autoTier, modes, youtube })], [hostname(), ...own]))
    return file
  }
  ipcMain.handle('save-log', () => {
    try {
      const file = saveLog(app.getPath('downloads'))
      state.logSaved = basename(file); shell.showItemInFolder(file); push()
    } catch (e) { log(`không lưu được nhật ký: ${e}`); notice('log-failed') }
  })
  ipcMain.handle('update', () => {
    if (store) return
    if (state.update.phase === 'ready' || (state.update.phase === 'available' && state.update.canInstall)) return updater.now()
    if (state.update.phase === 'available') return shell.openExternal(`${REPO}/releases/latest`)
    updater.check(true)
  })
  ipcMain.handle('help', (_e, w: string) => shell.openExternal(w === 'issues' ? `${REPO}/issues/new?${new URLSearchParams({ title: `[${app.getVersion()}] `, body: `${NAME} ${app.getVersion()}, Windows ${release()}\n\n` })}` : REPO))

  await loadPage(win, 'index.html')
  if (state.settings.name === NAME) state.settings.name = `${NAME} (${hostname()})`.slice(0, 50)
  const refresh = async (): Promise<void> => { if (engine.installed) { state.monitors = await engine.monitors(); push() } }
  await refresh()
  let t: NodeJS.Timeout | undefined
  const changed = (): void => { clearTimeout(t); t = setTimeout(() => void refresh(), 800) }
  screen.on('display-added', changed); screen.on('display-removed', changed); screen.on('display-metrics-changed', changed)
  await start()
  if (shotDir && process.argv.includes('--update')) await tryUpdate(shotDir)
  else if (shotDir) await shots(shotDir)
  else if (!store) { setTimeout(() => updater.check(), 5000); setInterval(() => updater.check(), 3600_000) }

  /** Test trong CI: đợi tải xong, chụp, rồi bấm cập nhật như người dùng. */
  async function tryUpdate(dir: string): Promise<void> {
    mkdirSync(dir, { recursive: true })
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    updater.check(true)
    for (let i = 0; i < 1200 && state.update.phase !== 'ready' && state.update.phase !== 'failed'; i++) await wait(100)
    await wait(500)
    try { if (win && !noWindow) writeFileSync(join(dir, 'app-update.png'), (await win.webContents.capturePage()).toPNG()) } catch { /* chỉ để xem */ }
    writeFileSync(join(dir, 'update.json'), JSON.stringify(state.update))
    if (state.update.phase === 'ready') await updater.install()
    else app.quit()
  }

  /** Đi qua các màn hình chính và chụp lại; dùng trong CI. */
  async function shots(dir: string): Promise<void> {
    const res: Record<string, unknown> = {}
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const until = async (ok: () => boolean, ms: number) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await wait(100); return ok() }
    const snap = async (w: BrowserWindow | null, name: string) => {
      try { if (w && !noWindow) writeFileSync(join(dir, `${name}.png`), (await w.webContents.capturePage()).toPNG()) } catch (e) { res[`${name}-error`] = String(e) }
    }
    mkdirSync(dir, { recursive: true })
    res.waiting = await until(() => state.phase === 'waiting', 60000)
    res.monitors = state.monitors; res.store = store; res.updateButton = win ? await win.webContents.executeJavaScript("!!document.querySelector('footer .check')") : null
    await wait(800); await snap(win, 'app-waiting')
    await apply({ hud: true, preset: 'smooth', modes: { video: 'auto', game: 'fit', portrait: 'auto' }, lang: 'vi' })
    state.demo = 'video'; await start()
    res.streaming = await until(() => state.phase === 'streaming' && !!state.stats && state.stats.crop[0] > 0, 40000)
    await wait(4000)
    res.stats = state.stats; res.window = video
    await snap(win, 'app-streaming'); await snap(hud, 'hud')
    writeFileSync(join(dir, 'fullscreen-now'), '')      // báo cho script chụp cả màn
    await until(() => existsSync(join(dir, 'screen-done')), 20000)
    await apply({ lang: 'en', modes: { ...state.settings.modes, video: 'fit' }, theme: 'dark' }); await wait(1500); res.fit = state.stats; await snap(win, 'app-en-dark')
    const isDark = (): Promise<unknown> => win ? win.webContents.executeJavaScript("matchMedia('(prefers-color-scheme: dark)').matches") : Promise.resolve(null)
    const dark = await isDark()
    await apply({ theme: 'light' }); await wait(500); await snap(win, 'app-en-light')
    res.theme = [dark, await isDark()]      // cần [true, false]
    await apply({ theme: 'system' })
    hint(0); await apply({ hud: false }); hint(20000); push(); await wait(800); await snap(hud, 'hud-keys'); hint(0); toast('video'); push(); await wait(800); await snap(hud, 'hud-toast'); toast(null); await apply({ hud: true })
    offer(1); push(); await wait(1200); await snap(hud, 'hud-offer'); offer(null)
    state.logSaved = basename(saveLog(dir)); push(); await wait(1500); await snap(win, 'app-log-saved'); state.logSaved = ''
    // game phải dùng kiểu hình riêng, không lấy của video
    await apply({ modes: { ...state.settings.modes, video: 'auto' } })
    state.demo = 'full'; await start()
    await until(() => state.phase === 'streaming' && state.stats?.scene === 'game', 40000); await wait(1500)
    res.scenes = { scene: state.stats?.scene, mode: state.stats?.mode, saved: state.settings.modes }
    state.demo = null; await start()
    res.waitingAgain = await until(() => state.phase === 'waiting', 30000)
    writeFileSync(join(dir, 'result.json'), JSON.stringify(res, null, 2))
    app.quit()
  }
}
