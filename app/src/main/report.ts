import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

/**
 * Nhật ký ghi có xoay vòng: đầy thì đẩy sang file .prev, nên phần mới nhất (lúc lỗi) luôn còn.
 * Lần mở app trước cũng nằm ở .prev, vì hay phải mở lại app rồi mới báo lỗi được.
 */
export function rotate(file: string, header: string): void {
  try { if (existsSync(file)) renameSync(file, prevOf(file)) } catch { /* đang bị chương trình khác mở: ghi đè luôn */ }
  try { writeFileSync(file, `${header}\n`) } catch { /* đĩa đầy: bỏ qua */ }
}
export const prevOf = (file: string): string => file.replace(/\.log$/, '.prev.log')

/** Bỏ những thứ nhận ra được người dùng, vì trang báo lỗi là công khai. */
export function redact(text: string, names: string[] = []): string {
  const found = [...text.matchAll(/"ev":"client","name":"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!)
  const plain = found.map((n) => { try { return JSON.parse(`"${n}"`) as string } catch { return n } })
  const all = [...new Set([...names, ...found, ...plain])].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length)
  let t = text
  for (const n of all) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu'), '<tên>')
  return t
    .replace(/([\\/]+(?:Users|home)[\\/]+)[^\\/\r\n"']+/gi, '$1<tên>')
    .replace(/\b([a-z]+):\/\/([^\s/"'<>]+)[^\s"'<>]*/gi, '$1://$2/…')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '<ip>')
    .replace(/(?<![\w:])[0-9a-f]{1,4}(?::[0-9a-f]{0,4}){3,7}(?![\w:])/gi, '<địa chỉ>')
    .replace(/(\bdevice_?id\s*=\s*)(?:<[^>\n]*>|[^\s,]+)/gi, '$1<mã>')
    .replace(/(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{43}=/g, '<mã>')
    .replace(/\b[0-9a-f]{24,}\b/gi, '<mã>')
}

export function buildReport(logFile: string, info: string[], names: string[]): string {
  const read = (f: string): string => { try { return readFileSync(f, 'utf8') } catch { return '' } }
  // tên iPhone chỉ được ghi một lần lúc kết nối, nên lọc cả hai phần cùng lúc
  return redact([...info, '', '===== Lần trước / Previous =====', read(prevOf(logFile)), '===== Lần này / Current =====', read(logFile)].join('\r\n'), names)
}
