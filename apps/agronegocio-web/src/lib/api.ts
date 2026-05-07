import { useAuthStore } from '../stores/auth'

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3003/api'

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

let refreshPromise: Promise<void> | null = null

export function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const auth = useAuthStore()

  const doFetch = (token: string | null) =>
    fetch(`${API_BASE}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string>),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })

  return doFetch(auth.accessToken).then(async res => {
    if (res.status === 401) {
      try {
        if (!refreshPromise) refreshPromise = auth.refresh().finally(() => { refreshPromise = null })
        await refreshPromise
        res = await doFetch(auth.accessToken)
      } catch {
        await auth.logout()
        throw new ApiError(401, 'UNAUTHORIZED', 'Sessão expirada')
      }
      if (res.status === 401) {
        await auth.logout()
        throw new ApiError(401, 'UNAUTHORIZED', 'Sessão expirada')
      }
    }
    if (!res.ok) {
      const b = await res.json().catch(() => ({}))
      throw new ApiError(res.status, b.code ?? 'API_ERROR', b.error ?? 'Erro')
    }
    if (res.status === 204) return undefined as T
    return res.json()
  })
}

export { API_BASE }
