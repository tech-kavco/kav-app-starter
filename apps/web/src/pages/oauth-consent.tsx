import { useSearch } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { apiOrigin } from '@/lib/api-base'

// Landed on by better-auth's mcp plugin (oidcConfig.consentPage) after
// /api/auth/mcp/authorize, when the client requested `prompt=consent` —
// see docs/MCP.md > OAuth flow. Posts the user's decision to
// /oauth2/consent and follows the redirectURI it returns (an authorization
// code on accept, `error=access_denied` on deny) back to the client.
export function OAuthConsentPage() {
  const {
    consent_code: consentCode,
    client_id: clientId,
    scope,
  } = useSearch({
    from: '/oauth/consent',
  })
  const [submitting, setSubmitting] = useState<'accept' | 'deny' | null>(null)
  const scopes = scope?.split(' ').filter(Boolean) ?? []

  const respond = async (accept: boolean) => {
    setSubmitting(accept ? 'accept' : 'deny')
    try {
      const res = await fetch(`${apiOrigin}/api/auth/oauth2/consent`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accept, consent_code: consentCode }),
      })
      const body = (await res.json()) as { redirectURI?: string; message?: string }
      if (!res.ok || !body.redirectURI) {
        toast.error(body.message ?? 'Could not process consent')
        setSubmitting(null)
        return
      }
      window.location.href = body.redirectURI
    } catch {
      toast.error('Could not process consent')
      setSubmitting(null)
    }
  }

  if (!consentCode) {
    return (
      <div className="grid min-h-screen place-items-center bg-gray-50 p-4">
        <p className="text-sm text-gray-500">Missing or expired consent request.</p>
      </div>
    )
  }

  return (
    <div className="grid min-h-screen place-items-center bg-gray-50 p-4">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="font-display text-xl italic text-ink">Connect an application</h1>
        <p className="mt-1 text-sm text-gray-500">
          An application is requesting access to your account's data.
        </p>
        {clientId && (
          <p className="mt-3 break-all rounded-md bg-gray-50 px-2 py-1 font-mono text-xs text-gray-500">
            {clientId}
          </p>
        )}
        {scopes.length > 0 && (
          <ul className="mt-4 space-y-1 text-sm text-gray-700">
            {scopes.map((s) => (
              <li key={s} className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />
                {s}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-6 flex gap-3">
          <Button
            variant="secondary"
            onClick={() => respond(false)}
            disabled={submitting !== null}
            className="flex-1"
          >
            {submitting === 'deny' ? 'Denying…' : 'Deny'}
          </Button>
          <Button
            variant="primary"
            onClick={() => respond(true)}
            disabled={submitting !== null}
            className="flex-1"
          >
            {submitting === 'accept' ? 'Allowing…' : 'Allow'}
          </Button>
        </div>
      </div>
    </div>
  )
}
