// Minimal message catalogue. English is complete; adding French means filling
// the `fr` table — any missing key falls back to English.

const en = {
  'nav.dashboard': 'Dashboard',
  'nav.focus': 'Focus Mode',
  'nav.tasks': 'Tasks',
  'nav.spotify': 'Spotify',
  'nav.blocking': 'App Blocking',
  'nav.stats': 'Statistics',
  'nav.history': 'History',
  'nav.settings': 'Settings',
  'action.startFocus': 'Start focus session',
  'action.pause': 'Pause',
  'action.resume': 'Resume',
  'action.stop': 'Stop',
  'action.cancel': 'Cancel',
  'action.save': 'Save',
  'action.delete': 'Delete',
  'phase.focus': 'Focus',
  'phase.short_break': 'Short Break',
  'phase.long_break': 'Long Break'
} as const

export type MessageKey = keyof typeof en

const fr: Partial<Record<MessageKey, string>> = {}

const catalogues = { en, fr } as const
let current: keyof typeof catalogues = 'en'

export function setLocale(locale: 'en' | 'fr') {
  current = locale
}

export function t(key: MessageKey): string {
  return (catalogues[current] as Partial<Record<MessageKey, string>>)[key] ?? en[key]
}
