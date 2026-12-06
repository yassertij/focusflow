import fs from 'node:fs'
import path from 'node:path'
import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import { migrations } from './migrations'

export type Param = SqlValue | boolean | undefined
type Row = Record<string, SqlValue>

/**
 * SQLite via sql.js (WebAssembly): no native module to rebuild for Electron.
 * The whole database lives in memory and is written to disk atomically
 * (temp file + rename) shortly after every write and on shutdown.
 */
export class Db {
  private saveTimer: NodeJS.Timeout | null = null
  private dirty = false
  private txDepth = 0

  private constructor(
    private readonly sql: Database,
    readonly filePath: string | null
  ) {}

  static async open(filePath: string | null, opts: { wasmBinary?: Uint8Array; backupDir?: string } = {}): Promise<Db> {
    const SQL = await initSqlJs(opts.wasmBinary ? { wasmBinary: opts.wasmBinary as unknown as ArrayBuffer } : undefined)
    let data: Uint8Array | undefined
    if (filePath && fs.existsSync(filePath)) data = new Uint8Array(fs.readFileSync(filePath))
    const db = new Db(new SQL.Database(data), filePath)
    db.sql.exec('PRAGMA foreign_keys = ON;')
    const before = db.userVersion()
    if (data && before < migrations.length && opts.backupDir) db.backup(opts.backupDir, `pre-migration-v${before}`)
    db.migrate()
    return db
  }

  userVersion(): number {
    return Number(this.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0)
  }

  private migrate() {
    const current = this.userVersion()
    for (let v = current; v < migrations.length; v++) {
      const m = migrations[v]!
      this.tx(() => {
        m(this)
        this.sql.exec(`PRAGMA user_version = ${v + 1}`)
      })
    }
  }

  exec(sql: string) {
    this.sql.exec(sql)
    this.markDirty()
  }

  all<T = Row>(sql: string, params: Param[] = []): T[] {
    const stmt = this.sql.prepare(sql)
    try {
      stmt.bind(params.map(norm))
      const out: T[] = []
      while (stmt.step()) out.push(stmt.getAsObject() as T)
      return out
    } finally {
      stmt.free()
    }
  }

  get<T = Row>(sql: string, params: Param[] = []): T | undefined {
    return this.all<T>(sql, params)[0]
  }

  run(sql: string, params: Param[] = []): { changes: number; lastId: number } {
    const stmt = this.sql.prepare(sql)
    try {
      stmt.run(params.map(norm))
    } finally {
      stmt.free()
    }
    const changes = this.sql.getRowsModified()
    const lastId = Number(this.sql.exec('SELECT last_insert_rowid() AS id')[0]?.values[0]?.[0] ?? 0)
    this.markDirty()
    return { changes, lastId }
  }

  tx<T>(fn: () => T): T {
    if (this.txDepth > 0) {
      this.txDepth++
      try {
        return fn()
      } finally {
        this.txDepth--
      }
    }
    this.sql.exec('BEGIN')
    this.txDepth = 1
    try {
      const out = fn()
      this.sql.exec('COMMIT')
      this.txDepth = 0
      this.markDirty()
      return out
    } catch (err) {
      this.sql.exec('ROLLBACK')
      throw err
    } finally {
      this.txDepth = 0
    }
  }

  private markDirty() {
    if (this.txDepth > 0 || !this.filePath) return
    this.dirty = true
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.flush()
    }, 250)
  }

  /** Write to disk atomically. Safe to call repeatedly. */
  flush() {
    if (!this.filePath || !this.dirty) return
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    const tmp = `${this.filePath}.tmp`
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true })
    fs.writeFileSync(tmp, Buffer.from(this.sql.export()))
    // sql.js export() resets connection pragmas.
    this.sql.exec('PRAGMA foreign_keys = ON;')
    fs.renameSync(tmp, this.filePath)
    this.dirty = false
  }

  /** Snapshot the current database to backupDir, keeping the 10 newest. */
  backup(backupDir: string, label = 'auto'): string {
    fs.mkdirSync(backupDir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const target = path.join(backupDir, `focusflow-${label}-${stamp}.db`)
    fs.writeFileSync(target, Buffer.from(this.sql.export()))
    this.sql.exec('PRAGMA foreign_keys = ON;')
    const files = fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith('focusflow-') && f.endsWith('.db'))
      .map((f) => ({ f, t: fs.statSync(path.join(backupDir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
    for (const old of files.slice(10)) fs.rmSync(path.join(backupDir, old.f), { force: true })
    return target
  }

  close() {
    this.flush()
    this.sql.close()
  }
}

function norm(v: Param): SqlValue {
  if (v === undefined) return null
  if (typeof v === 'boolean') return v ? 1 : 0
  return v
}
