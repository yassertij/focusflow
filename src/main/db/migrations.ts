import type { Db } from './database'

// Append-only. Each entry upgrades the schema by one version (PRAGMA
// user_version) inside a transaction. Never edit a migration once shipped.

const DEFAULT_NOTIFY = JSON.stringify({
  sessionStart: true,
  sessionEnd: true,
  breakStart: true,
  breakEnd: true,
  deadline: true,
  blockedApp: true
})

export const migrations: ((db: Db) => void)[] = [
  // v1 — core schema
  (db) => {
    db.exec(`
      CREATE TABLE projects (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#8B5CF6',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE tasks (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','completed','archived')),
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
        estimated_min INTEGER,
        actual_ms INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        completed_at INTEGER,
        deadline INTEGER,
        planned_for INTEGER,
        project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL
      );
      CREATE INDEX idx_tasks_status ON tasks(status);
      CREATE INDEX idx_tasks_deadline ON tasks(deadline);
      CREATE INDEX idx_tasks_project ON tasks(project_id);
      CREATE INDEX idx_tasks_completed ON tasks(completed_at);

      CREATE TABLE tags (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE
      );

      CREATE TABLE task_tags (
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (task_id, tag_id)
      );

      CREATE TABLE focus_profiles (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT 'target',
        focus_min INTEGER NOT NULL DEFAULT 25,
        short_break_min INTEGER NOT NULL DEFAULT 5,
        long_break_min INTEGER NOT NULL DEFAULT 15,
        sessions_before_long INTEGER NOT NULL DEFAULT 4,
        playlist_uri TEXT,
        playlist_name TEXT,
        notifications_json TEXT NOT NULL DEFAULT '${DEFAULT_NOTIFY}',
        blocking_mode TEXT NOT NULL DEFAULT 'soft' CHECK (blocking_mode IN ('off','warn','soft','strict')),
        recovery_policy TEXT NOT NULL DEFAULT 'pause' CHECK (recovery_policy IN ('pause','resume','end')),
        allow_spotify INTEGER NOT NULL DEFAULT 1,
        builtin INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE applications (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        exe_name TEXT NOT NULL,
        exe_path TEXT,
        category TEXT NOT NULL DEFAULT 'other',
        created_at INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX idx_apps_exe ON applications(lower(exe_name), lower(coalesce(exe_path, '')));

      CREATE TABLE allowed_applications (
        profile_id INTEGER NOT NULL REFERENCES focus_profiles(id) ON DELETE CASCADE,
        application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
        PRIMARY KEY (profile_id, application_id)
      );

      CREATE TABLE blocked_applications (
        profile_id INTEGER NOT NULL REFERENCES focus_profiles(id) ON DELETE CASCADE,
        application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
        PRIMARY KEY (profile_id, application_id)
      );

      CREATE TABLE focus_sessions (
        id INTEGER PRIMARY KEY,
        phase TEXT NOT NULL CHECK (phase IN ('focus','short_break','long_break')),
        outcome TEXT NOT NULL DEFAULT 'active' CHECK (outcome IN ('active','completed','interrupted','abandoned')),
        planned_ms INTEGER NOT NULL,
        focus_ms INTEGER NOT NULL DEFAULT 0,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
        task_title TEXT,
        profile_id INTEGER REFERENCES focus_profiles(id) ON DELETE SET NULL,
        profile_name TEXT,
        blocking_mode TEXT NOT NULL DEFAULT 'off',
        cycle_index INTEGER NOT NULL DEFAULT 0,
        state_json TEXT,
        last_heartbeat INTEGER
      );
      CREATE INDEX idx_sessions_started ON focus_sessions(started_at);
      CREATE INDEX idx_sessions_task ON focus_sessions(task_id);
      CREATE INDEX idx_sessions_outcome ON focus_sessions(outcome);

      CREATE TABLE distraction_events (
        id INTEGER PRIMARY KEY,
        session_id INTEGER REFERENCES focus_sessions(id) ON DELETE CASCADE,
        app_name TEXT NOT NULL,
        exe_name TEXT NOT NULL,
        action TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        occurred_at INTEGER NOT NULL
      );
      CREATE INDEX idx_distractions_time ON distraction_events(occurred_at);
      CREATE INDEX idx_distractions_session ON distraction_events(session_id);

      CREATE TABLE user_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE spotify_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `)
  },

  // v2 — built-in focus profiles (application lists start empty: the user decides)
  (db) => {
    const now = Date.now()
    const profiles: [string, string, string, number, number, number, string][] = [
      ['Programming', 'Deep coding sessions. Editor, terminal and docs stay available.', 'code', 50, 10, 20, 'soft'],
      ['Studying', 'Classic Pomodoro rhythm for reading, revision and practice.', 'book', 25, 5, 15, 'soft'],
      ['Writing', 'Long uninterrupted blocks for drafting and editing.', 'pen', 45, 10, 20, 'soft'],
      ['Office Work', 'Email, docs and meetings with light guard rails.', 'briefcase', 30, 5, 15, 'warn'],
      ['Custom Profile', 'Your own rules. Edit everything.', 'sliders', 25, 5, 15, 'warn']
    ]
    profiles.forEach(([name, desc, icon, focus, sb, lb, mode], i) => {
      db.run(
        `INSERT INTO focus_profiles (name, description, icon, focus_min, short_break_min, long_break_min, blocking_mode, builtin, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [name, desc, icon, focus, sb, lb, mode, i, now]
      )
    })
  }
]
