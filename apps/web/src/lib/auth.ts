import { createAuthClient } from 'better-auth/react'
import { apiOrigin } from './api-base'

export const authClient = createAuthClient({
  baseURL: apiOrigin,
  basePath: '/api/auth',
  fetchOptions: {
    credentials: 'include',
  },
})

export const { useSession, signIn, signOut, getSession } = authClient

// --- Session cache for route guards ---
// beforeLoad fires on every navigation. Caching avoids a round-trip to
// /api/auth/get-session on each page change; 30s is safe because the session
// cookie is the authoritative source — the server rejects an expired session
// regardless of what this cache holds.
const SESSION_TTL = 30_000

let _cachedSession: {
  data: Awaited<ReturnType<typeof authClient.getSession>>['data']
  at: number
} | null = null

export async function loadSession() {
  if (_cachedSession && Date.now() - _cachedSession.at < SESSION_TTL) {
    return _cachedSession.data
  }
  const { data } = await authClient.getSession()
  _cachedSession = { data, at: Date.now() }
  return data
}

export function invalidateSessionCache() {
  _cachedSession = null
}

export type Session = typeof authClient.$Infer.Session
