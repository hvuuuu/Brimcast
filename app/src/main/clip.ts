import { createHash } from 'node:crypto'

export type Clip = { text: string } | { image: string }

export interface ClipOptions {
  /** đọc bộ nhớ tạm của Windows; null là trống, hoặc là thứ không nên chia sẻ */
  read(): Promise<Clip | null>
  write(c: Clip): Promise<boolean>
  send(c: Clip): void
}

/** 16 MB: đủ cho ảnh chụp màn 4K */
export const CLIP_LIMIT = 16 * 1024 * 1024

/**
 * Copy dán chung giữa máy tính và iPhone. Chỉ gửi sang iPhone lúc người dùng vừa chuyển sang hình iPhone,
 * nên thứ copy để dán trong Windows không đi đâu cả nếu không bấm vào hình.
 */
export class ClipShare {
  /** thứ hai bên đang cùng có, để không gửi lại và không dội ngược */
  private same = ''
  private last: Promise<unknown> = Promise.resolve()
  constructor(private o: ClipOptions) {}

  private mark(c: Clip): string {
    return createHash('sha1').update('text' in c ? `t${c.text.replace(/\r\n/g, '\n')}` : `i${c.image}`).digest('hex')
  }

  /** lần lượt từng việc, để đang ghi thứ từ iPhone thì không đọc nhầm thứ cũ */
  private turn<T>(job: () => Promise<T>): Promise<T> {
    const p = this.last.then(job)
    this.last = p.catch(() => {})
    return p
  }

  /** ok: hỏi lại sau khi đọc xong, vì lúc đó người dùng có thể đã rời khỏi hình */
  toPhone(ok: () => boolean = () => true): Promise<boolean> {
    return this.turn(async () => {
      if (!ok()) return false
      const c = await this.o.read()
      if (!ok() || !c || ('text' in c ? !c.text || c.text.length > CLIP_LIMIT : c.image.length > CLIP_LIMIT * 4 / 3)) return false
      const m = this.mark(c)
      if (m === this.same) return false
      this.same = m
      this.o.send('text' in c ? { text: c.text.replace(/\r\n/g, '\n') } : c)
      return true
    })
  }

  fromPhone(c: Clip): Promise<void> {
    return this.turn(async () => {
      if (!await this.o.write(c)) return
      // đọc lại, vì Windows lưu ảnh theo kiểu khác với lúc ghi vào
      const now = await this.o.read()
      if (now) this.same = this.mark(now)
    })
  }

  /** nối lại từ đầu: bộ nhớ tạm của iPhone có thể đã khác */
  forget(): void { this.same = '' }
}
