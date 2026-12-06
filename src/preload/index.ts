import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CHANNEL_NAMES, EVENT_NAMES } from '@shared/ipc-names'

// The renderer only gets two functions: invoke a whitelisted channel and
// subscribe to a whitelisted event. No Node or Electron objects leak through.
// Payloads are validated again in the main process.

const allowedChannels = new Set<string>(CHANNEL_NAMES)
const allowedEvents = new Set<string>(EVENT_NAMES)

const api = {
  invoke(channel: string, payload?: unknown) {
    if (!allowedChannels.has(channel)) return Promise.resolve({ ok: false, error: `Unknown channel ${channel}` })
    return ipcRenderer.invoke(channel, payload)
  },
  on(event: string, listener: (payload: unknown) => void) {
    if (!allowedEvents.has(event)) return () => undefined
    const wrapped = (_e: IpcRendererEvent, payload: unknown) => listener(payload)
    ipcRenderer.on(event, wrapped)
    return () => {
      ipcRenderer.removeListener(event, wrapped)
    }
  }
}

contextBridge.exposeInMainWorld('focusflow', api)
