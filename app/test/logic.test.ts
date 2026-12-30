import { describe, expect, it } from 'vitest'
import { LoadWatch } from '../src/main/adapt'
import { cleanName, effectiveTier, qualityFor, sessionArgs } from '../src/main/args'
import { type EngineEvent, LineReader } from '../src/main/protocol'
import { defaults, merge } from '../src/main/settings'
import { coverage, cropFor, place, SAMPLES } from '../src/shared/geometry'
import type { Monitor, Stats } from '../src/shared/types'

const mon = (h: number): Monitor => ({ id: '\\\\.\\DISPLAY1', name: '', primary: true, x: 0, y: 0, w: (h * 16) / 9, h, hz: 60, modes: [[(h * 16) / 9, h, 60]] })
const da = 16 / 9
const st = (p: Partial<Stats> = {}): Stats => ({ rx: 60, shown: 60, dropped: 0, mbps: 20, late: 5, w: 1920, h: 884, codec: 'h264', mode: 'auto', crop: [0, 0, 0, 0], ...p })

describe('preset', () => {
  it('4K dùng H.265, 1080p thì không', () => {
    expect(sessionArgs({ ...defaults('vi'), preset: 'max' }, mon(2160)).join(' ')).toContain('-s 3840x2160@60 -fps 60 -FPSdata -nofreeze -h265')
    const smooth = sessionArgs({ ...defaults('vi'), preset: 'smooth' }, mon(2160)).join(' ')
    expect(smooth).toContain('-s 1920x1080@60 -fps 60'); expect(smooth).toContain('-vsync no'); expect(smooth).not.toContain('-h265')
  })
  it('Tự động không xin 4K cho màn 1080p và hạ dần từng bậc', () => {
    const s = defaults('vi')
    expect(qualityFor(s, mon(2160)).height).toBe(2160)
    expect(effectiveTier(s, mon(1080))).toBe(1)
    expect(qualityFor({ ...s, autoTier: 2 }, mon(2160))).toMatchObject({ height: 1080, fps: 30 })
  })
  it('tên không thể bị hiểu thành tham số', () => {
    expect(cleanName('-hls')).toBe('hls'); expect(cleanName('  ')).toBe('Kín Màn')
    expect(new TextEncoder().encode(cleanName('ế'.repeat(60))).length).toBeLessThanOrEqual(50)
  })
})

describe('tự hạ mức', () => {
  it('màn đứng yên (fps thấp) không bị coi là quá tải', () => {
    const w = new LoadWatch(); for (let i = 0; i < 60; i++) expect(w.add(st({ rx: 2, shown: 2 }))).toBe(false)
  })
  it('bỏ khung kéo dài thì hạ, giật thoáng qua thì không', () => {
    const w = new LoadWatch(); let hit = 0
    for (let i = 0; i < 60; i++) if (w.add(st(i % 10 < 3 ? { shown: 30, dropped: 30 } : {}))) hit++
    expect(hit).toBe(0)
    w.reset(); for (let i = 0; i < 14; i++) if (w.add(st({ shown: 30, dropped: 30 }))) hit++
    expect(hit).toBe(1)
  })
  it('trễ dồn do wifi cũng tính', () => {
    const w = new LoadWatch(); let hit = false; for (let i = 0; i < 14; i++) hit ||= w.add(st({ late: 900 })); expect(hit).toBe(true)
  })
})

it('đọc stdout bị cắt giữa dòng và bỏ qua dòng hỏng', () => {
  const ev: EngineEvent[] = []; const log: string[] = []
  const r = new LineReader((e) => ev.push(e), (l) => log.push(l))
  r.push('UxPlay 1.74\r\n@KM {"ev":"rea'); r.push('dy","port":7}\r\n@KM {hỏng\n')
  expect(ev).toEqual([{ ev: 'ready', port: 7 }]); expect(log).toHaveLength(2)
})

it('file cài đặt hỏng không làm sai kiểu', () => {
  const m = merge(defaults('vi'), { mode: 'x', preset: 'max', custom: { height: 9999, fps: 30 }, display: '1;rm', monitor: 'C:', hud: 'yes' })
  expect(m).toMatchObject({ mode: 'auto', preset: 'max', custom: { height: 1080, fps: 30 }, display: '', monitor: '', hud: false })
})

describe('hình minh hoạ khớp với engine', () => {
  const cov = (mode: 'auto' | 'fit' | 'fill' | 'stretch', k: keyof typeof SAMPLES) => { const d = SAMPLES[k]; return coverage(mode, d.w, d.h, cropFor(mode, d.w, d.h, d.bars, da), d.bars, da) }
  it('video 16:9 kín màn ở Tự động, 67% ở Vừa khung', () => { expect(cov('auto', 'video')).toBeGreaterThan(0.995); expect(cov('fit', 'video')).toBeCloseTo(0.669, 2) })
  it('game giữ đủ hình ở Tự động, kín ở Phủ kín', () => { const p = place('auto', 2868, 1320, cropFor('auto', 2868, 1320, [0, 0, 0, 0], da), da); expect(p.w).toBeCloseTo(1); expect(cov('fill', 'full')).toBeCloseTo(1) })
  it('cầm dọc không bị Phủ kín cắt', () => { expect(cropFor('fill', 1320, 2868, [0, 0, 0, 0], da)).toEqual([0, 0, 0, 0]) })
})
