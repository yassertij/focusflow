import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import fs from 'node:fs'

/**
 * One long-lived ff-media.exe (native/ff-media.cs) shared by the media-session
 * and system-audio services. Line protocol: one command in, one JSON line out,
 * answered strictly in order, so requests are serialised here.
 */
export type HelperReply = { ok: boolean; error?: string } & Record<string, unknown>

export class NativeHelper {
  private child: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private waiters: ((line: string | null) => void)[] = []
  private queue: Promise<unknown> = Promise.resolve()
  readonly available: boolean
  /** Called whenever the helper restarts (its per-process memory is gone). */
  onRestart: (() => void) | null = null

  constructor(private readonly exePath: string) {
    this.available = process.platform === 'win32' && fs.existsSync(exePath)
  }

  private ensure() {
    if (this.child && this.child.exitCode === null) return this.child
    const child = spawn(this.exePath, [], { windowsHide: true })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      this.buffer += chunk
      let i: number
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, i).trim()
        this.buffer = this.buffer.slice(i + 1)
        this.waiters.shift()?.(line)
      }
    })
    const fail = () => {
      if (this.child !== child) return
      this.child = null
      this.buffer = ''
      for (const w of this.waiters.splice(0)) w(null)
      this.onRestart?.()
    }
    child.on('exit', fail)
    child.on('error', fail)
    this.child = child
    return child
  }

  request(cmd: string, timeoutMs = 12_000): Promise<HelperReply> {
    const run = () =>
      new Promise<HelperReply>((resolve) => {
        if (!this.available) return resolve({ ok: false, error: 'Native helper unavailable on this system' })
        const timer = setTimeout(() => {
          this.child?.kill()
          resolve({ ok: false, error: 'Native helper timed out' })
        }, timeoutMs)
        this.waiters.push((line) => {
          clearTimeout(timer)
          if (line === null) return resolve({ ok: false, error: 'Native helper stopped' })
          try {
            resolve(JSON.parse(line) as HelperReply)
          } catch {
            resolve({ ok: false, error: 'Unreadable native helper reply' })
          }
        })
        try {
          this.ensure().stdin.write(`${cmd}\n`)
        } catch (e) {
          this.waiters.pop()
          clearTimeout(timer)
          resolve({ ok: false, error: (e as Error).message })
        }
      })
    const p = this.queue.then(run, run)
    this.queue = p
    return p
  }

  dispose() {
    try {
      this.child?.stdin.write('quit\n')
    } catch {
      /* already gone */
    }
    this.child?.kill()
    this.child = null
  }
}
