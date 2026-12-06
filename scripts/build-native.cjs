// Compiles native/ff-media.cs into resources/ff-media.exe with the .NET Framework
// C# compiler that ships with every Windows 10/11 install. Run: node scripts/build-native.cjs
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

if (process.platform !== 'win32') {
  console.log('build-native: skipped (not Windows)')
  process.exit(0)
}

const root = path.join(__dirname, '..')
const windir = process.env.SystemRoot || 'C:\\Windows'
const fw = path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319')
const csc = path.join(fw, 'csc.exe')
const wm = path.join(windir, 'System32', 'WinMetadata')
/** Locate a .NET 4.x assembly (or contract facade) in the Windows GAC. */
function gac(name) {
  const dir = path.join(windir, 'Microsoft.NET', 'assembly', 'GAC_MSIL', name)
  const ver = fs.readdirSync(dir).filter((d) => d.startsWith('v4.0')).sort().pop()
  const file = path.join(dir, ver, `${name}.dll`)
  if (!fs.existsSync(file)) throw new Error(`Missing ${file}`)
  return file
}

const refs = [
  path.join(wm, 'Windows.Media.winmd'),
  path.join(wm, 'Windows.Foundation.winmd'),
  path.join(wm, 'Windows.Storage.winmd'),
  gac('System.Runtime'),
  gac('System.Runtime.InteropServices.WindowsRuntime'),
  path.join(fw, 'System.Core.dll')
]

const out = path.join(root, 'resources', 'ff-media.exe')
execFileSync(csc, ['/nologo', '/optimize+', '/target:exe', '/platform:anycpu', `/out:${out}`, ...refs.map((r) => `/r:${r}`), path.join(root, 'native', 'ff-media.cs')], {
  stdio: 'inherit'
})
console.log('built', out)
