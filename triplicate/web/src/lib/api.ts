export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code: string, readonly fields: Record<string, string> = {}) {
    super(message)
  }
}

export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'You seem to be offline. Check your connection and try again.', 'offline')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? 'The server didn’t answer properly. Try again in a moment.', data?.error?.code ?? 'error', data?.error?.fields)
  return data as T
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.')
