import { describe, expect, it } from 'vitest'
import { plausible } from '../src/main/cover-lookup'

describe('online cover matching', () => {
  it('accepts the same track with different punctuation or extra artists', () => {
    expect(plausible({ artist: 'Zina Daoudia', title: 'Salba Salba' }, { artist: 'Zina Daoudia', title: 'Salba Salba (Live)' })).toBe(true)
    expect(plausible({ artist: 'Hamid El Mardi, Orchestre', title: 'Al Ghdidir' }, { artist: 'Hamid El Mardi', title: 'Al Ghdidir' })).toBe(true)
    expect(plausible({ artist: 'Beyoncé', title: 'Halo' }, { artist: 'Beyonce', title: 'Halo' })).toBe(true)
  })

  it('rejects a different artist or a different song', () => {
    expect(plausible({ artist: 'Zina Daoudia', title: 'Salba Salba' }, { artist: 'Adele', title: 'Hello' })).toBe(false)
    expect(plausible({ artist: 'Adele', title: 'Hello' }, { artist: 'Adele', title: 'Rolling in the Deep' })).toBe(false)
  })
})
