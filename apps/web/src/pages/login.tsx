import { useSearch } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { apiOrigin } from '@/lib/api-base'
import { authClient } from '@/lib/auth'

// Replays the exact query string better-auth's mcp plugin sent this page
// (client_id, response_type, scope, code_challenge, ...) back onto
// /api/auth/mcp/authorize — see routes.tsx's loginRoute comment and
// docs/MCP.md > OAuth flow. window.location.search, not a reconstructed
// URLSearchParams, so nothing gets dropped or reordered.
function mcpAuthorizeUrl(): string {
  return `${apiOrigin}/api/auth/mcp/authorize${window.location.search}`
}

export function LoginPage() {
  const { redirect: redirectTo, client_id: clientId } = useSearch({ from: '/login' })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // While an OAuth continuation is in flight, don't flash the sign-in form
  // for a user who turns out to already have a session.
  const [checkingSession, setCheckingSession] = useState(!!clientId)

  useEffect(() => {
    if (!clientId) return
    authClient.getSession().then(({ data }) => {
      if (data) {
        window.location.href = mcpAuthorizeUrl()
        return
      }
      setCheckingSession(false)
    })
  }, [clientId])

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    const { error } = await authClient.signIn.email({ email, password })
    setSubmitting(false)
    if (error) {
      toast.error(error.message ?? 'Sign in failed')
      return
    }
    toast.success('Signed in')
    // Full-page navigation avoids a race where the app layout's beforeLoad
    // fires before the session cookie is visible to a same-turn getSession().
    window.location.href = clientId ? mcpAuthorizeUrl() : (redirectTo ?? '/app/finance/dashboard')
  }

  if (checkingSession) return null

  return (
    <div className="grid min-h-screen place-items-center bg-gray-50 p-4">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="font-display text-xl italic text-ink">Sign in</h1>
        <p className="mt-1 text-sm text-gray-500">
          {clientId
            ? 'Sign in to connect an application to your account.'
            : 'Use your account credentials.'}
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-1"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-1"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </div>
    </div>
  )
}
