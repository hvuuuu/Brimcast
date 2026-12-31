// Gói cho Microsoft Store: npm run dist:store. Bản GitHub vẫn dùng electron-builder.yml, không bị ảnh hưởng.
const { readFileSync, writeFileSync } = require('node:fs')

// Ba giá trị này lấy ở Partner Center > Product management > Product identity, phải khớp từng ký tự.
// Chưa có thì dùng giá trị thử: gói chỉ cài được trên máy tin chứng chỉ thử.
const id = {
  identityName: process.env.STORE_IDENTITY_NAME || 'hvuuuu.Brimcast',
  publisher: process.env.STORE_PUBLISHER || 'CN=Brimcast Test',
  publisherDisplayName: process.env.STORE_PUBLISHER_NAME || 'hvuuuu'
}

module.exports = {
  extends: './electron-builder.yml',
  directories: { output: 'dist-store', buildResources: 'build' },
  win: { target: [{ target: 'appx', arch: ['x64'] }] },
  appx: {
    ...id,
    applicationId: 'Brimcast',
    displayName: 'Brimcast',
    backgroundColor: 'transparent',
    languages: ['en-US', 'vi-VN'],
    minVersion: '10.0.17763.0',
    maxVersionTested: '10.0.26100.0',
    customExtensionsPath: 'build/store-extensions.xml',
    artifactName: 'Brimcast-Store-${version}.${ext}'
  },
  // Store không nhận phiên bản bắt đầu bằng 0, nên số đầu của gói luôn hơn số trong app một đơn vị: 0.4.2 -> 1.4.2.0, 1.0.0 -> 2.0.0.0
  appxManifestCreated(path) {
    const xml = readFileSync(path, 'utf8')
    const out = xml.replace(/(<Identity[^>]*\bVersion=")(\d+)/, (_m, a, major) => a + (Number(major) + 1))
    if (out === xml) throw new Error('không thấy Version trong AppxManifest.xml')
    writeFileSync(path, out)
  }
}
