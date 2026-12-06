import { describe, expect, it } from 'vitest'
import { categorize, evaluate, findViolations, groupByApp, isProtected, type RuleSet, type RunningProcess } from '@shared/blocking-rules'
import { BlockerEngine, type BlockEvent, type Enforcer, type ProcessSource } from '../src/main/blocker/engine'
import { parseTasklistCsv } from '../src/main/blocker/windows'
import type { AppEntry } from '@shared/types'

const discord: AppEntry = { id: 1, name: 'Discord', exeName: 'discord.exe', exePath: 'C:\\Users\\me\\AppData\\Local\\Discord\\app-1\\Discord.exe', category: 'communication' }
const steam: AppEntry = { id: 2, name: 'Steam', exeName: 'steam.exe', exePath: null, category: 'game' }
const code: AppEntry = { id: 3, name: 'VS Code', exeName: 'code.exe', exePath: null, category: 'development' }

const rules = (over: Partial<RuleSet> = {}): RuleSet => ({ blocked: [discord, steam], allowed: [code], allowSpotify: true, selfPids: new Set([999]), ...over })
const proc = (pid: number, name: string, path: string | null = null): RunningProcess => ({ pid, name, path })

describe('allow/block rules', () => {
  it('blocks listed apps by exe name, case-insensitively', () => {
    expect(evaluate(proc(10, 'Steam.exe'), rules())).toMatchObject({ action: 'block' })
    expect(evaluate(proc(11, 'DISCORD.EXE'), rules())).toMatchObject({ action: 'block' })
  })

  it('never blocks Windows system processes, even if a profile lists them', () => {
    const evil: AppEntry = { id: 9, name: 'Explorer', exeName: 'explorer.exe', exePath: null, category: 'other' }
    for (const name of ['explorer.exe', 'svchost.exe', 'csrss.exe', 'winlogon.exe', 'Taskmgr.exe', 'MsMpEng.exe', 'lsass.exe']) {
      expect(isProtected(name)).toBe(true)
      expect(evaluate(proc(5, name), rules({ blocked: [evil, { ...evil, exeName: name }] })).action).toBe('allow')
    }
  })

  it('never blocks FocusFlow itself', () => {
    const self: AppEntry = { id: 7, name: 'x', exeName: 'whatever.exe', exePath: null, category: 'other' }
    expect(evaluate(proc(999, 'whatever.exe'), rules({ blocked: [self] }))).toEqual({ action: 'allow', reason: 'self' })
  })

  it('allowlist wins over blocklist', () => {
    const r = rules({ blocked: [discord, steam, code] })
    expect(evaluate(proc(1, 'code.exe'), r)).toEqual({ action: 'allow', reason: 'allowlisted' })
  })

  it('lets Spotify through only when enabled', () => {
    const sp: AppEntry = { id: 4, name: 'Spotify', exeName: 'spotify.exe', exePath: null, category: 'music' }
    expect(evaluate(proc(1, 'Spotify.exe'), rules({ blocked: [sp] })).action).toBe('allow')
    expect(evaluate(proc(1, 'Spotify.exe'), rules({ blocked: [sp], allowSpotify: false })).action).toBe('block')
  })

  it('matches by full path when both sides have one', () => {
    expect(evaluate(proc(1, 'other.exe', discord.exePath), rules()).action).toBe('block')
  })

  it('groups multi-process apps into one violation', () => {
    const v = findViolations([proc(1, 'Discord.exe'), proc(2, 'Discord.exe'), proc(3, 'steam.exe'), proc(4, 'notepad.exe')], rules())
    const g = groupByApp(v)
    expect(g).toHaveLength(2)
    expect(g.find((x) => x.app.id === 1)?.pids).toEqual([1, 2])
  })

  it('categorises common apps', () => {
    expect(categorize('Steam', 'steam.exe')).toBe('game')
    expect(categorize('Discord')).toBe('communication')
    expect(categorize('Visual Studio Code', 'code.exe')).toBe('development')
    expect(categorize('Calculator')).toBe('other')
  })

  it('parses tasklist CSV output', () => {
    const csv = '"System Idle Process","0","Services","0","8 K"\r\n"Discord.exe","4242","Console","1","120,000 K"\r\n'
    expect(parseTasklistCsv(csv)).toEqual([
      { pid: 0, name: 'System Idle Process', path: null },
      { pid: 4242, name: 'Discord.exe', path: null }
    ])
  })
})

