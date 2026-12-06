// Plain lists used by the sandboxed preload (which cannot load npm packages).
// tests/ipc.test.ts checks they stay in sync with the schemas in ipc.ts.

export const CHANNEL_NAMES = [
  'app:info', 'app:openUserData', 'app:openExternal', 'app:relaunch', 'app:setView', 'app:show', 'mini:toggle', 'mini:hide', 'mini:setHeight',
  'widget:setMode', 'widget:dragStart', 'widget:dragMove', 'widget:dragEnd', 'widget:menu', 'widget:hover', 'widget:state',
  'audio:get', 'audio:setVolume', 'audio:setMuted', 'audio:openSettings',
  'session:setDuration', 'session:quickStart',
  'settings:get', 'settings:update',
  'tasks:list', 'tasks:create', 'tasks:update', 'tasks:delete', 'tags:list',
  'projects:list', 'projects:create', 'projects:update', 'projects:delete',
  'session:snapshot', 'session:start', 'session:pause', 'session:resume', 'session:stop', 'session:restart',
  'session:recover', 'session:override', 'session:completeTask',
  'history:list', 'history:delete', 'stats:get', 'stats:dashboard', 'export:csv',
  'profiles:list', 'profiles:save', 'profiles:duplicate', 'profiles:delete',
  'apps:list', 'apps:discover', 'apps:add', 'apps:pick', 'apps:remove', 'apps:updateCategory', 'apps:icon', 'apps:running',
  'blocker:status', 'blocker:test', 'distractions:list',
  'spotify:status', 'spotify:settings', 'spotify:updateSettings', 'spotify:connect', 'spotify:disconnect',
  'spotify:playback', 'spotify:control', 'spotify:mediaKey', 'spotify:playlists', 'spotify:devices',
  'spotify:transfer', 'spotify:playContext', 'spotify:openApp', 'spotify:search',
  'data:clear', 'data:backup'
] as const

export const EVENT_NAMES = [
  'session:changed',
  'session:summary',
  'blocker:changed',
  'blocker:blocked',
  'spotify:changed',
  'settings:changed',
  'nav',
  'app:error',
  'audio:changed',
  'widget:mode'
] as const
