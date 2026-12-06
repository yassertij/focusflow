import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { RunningProcess } from '@shared/blocking-rules'
import type { Enforcer, ProcessSource } from './engine'

const SYSTEM32 = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32`
const POWERSHELL = `${SYSTEM32}\\WindowsPowerShell\\v1.0\\powershell.exe`
const TASKKILL = `${SYSTEM32}\\taskkill.exe`
const TASKLIST = `${SYSTEM32}\\tasklist.exe`

const END = '<<FOCUSFLOW_END>>'

// Long-lived PowerShell host answering "scan" requests over stdin, so each
// scan costs one CIM query instead of a new PowerShell process.
const SCAN_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $rows = Get-CimInstance -ClassName Win32_Process -Property ProcessId,Name,ExecutablePath |
    ForEach-Object { "$($_.ProcessId)\`t$($_.Name)\`t$($_.ExecutablePath)" }
  [Console]::Out.WriteLine(($rows -join "\`n"))
  [Console]::Out.WriteLine('${END}')
  [Console]::Out.Flush()
}
`

function encode(script: string) {
  return Buffer.from(script, 'utf16le').toString('base64')
}

export class CimProcessSource implements ProcessSource {
  readonly kind = 'cim' as const
  private child: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private pending: { resolve: (p: RunningProcess[]) => void; reject: (e: Error) => void; timer: NodeJS.Timeout } | null = null

  private ensure() {
    if (this.child && !this.child.killed && this.child.exitCode === null) return this.child
    const child = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encode(SCAN_SCRIPT)], {
      windowsHide: true
    })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => this.onData(chunk))
    child.on('exit', () => {
      this.child = null
      this.fail(new Error('Process scanner exited'))
    })
    child.on('error', (e) => this.fail(e))
    this.child = child
    return child
  }

  private onData(chunk: string) {
    this.buffer += chunk
    const idx = this.buffer.indexOf(END)
    if (idx === -1 || !this.pending) return
    const body = this.buffer.slice(0, idx)
    this.buffer = this.buffer.slice(idx + END.length).replace(/^\r?\n/, '')
    const procs: RunningProcess[] = []
    for (const line of body.split(/\r?\n/)) {
      const [pid, name, path] = line.split('\t')
      const n = Number(pid)
      if (!name || !Number.isFinite(n)) continue
      procs.push({ pid: n, name: name.trim(), path: path?.trim() || null })
    }
    const p = this.pending
    this.pending = null
    clearTimeout(p.timer)
    p.resolve(procs)
  }

  private fail(err: Error) {
    if (!this.pending) return
    const p = this.pending
    this.pending = null
    clearTimeout(p.timer)
    p.reject(err)
  }

  list(): Promise<RunningProcess[]> {
    if (this.pending) return Promise.reject(new Error('Scan already in progress'))
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.fail(new Error('Process scan timed out'))
        this.child?.kill()
      }, 15_000)
      this.pending = { resolve, reject, timer }
      this.buffer = ''
      try {
        this.ensure().stdin.write('scan\n')
      } catch (e) {
        this.fail(e as Error)
      }
    })
  }

  dispose() {
    this.child?.stdin.end()
    this.child?.kill()
    this.child = null
  }
}

/** Fallback when PowerShell/CIM is unavailable. No executable paths. */
export class TasklistProcessSource implements ProcessSource {
  readonly kind = 'tasklist' as const
  list(): Promise<RunningProcess[]> {
    return new Promise((resolve, reject) => {
      execFile(TASKLIST, ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
        if (err) return reject(err)
        resolve(parseTasklistCsv(stdout))
      })
    })
  }
  dispose() {}
}

export function parseTasklistCsv(csv: string): RunningProcess[] {
  const out: RunningProcess[] = []
  for (const line of csv.split(/\r?\n/)) {
    const cells = [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1]!.replace(/""/g, '"'))
    const name = cells[0]
    const pid = Number(cells[1])
    if (name && Number.isFinite(pid)) out.push({ pid, name, path: null })
  }
  return out
}

/** Picks the CIM scanner when it answers, otherwise tasklist. */
export async function createProcessSource(): Promise<ProcessSource | null> {
  if (process.platform !== 'win32') return null
  const cim = new CimProcessSource()
  try {
    const list = await cim.list()
    if (list.length > 0) return cim
  } catch {
    cim.dispose()
  }
  const tl = new TasklistProcessSource()
  try {
    await tl.list()
    return tl
  } catch {
    return null
  }
}

export class TaskkillEnforcer implements Enforcer {
  close(pids: number[], force: boolean): Promise<{ ok: boolean; error?: string }> {
    const args = pids.flatMap((p) => ['/PID', String(p)])
    if (force) args.push('/T', '/F')
    return new Promise((resolve) => {
      execFile(TASKKILL, args, { windowsHide: true }, (err, _stdout, stderr) => {
        if (!err) return resolve({ ok: true })
        const msg = String(stderr || err.message)
        // Processes that exited on their own between scan and kill are a success.
        if (/not found|no running instance/i.test(msg)) return resolve({ ok: true })
        if (/access is denied/i.test(msg))
          return resolve({ ok: false, error: 'Access denied: the app runs with administrator rights, so FocusFlow cannot close it without elevation.' })
        // A polite close on a windowless process fails; treat as "needs force".
        if (!force && /could not be terminated|only be terminated forcefully/i.test(msg)) return resolve({ ok: true })
        resolve({ ok: false, error: msg.trim().split(/\r?\n/)[0] || 'taskkill failed' })
      })
    })
  }
}

const MEDIA_KEYS = { playpause: 0xb3, next: 0xb0, previous: 0xb1 } as const

/** Sends a system media key (works with the Spotify desktop app, no Premium needed). */
export function sendMediaKey(key: keyof typeof MEDIA_KEYS): Promise<void> {
  const vk = MEDIA_KEYS[key]
  const script = `
Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class FfKeys{[DllImport("user32.dll")]public static extern void keybd_event(byte vk,byte scan,uint flags,UIntPtr extra);}'
[FfKeys]::keybd_event(${vk},0,0,[UIntPtr]::Zero)
[FfKeys]::keybd_event(${vk},0,2,[UIntPtr]::Zero)
`
  return new Promise((resolve, reject) => {
    execFile(POWERSHELL, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encode(script)], { windowsHide: true }, (err) =>
      err ? reject(err) : resolve()
    )
  })
}
