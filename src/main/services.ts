import type { Db } from './db/database'
import type { BlockerEngine } from './blocker/engine'
import type { AppRepo, ProfileRepo } from './repos/profiles'
import type { SessionRepo } from './repos/sessions'
import type { SettingsRepo, SpotifySettingsRepo } from './repos/settings'
import type { ProjectRepo, TaskRepo } from './repos/tasks'
import type { SessionEngine } from './session-engine'
import type { SpotifyClient } from './spotify/client'
import type { MediaSession } from './media-session'
import type { SystemAudio } from './audio'
import type { NativeHelper } from './native-helper'

export interface Services {
  db: Db
  dbPath: string
  dbError: string | null
  tasks: TaskRepo
  projects: ProjectRepo
  profiles: ProfileRepo
  apps: AppRepo
  sessions: SessionRepo
  settings: SettingsRepo
  spotifySettings: SpotifySettingsRepo
  blocker: BlockerEngine
  spotify: SpotifyClient
  media: MediaSession
  audio: SystemAudio
  helper: NativeHelper
  engine: SessionEngine
  selfPids: () => Set<number>
}