class FakeSource implements ProcessSource {
  readonly kind = 'cim' as const
  procs: RunningProcess[] = []
  async list() {
    return this.procs
  }
  dispose() {}
}

class FakeEnforcer implements Enforcer {
  calls: { pids: number[]; force: boolean }[] = []
  fail: string | null = null
  constructor(private readonly source: FakeSource) {}
  async close(pids: number[], force: boolean) {
    this.calls.push({ pids, force })
    if (this.fail) return { ok: false, error: this.fail }
    if (force) this.source.procs = this.source.procs.filter((p) => !pids.includes(p.pid))
    return { ok: true }
  }
}

function setup(mode: 'warn' | 'soft' | 'strict') {
  let now = 0
  const source = new FakeSource()
  const enforcer = new FakeEnforcer(source)
  const engine = new BlockerEngine(source, enforcer, { graceMs: 5000, now: () => now, intervalMs: () => 1e9, immediate: false })
  const events: BlockEvent[] = []
  engine.on('event', (e: BlockEvent) => events.push(e))
  engine.start({ sessionId: 1, mode, rules: rules() })
  return { engine, source, enforcer, events, advance: (ms: number) => (now += ms) }
}

describe('blocker engine', () => {
  it('warn mode logs but never closes anything', async () => {
    const { engine, source, enforcer, events } = setup('warn')
    source.procs = [proc(10, 'steam.exe')]
    await engine.tick()
    expect(enforcer.calls).toHaveLength(0)
    expect(events.map((e) => e.action)).toEqual(['warned'])
    engine.stop()
  })

  it('soft mode asks politely, then forces after the grace period', async () => {
    const { engine, source, enforcer, events, advance } = setup('soft')
    source.procs = [proc(10, 'steam.exe')]
    await engine.tick()
    expect(enforcer.calls).toEqual([{ pids: [10], force: false }])
    advance(2000)
    await engine.tick()
    expect(enforcer.calls).toHaveLength(1) // still in grace period
    advance(4000)
    await engine.tick()
    expect(enforcer.calls[1]).toEqual({ pids: [10], force: true })
    expect(events.map((e) => e.action)).toEqual(['closed', 'force_closed'])
    engine.stop()
  })

  it('detects relaunch attempts', async () => {
    const { engine, source, events } = setup('strict')
    source.procs = [proc(10, 'steam.exe')]
    await engine.tick() // force-closed, removed
    await engine.tick() // gone
    source.procs = [proc(11, 'steam.exe')]
    await engine.tick()
    expect(events).toHaveLength(2)
    expect(events[1]!.relaunch).toBe(true)
    expect(events[1]!.detail).toMatch(/relaunch/i)
    engine.stop()
  })

  it('emergency override suspends enforcement until it expires', async () => {
    const { engine, source, enforcer, advance } = setup('strict')
    engine.setOverride(60_000)
    source.procs = [proc(10, 'steam.exe')]
    await engine.tick()
    expect(enforcer.calls).toHaveLength(0)
    advance(61_000)
    await engine.tick()
    expect(enforcer.calls).toHaveLength(1)
    engine.stop()
  })

  it('reports a process it cannot close once, and stops retrying', async () => {
    const { engine, source, enforcer, events } = setup('strict')
    enforcer.fail = 'Access denied'
    source.procs = [proc(10, 'steam.exe')]
    await engine.tick()
    await engine.tick()
    expect(enforcer.calls).toHaveLength(1)
    expect(events.map((e) => e.action)).toEqual(['failed'])
    engine.stop()
  })

  it('does nothing after stop and reports unavailable without a scanner', async () => {
    const { engine, source, enforcer } = setup('strict')
    engine.stop()
    source.procs = [proc(10, 'steam.exe')]
    await engine.tick()
    expect(enforcer.calls).toHaveLength(0)
    expect(engine.status().running).toBe(false)

    const none = new BlockerEngine(null, null)
    none.start({ sessionId: 1, mode: 'soft', rules: rules() })
    expect(none.status().available).toBe(false)
    expect(none.status().lastError).toMatch(/unavailable/)
  })
})
