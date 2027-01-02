import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { ControlPhase } from '../shared/types'

export type ControlEvent =
  | { ev: 'state'; phase: ControlPhase; step: string }
  | { ev: 'paired'; name: string | null }
  | { ev: 'failed'; code: string; detail: string }
  | { ev: 'clipboard'; text?: string; image?: string }

export interface ControlOptions { dir: string; data: string; onEvent(e: ControlEvent): void; onLog(l: string): void }

/**
 * Phần điều khiển iPhone (control/helper.py), chạy bằng Python đi kèm. Bản đóng gói không có thư mục đó thì app ẩn hẳn mục Điều khiển.
 * Nói chuyện mỗi dòng một JSON. Không ghi nhật ký lệnh gửi đi: trong đó có phím người dùng gõ và thứ người dùng copy.
 */
export class Control {
  private child: ChildProcessWithoutNullStreams | null = null
  constructor(private o: ControlOptions) {}

  get exe(): string { return join(this.o.dir, 'python', ...(process.platform === 'win32' ? ['python.exe'] : ['bin', 'python3'])) }
  get available(): boolean { return existsSync(this.exe) && existsSync(join(this.o.dir, 'helper.py')) }

  start(): void {
    if (this.child || !this.available) return
    const c = spawn(this.exe, ['-I', '-X', 'utf8', join(this.o.dir, 'helper.py'), '--data', this.o.data], { windowsHide: true, cwd: this.o.dir })
    this.child = c
    c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8')
    let rest = ''
    let parts: string[] = []      // ảnh từ iPhone là một dòng dài nhiều MB, đừng nối và tách lại sau mỗi mẩu
    c.stdout.on('data', (d: string) => {
      if (!d.includes('\n')) { parts.push(d); return }
      rest += parts.join(''); parts = []
      const lines = (rest + d).split(/\r?\n/)
      rest = lines.pop() ?? ''
      for (const l of lines) {
        let e: ControlEvent
        try { e = JSON.parse(l) as ControlEvent } catch { continue }
        if (this.child === c) this.o.onEvent(e)
      }
    })
    c.stderr.on('data', (d: string) => { for (const l of d.split(/\r?\n/)) if (l.trim()) this.o.onLog(`điều khiển: ${l}`) })
    c.stdin.on('error', () => {})
    let ended = false
    const end = (why: string): void => {
      if (ended) return
      ended = true
      if (this.child !== c) return
      this.child = null
      this.o.onEvent({ ev: 'failed', code: 'helper', detail: why })
      this.o.onEvent({ ev: 'state', phase: 'idle', step: '' })
    }
    c.on('error', (e) => end(String(e)))
    c.on('exit', (code) => end(`exit ${code}`))
  }

  send(m: { cmd: string; [k: string]: unknown }): void {
    if (!this.child && (m.cmd === 'setup' || m.cmd === 'connect')) this.start()
    this.child?.stdin.write(`${JSON.stringify(m)}\n`)
  }

  /** Đợi một chút cho nó báo iPhone dừng chia sẻ; quá lâu thì tắt ngang, iPhone tự dọn sau chừng nửa phút. */
  stop(): Promise<void> {
    const c = this.child
    this.child = null
    if (!c || c.exitCode !== null) return Promise.resolve()
    return new Promise((done) => {
      const kill = setTimeout(() => c.kill('SIGKILL'), 4000)
      c.once('exit', () => { clearTimeout(kill); done() })
      c.stdin.end('{"cmd":"quit"}\n')
    })
  }
}
