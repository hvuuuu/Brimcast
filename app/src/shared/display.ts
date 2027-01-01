import type { Monitor } from './types'

/** Tên quen gọi của các cỡ màn phổ biến; cỡ không có tên nằm trong nhóm "Cỡ khác". */
const NAMES: Record<string, string> = {
  '7680x4320': '8K', '5120x2880': '5K', '3840x2160': '4K', '3840x1600': '4K 21:9', '5120x1440': '5K 32:9',
  '3440x1440': '2K 21:9', '3200x2000': '3.2K', '3200x1800': '3.2K', '2880x1800': '2.8K', '2560x1600': '2.5K', '2560x1440': '2K',
  '2560x1080': 'Full HD 21:9', '1920x1200': 'Full HD 16:10', '1920x1080': 'Full HD', '1600x900': 'HD+', '1280x720': 'HD'
}

export interface Size { w: number; h: number; name: string }

/** Chế độ màn dùng khi để "Giữ nguyên". */
export function homeOf(m: Monitor): { w: number; h: number; hz: number } {
  const [w, h, hz] = m.home ?? [m.w, m.h, m.hz]
  return { w, h, hz }
}

/** "1920x1080 (Full HD)"; brackets = false thì "1920x1080 Full HD", để đặt được trong một cặp ngoặc khác. */
export function sizeLabel(w: number, h: number, brackets = true): string {
  const n = NAMES[`${w}x${h}`]
  return `${w}x${h}${n ? (brackets ? ` (${n})` : ` ${n}`) : ''}`
}

/** Các cỡ màn hỗ trợ, lớn trước. Cỡ đang dùng hoặc đang chọn luôn nằm trong nhóm phổ biến. */
export function sizes(m: Monitor, display: string): { common: Size[]; other: Size[] } {
  const all = new Map<string, Size>()
  for (const [w, h] of m.modes) all.set(`${w}x${h}`, { w, h, name: NAMES[`${w}x${h}`] ?? '' })
  const list = [...all.values()].sort((a, b) => b.w * b.h - a.w * a.h)
  const common = (x: Size): boolean => x.name !== '' || (x.w === homeOf(m).w && x.h === homeOf(m).h) || display.startsWith(`${x.w}x${x.h}@`)
  return { common: list.filter(common), other: list.filter((x) => !common(x)) }
}

/** Tần số quét của một cỡ, cao trước. Windows hay liệt kê cả 59 lẫn 60: chỉ giữ số tròn, trừ khi số lẻ đang được chọn. */
export function rates(m: Monitor, w: number, h: number, chosen = 0): number[] {
  const all = new Set(m.modes.filter((x) => x[0] === w && x[1] === h).map((x) => x[2]))
  return [...all].filter((z) => z === chosen || !all.has(z + 1)).sort((a, b) => b - a)
}

export function parseDisplay(d: string): { w: number; h: number; hz: number } | null {
  const x = /^(\d+)x(\d+)@(\d+)$/.exec(d)
  return x && { w: Number(x[1]), h: Number(x[2]), hz: Number(x[3]) }
}

/** Đổi cỡ thì giữ tần số quét nếu cỡ mới có, không thì lấy số cao nhất. */
export function withSize(m: Monitor, display: string, w: number, h: number): string {
  const hz = parseDisplay(display)?.hz ?? homeOf(m).hz
  const list = rates(m, w, h, hz)
  return list.length ? `${w}x${h}@${list.includes(hz) ? hz : list[0]}` : ''
}
