import type { Mode, Monitor, Scene, Stats } from '../shared/types'

export type EngineEvent =
  | { ev: 'ready'; port: number }
  | { ev: 'monitors'; list: Monitor[] }
  | { ev: 'client'; name: string; model: string }
  | { ev: 'connections'; n: number }
  | { ev: 'stream'; on: boolean }
  | { ev: 'video'; w: number; h: number; codec: string }
  | ({ ev: 'stats' } & Stats)
  | { ev: 'crop'; l: number; t: number; r: number; b: number }
  | { ev: 'mode'; scene: Scene; mode: Mode }
  | { ev: 'window'; visible: boolean; fullscreen: boolean; x: number; y: number; w: number; h: number }
  | { ev: 'key'; key: 'close' | 'stats' | 'keys' | 'lower' }
  | { ev: 'report'; data: Record<string, number> }
  | { ev: 'error'; code: string; detail: string }
  | { ev: 'demo-done'; frames: number }

/** Tách dòng từ stdout; dòng của engine có tiền tố "@KM ". */
export class LineReader {
  private rest = ''
  constructor(private onEvent: (e: EngineEvent) => void, private onLog: (line: string) => void) {}

  push(chunk: string): void {
    const lines = (this.rest + chunk).split(/\r?\n/)
    this.rest = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('@KM ')) { if (line.trim()) this.onLog(line); continue }
      let e: EngineEvent
      try { e = JSON.parse(line.slice(4)) as EngineEvent } catch { this.onLog(line); continue }
      this.onEvent(e)
    }
  }
}
