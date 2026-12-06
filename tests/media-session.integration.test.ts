import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SystemAudio } from '../src/main/audio'
import { MediaSession } from '../src/main/media-session'
import { NativeHelper } from '../src/main/native-helper'

// Talks to the real Windows media session and Core Audio through
// resources/ff-media.exe. Never changes anything audible: playback is only
// read, and the volume is written back to the value it already had.
const exe = path.join(__dirname, '..', 'resources', 'ff-media.exe')
const enabled = process.platform === 'win32' && fs.existsSync(exe)

describe.runIf(enabled)('native helper (integration)', () => {
  it('returns Spotify playback with title, artist and cover, or null', async () => {
    const helper = new NativeHelper(exe)
    const media = new MediaSession(helper)
    const first = await media.playback()
    if (first) {
      expect(first.source).toBe('windows')
      expect(first.track?.name).toBeTruthy()
      expect(typeof first.track?.artists).toBe('string')
      expect(first.track?.image === null || first.track?.image?.startsWith('data:image/')).toBe(true)
    } else expect(first).toBeNull()
    // Second call within the cache window is served from memory.
    expect(await media.playback()).toBe(first)
    helper.dispose()
  }, 30_000)

  it('reads and writes the real system volume (round trip, no audible change)', async () => {
    const helper = new NativeHelper(exe)
    const audio = new SystemAudio(helper)
    const before = await audio.refresh()
    expect(before.available).toBe(true)
    expect(before.volume).toBeGreaterThanOrEqual(0)
    expect(before.volume).toBeLessThanOrEqual(100)
    const after = await audio.setVolume(before.volume)
    expect(after.volume).toBe(before.volume)
    // Rapid slider-style writes collapse to the last value.
    await Promise.all([audio.setVolume(before.volume), audio.setVolume(before.volume)])
    expect((await audio.refresh()).volume).toBe(before.volume)
    // Mute state is written back exactly as it was.
    await audio.setMuted(before.muted)
    expect((await audio.refresh()).muted).toBe(before.muted)
    helper.dispose()
  }, 30_000)
})
