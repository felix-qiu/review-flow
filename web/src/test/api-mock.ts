import { vi } from 'vitest'

const jsonRes = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })

/**
 * 在 fetch 层 mock 后端 API（覆盖 lib/api.ts 的会话与 401 逻辑）。
 * handler 收到 `/api/` 之后的路径与 RequestInit，返回值会以 JSON 200 响应；
 * 抛出的 Error.message 会以 { error } 500 响应，与真实后端行为一致。
 */
export function installFetchMock(
  handler: (path: string, init?: RequestInit) => unknown | Promise<unknown>,
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^.*\/api\//, '').replace(/\?.*$/, '')
    if (path === 'session') return jsonRes({ token: 'test-token' })
    try {
      return jsonRes((await handler(path, init)) ?? {})
    } catch (error) {
      return jsonRes({ error: error instanceof Error ? error.message : String(error) }, 500)
    }
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

export const bodyOf = (init?: RequestInit) =>
  init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}

export const flush = () => new Promise<void>((r) => setTimeout(r, 0))
export const flushAll = async () => {
  for (let i = 0; i < 10; i++) await flush()
}

export const deferred = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}
