import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rm } from 'node:fs'
import { join } from 'node:path'

// Tên cho tới bản 0.3.0
const OLD_DATA = 'KinMan'
const OLD_CACHE = 'kinman-updater'

/** Thư mục dữ liệu. Lần đầu chạy sau khi đổi tên thì chuyển thư mục cũ sang, để giữ nguyên cài đặt. */
export function dataDir(appData: string, suffix = ''): string {
  const dir = join(appData, `Brimcast${suffix}`), old = join(appData, OLD_DATA + suffix)
  if (existsSync(dir) || !existsSync(old)) return dir
  try {
    renameSync(old, dir)
    for (const f of readdirSync(dir)) if (f.startsWith('kinman')) renameSync(join(dir, f), join(dir, f.replace('kinman', 'brimcast')))
  } catch {
    // có chương trình đang giữ thư mục cũ: chỉ chép cài đặt
    try { mkdirSync(dir, { recursive: true }); if (!existsSync(join(dir, 'settings.json'))) copyFileSync(join(old, 'settings.json'), join(dir, 'settings.json')) } catch { /* chưa có cài đặt */ }
  }
  return dir
}

/**
 * Thư mục dữ liệu của bản Microsoft Store. Phải khác tên với bản GitHub: Windows cho gói Store đọc thấy AppData thật
 * nhưng ghi sang chỗ riêng, dùng chung tên thì hai bên lẫn vào nhau. Lần đầu chạy thì chép cài đặt của bản GitHub sang.
 */
export function storeDir(appData: string, suffix = ''): string {
  const dir = join(appData, `Brimcast-Store${suffix}`), to = join(dir, 'settings.json')
  if (existsSync(to)) return dir
  const from = ['Brimcast', OLD_DATA].map((n) => join(appData, n + suffix, 'settings.json')).find((f) => existsSync(f))
  if (from) try { mkdirSync(dir, { recursive: true }); copyFileSync(from, to) } catch { /* dùng cài đặt mặc định */ }
  return dir
}

/** Bộ cài cũ đã tải về nằm ở đây, hơn trăm MB. Đang bị giữ thì lần mở sau xoá tiếp. */
export function cleanOld(localAppData: string): void {
  rm(join(localAppData, OLD_CACHE), { recursive: true, force: true }, () => { /* để lần sau */ })
}
