import type { Mode, Sample } from './types'

export interface Rect { x: number; y: number; w: number; h: number }
type Crop = [l: number, t: number, r: number, b: number]

/** Khung iPhone 16 Pro Max và phần có hình bên trong, cho hình minh hoạ lúc chưa kết nối. */
export const SAMPLES: Record<Sample, { w: number; h: number; bars: Crop }> = {
  video: { w: 2868, h: 1320, bars: [261, 0, 261, 0] },
  film: { w: 2868, h: 1320, bars: [261, 169, 261, 169] },
  full: { w: 2868, h: 1320, bars: [0, 0, 0, 0] },
  portrait: { w: 1320, h: 2868, bars: [0, 0, 0, 0] }
}

/** Cùng quy tắc với km_crop_for trong engine. */
export function cropFor(mode: Mode, w: number, h: number, bars: Crop, da: number): Crop {
  if (mode === 'fit') return [0, 0, 0, 0]
  let [l, t, r, b] = bars
  const cw = w - l - r
  const ch = h - t - b
  const a = cw / ch
  const same = a < 1 === da < 1
  if ((mode === 'fill' && same) || (mode === 'auto' && Math.abs(a / da - 1) < 0.03)) {
    if (a > da) { const x = (cw - ch * da) / 2; l += x; r += x }
    else { const x = (ch - cw / da) / 2; t += x; b += x }
  }
  return [l, t, r, b]
}

/** Vị trí cả khung iPhone (kể cả phần bị cắt) trên màn, tính theo tỉ lệ 0..1 của màn. */
export function place(mode: Mode, w: number, h: number, crop: Crop, da: number): Rect {
  const [l, t, r, b] = crop
  const vw = w - l - r
  const vh = h - t - b
  const a = vw / vh
  let W = 1
  let H = 1
  if (mode !== 'stretch') { if (a > da) H = da / a; else W = a / da }
  const sx = W / vw
  const sy = H / vh
  return { x: (1 - W) / 2 - l * sx, y: (1 - H) / 2 - t * sy, w: w * sx, h: h * sy }
}

/** Phần màn hình có hình, 0..1 */
export function coverage(mode: Mode, w: number, h: number, crop: Crop, bars: Crop, da: number): number {
  const p = place(mode, w, h, crop, da)
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  const x0 = clamp(p.x + (bars[0] / w) * p.w)
  const x1 = clamp(p.x + p.w - (bars[2] / w) * p.w)
  const y0 = clamp(p.y + (bars[1] / h) * p.h)
  const y1 = clamp(p.y + p.h - (bars[3] / h) * p.h)
  return (x1 - x0) * (y1 - y0)
}
