// Renders the FocusFlow logo SVG to PNG/ICO with Electron. Run: npx electron scripts/make-icons.cjs
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow, nativeImage } = require('electron')

const out = path.join(__dirname, '..', 'resources')

const svg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bez" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a2a33"/><stop offset="1" stop-color="#0b0b0f"/>
    </linearGradient>
    <radialGradient id="disc" cx="36%" cy="30%" r="80%">
      <stop offset="0" stop-color="#7ef0a8"/><stop offset=".5" stop-color="#1db954"/><stop offset="1" stop-color="#0a5a28"/>
    </radialGradient>
  </defs>
  <rect x="8" y="8" width="240" height="240" rx="72" fill="url(#bez)"/>
  <rect x="14" y="14" width="228" height="228" rx="66" fill="#0d0d11"/>
  <circle cx="128" cy="132" r="86" fill="#000" opacity=".55"/>
  <circle cx="128" cy="128" r="86" fill="url(#disc)"/>
  <circle cx="128" cy="128" r="85" fill="none" stroke="#c8ffdc" stroke-opacity=".35" stroke-width="2"/>
  <path d="M128 70 a58 58 0 1 1 -58 58" fill="none" stroke="#06140c" stroke-width="18" stroke-linecap="round"/>
  <circle cx="128" cy="128" r="20" fill="#06140c"/>
</svg>`

function ico(pngs) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(pngs.length, 4)
  const dir = Buffer.alloc(16 * pngs.length)
  let offset = 6 + dir.length
  pngs.forEach(({ size, buf }, i) => {
    const o = i * 16
    dir.writeUInt8(size >= 256 ? 0 : size, o)
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1)
    dir.writeUInt16LE(1, o + 4)
    dir.writeUInt16LE(32, o + 6)
    dir.writeUInt32LE(buf.length, o + 8)
    dir.writeUInt32LE(offset, o + 12)
    offset += buf.length
  })
  return Buffer.concat([header, dir, ...pngs.map((p) => p.buf)])
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true })
  const win = new BrowserWindow({ width: 512, height: 512, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } })
  const html = `<html><body style="margin:0;background:transparent">${svg(512)}</body></html>`
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  await new Promise((r) => setTimeout(r, 400))
  const big = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 })
  const sized = (s) => nativeImage.createFromBuffer(big.toPNG()).resize({ width: s, height: s, quality: 'best' })
  fs.writeFileSync(path.join(out, 'icon.png'), sized(512).toPNG())
  fs.writeFileSync(path.join(out, 'tray.png'), sized(32).toPNG())
  fs.writeFileSync(path.join(out, 'icon.ico'), ico([16, 24, 32, 48, 64, 128, 256].map((size) => ({ size, buf: sized(size).toPNG() }))))
  console.log('icons written to', out)
  app.quit()
})
