import type { Stats } from '../shared/types'

/**
 * Nhận ra lúc máy hoặc wifi không theo kịp. FPS thấp không phải bằng chứng:
 * iPhone gửi ít khung khi màn đứng yên. Chỉ tính khung bị bỏ và độ trễ tăng dần.
 */
export class LoadWatch {
  private seconds = 0
  private bad: boolean[] = []

  reset(): void { this.seconds = 0; this.bad = [] }

  /** true: nên hạ một bậc */
  add(s: Stats): boolean {
    if (++this.seconds <= 5) return false
    const total = s.shown + s.dropped
    const dropping = s.rx >= 15 && total > 0 && s.dropped / total > 0.15
    this.bad.push(dropping || s.late > 400)
    if (this.bad.length > 12) this.bad.shift()
    if (this.bad.filter(Boolean).length < 8) return false
    this.reset()
    return true
  }
}
