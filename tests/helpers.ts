import { Db } from '../src/main/db/database'
import { AppRepo, ProfileRepo } from '../src/main/repos/profiles'
import { SessionRepo } from '../src/main/repos/sessions'
import { SettingsRepo, SpotifySettingsRepo } from '../src/main/repos/settings'
import { ProjectRepo, TaskRepo } from '../src/main/repos/tasks'

export async function memoryDb() {
  const db = await Db.open(null)
  return {
    db,
    tasks: new TaskRepo(db),
    projects: new ProjectRepo(db),
    profiles: new ProfileRepo(db),
    apps: new AppRepo(db),
    sessions: new SessionRepo(db),
    settings: new SettingsRepo(db),
    spotifySettings: new SpotifySettingsRepo(db)
  }
}
