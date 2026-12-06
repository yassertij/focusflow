import fs from 'node:fs'
import path from 'node:path'
import { safeStorage } from 'electron'

export interface SpotifyTokens {
  accessToken: string
  refreshToken: string
  expiresAt: number
  scope: string
}

/**
 * Tokens are encrypted with Electron safeStorage, which on Windows uses DPAPI
 * bound to the current Windows user. They are never written to the database.
 * If encryption is unavailable, tokens stay in memory for this run only.
 */
export class TokenStore {
  private memory: SpotifyTokens | null = null

  constructor(private readonly file: string) {}

  get persistent() {
    return safeStorage.isEncryptionAvailable()
  }

  load(): SpotifyTokens | null {
    if (this.memory) return this.memory
    if (!this.persistent || !fs.existsSync(this.file)) return null
    try {
      const json = safeStorage.decryptString(fs.readFileSync(this.file))
      const parsed = JSON.parse(json) as SpotifyTokens
      if (typeof parsed.refreshToken !== 'string') return null
      this.memory = parsed
      return parsed
    } catch {
      fs.rmSync(this.file, { force: true })
      return null
    }
  }

  save(tokens: SpotifyTokens) {
    this.memory = tokens
    if (!this.persistent) return
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    fs.writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(tokens)))
    fs.renameSync(tmp, this.file)
  }

  clear() {
    this.memory = null
    fs.rmSync(this.file, { force: true })
  }
}
