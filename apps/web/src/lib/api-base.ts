/**
 * Origin prefix for all API calls (auth + REST).
 *
 * Dev → empty string, so requests are same-origin (`/api/...`) and hit the
 * Vite dev server, which proxies them to the API (see `server.proxy` in
 * vite.config.ts). Keeping requests same-origin makes the session cookie
 * first-party — a cross-origin cookie is silently dropped by several
 * browsers' third-party cookie restrictions, which would make getSession()
 * always return null and login loop back to the sign-in page.
 *
 * Prod → the SPA and API are typically served from different origins, so the
 * absolute `VITE_API_URL` is required.
 */
export const apiOrigin = import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL ?? '')
