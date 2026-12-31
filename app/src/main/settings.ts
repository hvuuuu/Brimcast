import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { Lang, Settings } from '../shared/types'

export function defaults(lang: Lang): Settings {
  return {
    lang, theme: 'system', name: 'Kín Màn', mode: 'auto', preset: 'auto', autoTier: 0,
    custom: { height: 1080, fps: 60, lowLatency: false },
    monitor: '', display: '', fullscreen: true, onTop: false, hud: false, youtube: true
  }
}

/** Chỉ nhận trường đúng kiểu, để file hỏng hay bản cũ không làm app chết. */
export function merge(base: Settings, raw: unknown): Settings {
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Record<string, unknown>
  const out = { ...base, custom: { ...base.custom } }
  const oneOf = <T>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d)
  out.lang = oneOf(r.lang, ['vi', 'en'] as const, base.lang)
  out.theme = oneOf(r.theme, ['system', 'light', 'dark'] as const, base.theme)
  out.mode = oneOf(r.mode, ['auto', 'fit', 'fill', 'stretch'] as const, base.mode)
  out.preset = oneOf(r.preset, ['auto', 'smooth', 'sharp', 'max', 'custom'] as const, base.preset)
  out.autoTier = oneOf(r.autoTier, [0, 1, 2] as const, base.autoTier as 0)
  if (typeof r.name === 'string') out.name = r.name.slice(0, 60)
  if (typeof r.monitor === 'string' && /^(\\\\\.\\DISPLAY\d+)?$/.test(r.monitor)) out.monitor = r.monitor
  if (typeof r.display === 'string' && /^(\d{3,5}x\d{3,5}@\d{2,3})?$/.test(r.display)) out.display = r.display
  for (const k of ['fullscreen', 'onTop', 'hud', 'youtube'] as const) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean
  if (r.custom && typeof r.custom === 'object') {
    const c = r.custom as Record<string, unknown>
    out.custom.height = oneOf(c.height, [720, 1080, 1440, 2160] as const, base.custom.height)
    out.custom.fps = oneOf(c.fps, [30, 60] as const, base.custom.fps)
    if (typeof c.lowLatency === 'boolean') out.custom.lowLatency = c.lowLatency
  }
  return out
}

export function load(file: string, lang: Lang): Settings {
  try { return merge(defaults(lang), existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null) } catch { return defaults(lang) }
}
export function save(file: string, s: Settings): void {
  try { writeFileSync(file + '.tmp', JSON.stringify(s, null, 2)); renameSync(file + '.tmp', file) } catch (e) { console.error('save settings', e) }
}
