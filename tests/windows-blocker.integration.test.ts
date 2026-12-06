import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { BlockerEngine, type BlockEvent } from '../src/main/blocker/engine'
import { CimProcessSource, TaskkillEnforcer, TasklistProcessSource } from '../src/main/blocker/windows'

// Real Windows enforcement against a throwaway copy of ping.exe renamed
// ff-dummy.exe. It never targets any real application or system process.
const enabled = process.platform === 'win32'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-it-'))
const dummy = path.join(dir, 'ff-dummy.exe')
if (enabled) fs.copyFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'PING.EXE'), dummy)

const children: ChildProcess[] = []
function launch() {
  const c = spawn(dummy, ['-n', '120', '127.0.0.1'], { windowsHide: true, stdio: 'ignore' })
  children.push(c)
  return c
}
const exited = (c: ChildProcess) => new Promise<number | null>((r) => (c.exitCode !== null ? r(c.exitCode) : c.once('exit', (code) => r(code))))

afterAll(() => {
  for (const c of children) c.kill()
  setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 500)
})

describe.runIf(enabled)('Windows blocker (integration)', () => {
  it('both scanners see a running process with its path', async () => {
    const c = launch()
    await new Promise((r) => setTimeout(r, 400))
    const cim = new CimProcessSource()
    const procs = await cim.list()
    cim.dispose()
    const mine = procs.find((p) => p.pid === c.pid)
    expect(mine?.name.toLowerCase()).toBe('ff-dummy.exe')
    expect(mine?.path?.toLowerCase()).toBe(dummy.toLowerCase())
    const tl = await new TasklistProcessSource().list()
    expect(tl.some((p) => p.pid === c.pid)).toBe(true)
    c.kill()
  }, 30_000)

  it('strict mode closes a blocked app and catches its relaunch', async () => {
    const source = new CimProcessSource()
    const engine = new BlockerEngine(source, new TaskkillEnforcer(), { immediate: false, intervalMs: () => 1e9 })
    const events: BlockEvent[] = []
    engine.on('event', (e: BlockEvent) => events.push(e))
    engine.start({
      sessionId: 1,
      mode: 'strict',
      rules: { blocked: [{ id: 1, name: 'Dummy', exeName: 'ff-dummy.exe', exePath: null, category: 'other' }], allowed: [], allowSpotify: true, selfPids: new Set([process.pid]) }
    })

    const first = launch()
    await new Promise((r) => setTimeout(r, 400))
    await engine.tick()
    await exited(first)
    await engine.tick() // now gone

    const second = launch()
    await new Promise((r) => setTimeout(r, 400))
    await engine.tick()
    await exited(second)

    engine.dispose()
    expect(events.map((e) => e.action)).toEqual(['force_closed', 'force_closed'])
    expect(events[1]!.relaunch).toBe(true)
  }, 60_000)

  it('leaves processes alone once the session stops', async () => {
    const source = new CimProcessSource()
    const engine = new BlockerEngine(source, new TaskkillEnforcer(), { immediate: false, intervalMs: () => 1e9 })
    engine.start({ sessionId: 1, mode: 'strict', rules: { blocked: [{ id: 1, name: 'Dummy', exeName: 'ff-dummy.exe', exePath: null, category: 'other' }], allowed: [], allowSpotify: true, selfPids: new Set() } })
    engine.stop()
    const c = launch()
    await new Promise((r) => setTimeout(r, 400))
    await engine.tick()
    expect(c.exitCode).toBeNull()
    c.kill()
    engine.dispose()
  }, 30_000)
})
