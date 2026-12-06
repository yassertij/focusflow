import { EventEmitter } from 'node:events'
import type { AudioState } from '@shared/types'
import type { NativeHelper } from './native-helper'

/**
 * System volume of the default Windows output device, through the Core Audio
 * API (IAudioEndpointVolume) in the native helper — the same control as the
 * taskbar volume slider. Emits 'changed' whenever the value is (re)read.
 */
export class SystemAudio extends EventEmitter {
  private state: AudioState = { available: false, volume: 0, muted: false, error: null }
  private pendingVolume: number | null = null
  private writing: Promise<void> | null = null

  constructor(private readonly helper: NativeHelper) {
    super()
    if (!helper.available) this.state = { ...this.state, error: 'Volume control needs Windows (native helper missing).' }
  }

  current(): AudioState {
    return this.state
  }

  private apply(r: { ok: boolean; error?: string; volume?: unknown; muted?: unknown }): AudioState {
    if (r.ok && typeof r.volume === 'number') this.state = { available: true, volume: r.volume, muted: r.muted === true, error: null }
    else this.state = { ...this.state, available: false, error: r.error ?? 'No audio output device' }
    this.emit('changed', this.state)
    return this.state
  }

  async refresh(): Promise<AudioState> {
    return this.apply(await this.helper.request('vol', 5000))
  }

  /**
   * Slider drags send many values; only the latest one is written, so the
   * helper never falls behind and the final position always wins.
   */
  async setVolume(volume: number): Promise<AudioState> {
    this.pendingVolume = Math.max(0, Math.min(100, Math.round(volume)))
    this.state = { ...this.state, volume: this.pendingVolume, muted: this.pendingVolume === 0 ? this.state.muted : false }
    if (!this.writing) {
      this.writing = (async () => {
        while (this.pendingVolume !== null) {
          const v = this.pendingVolume
          this.pendingVolume = null
          this.apply(await this.helper.request(`setvol ${v}`, 5000))
        }
      })().finally(() => {
        this.writing = null
      })
    }
    await this.writing
    return this.state
  }

  async setMuted(muted: boolean): Promise<AudioState> {
    return this.apply(await this.helper.request(`mute ${muted ? 1 : 0}`, 5000))
  }

  async toggleMute(): Promise<AudioState> {
    const s = await this.refresh()
    return this.setMuted(!s.muted)
  }
}
