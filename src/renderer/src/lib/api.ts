import type { Channel, ChannelInput, ChannelOutput, EventName, EventPayloads, IpcResult } from '@shared/ipc'

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string
  ) {
    super(message)
  }
}

/** Typed IPC call. Throws ApiError with a user-readable message on failure. */
export async function call<C extends Channel>(channel: C, ...payload: undefined extends ChannelInput<C> ? [ChannelInput<C>?] : [ChannelInput<C>]): Promise<ChannelOutput[C]> {
  const res = (await window.focusflow.invoke(channel, payload[0])) as IpcResult<ChannelOutput[C]>
  if (!res.ok) throw new ApiError(res.error, res.code)
  return res.data
}

export function subscribe<E extends EventName>(event: E, cb: (payload: EventPayloads[E]) => void): () => void {
  return window.focusflow.on(event, (p) => cb(p as EventPayloads[E]))
}
