import type { Channel, EventName, IpcResult } from '../shared/ipc'

declare global {
  interface Window {
    focusflow: {
      invoke(channel: Channel, payload?: unknown): Promise<IpcResult<unknown>>
      on(event: EventName, listener: (payload: unknown) => void): () => void
    }
  }
}

export {}
