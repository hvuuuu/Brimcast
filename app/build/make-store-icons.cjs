// Vẽ các cỡ icon mà Microsoft Store cần từ icon.svg. Chỉ chạy lại khi đổi icon: node build/make-store-icons.cjs (cần Playwright)
const { chromium } = require('playwright')
const { readFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')
const read = (f) => `data:image/svg+xml;base64,${readFileSync(join(__dirname, f)).toString('base64')}`
const big = read('icon.svg'), small = read('icon-small.svg'), dir = join(__dirname, 'appx')
// [tên, rộng, cao, cỡ icon]
const list = []
for (const [s, k] of [[100, 1], [200, 2], [400, 4]]) {
  list.push([`StoreLogo.scale-${s}`, 50 * k, 50 * k, 50 * k], [`Square44x44Logo.scale-${s}`, 44 * k, 44 * k, 44 * k])
  list.push([`Square150x150Logo.scale-${s}`, 150 * k, 150 * k, 96 * k], [`Wide310x150Logo.scale-${s}`, 310 * k, 150 * k, 96 * k])
}
for (const n of [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256]) for (const f of ['', '_altform-unplated', '_altform-lightunplated']) list.push([`Square44x44Logo.targetsize-${n}${f}`, n, n, n])

;(async () => {
  mkdirSync(dir, { recursive: true })
  const b = await chromium.launch(), p = await b.newPage()
  for (const [name, w, h, i] of list) {
    await p.setViewportSize({ width: w, height: h })
    await p.setContent(`<style>*{margin:0}body{width:${w}px;height:${h}px;display:grid;place-items:center;background:transparent}</style><img width=${i} height=${i} src="${i <= 24 ? small : big}">`)
    await p.screenshot({ path: join(dir, `${name}.png`), omitBackground: true })
  }
  await b.close()
})()
