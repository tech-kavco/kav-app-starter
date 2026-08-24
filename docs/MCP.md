# MCP server

The app exposes a [Model Context Protocol](https://modelcontextprotocol.io)
server at `POST /mcp`, so an MCP client (Claude Code, a claude.ai custom
connector) can drive it conversationally.

This is reference documentation for the parts that stay whatever you build:
the transport, the two authentication paths, and the tool registry. The
`task_*`/`project_*` tools are the worked example — see
[`docs/plans/task-module.md`](plans/task-module.md) for their design, and
[`docs/Capabilities.md`](Capabilities.md) for the current tool list.

Code comments cite the headings below by name. Rename a heading and the
citations pointing at it go stale, so prefer adding a heading to renaming one.

## Transport, not a layer

An MCP tool is a third way into the same service layer, alongside the HTTP
routes:

```
routes.ts  (HTTP/Hono)  ─┐
mcp.ts     (MCP tools)  ─┼→ service.ts → repo.ts
                         │   authz + audit + invariants
```

Tool definitions live beside the routes they mirror, following the module
pattern in `AGENTS.md`: `<module>.mcp.ts` registers that module's tools,
delegates to `service`, and never touches `repo` or `db` directly. That last
part is machine-checked by `.semgrep.yml`'s `no-db-access-in-mcp-tools`.

The layout:

```
apps/api/src/modules/<module>/<module>.mcp.ts   per-module tools
apps/api/src/mcp/server.ts                      session map + auth/audit bridge
apps/api/src/mcp/tool-registry.ts               tools/list + tools/call registry
apps/api/src/mcp/tool-result.ts                 uniform result envelope
apps/api/src/mcp/auth.ts                        bearer/OAuth token resolution
apps/api/src/mcp/resolve.ts                     name -> id fallback (example-coupled)
```

Because every tool goes through `service`, an MCP write lands on the same
authorization matrix and emits the same audit events as the equivalent REST
call. There is nothing MCP-specific to re-implement per module.

## Endpoint placement

`/mcp` is mounted on the root `app` as a **sibling of `/api`**, not under it —
the same reasoning `app.ts` gives for `/metrics`. The `/api` middleware chain
assumes a browser caller: `attachSession` resolves a cookie, so a
bearer-authenticated MCP request would resolve a null actor and attribute its
audit events to nobody. `/mcp` gets its own chain instead:

```
tracingMiddleware() → requestId() → httpLogger() → metricsCollector()
  → mcpAuth()             resolve bearer/OAuth token → { userId }
  → runWithAuditContext({ actorUserId, clientIp, clientUserAgent, requestId })
  → StreamableHTTPTransport
```

The SPA fallback in `app.ts` must exclude `/mcp` explicitly, or `serveStatic`
swallows it before the route matches.

## Sessions are stateful

The transport runs in stateful mode (`sessionIdGenerator: () => randomUUID()`)
with an in-memory `Map<sessionId, { transport, userId }>` in `mcp/server.ts`.

This is not an optimization — a stateless transport per request does not work.
The SDK's `StreamableHTTPServerTransport` rejects any non-`initialize` JSON-RPC
message with `400 Server not initialized` unless that *same transport instance*
has already handled an `initialize`. `_initialized` is per-instance state. A
real client sends `initialize` once and then many `tools/call` requests, so a
fresh transport per request 400s on everything after the first.

A request with no `Mcp-Session-Id` builds a new `McpServer` + transport pair
(tools registered once, closing over the resolved `actor.id`) and stores it
under the id the transport mints on `initialize`. A request carrying a known
session id reuses that instance. `onsessionclosed` (fired on an explicit
`DELETE`) evicts the entry.

A session a client never closes leaks one small map entry until the process
restarts. Acceptable at a handful of clients; add a TTL sweep before that
assumption stops holding.

`runWithAuditContext()` wraps each individual HTTP request, not the session, so
per-call audit attribution (`clientIp`, `clientUserAgent`, `requestId`) stays
correct however sessions are reused.

## Authentication — two paths

`mcpAuth()` resolves a request to `{ userId }` or throws
`ApiErrors.unauthorized()`. Two credentials reach it, and everything
downstream — authz, the tool registry, audit — is identical either way.

**Scripted: a long-lived bearer token.** For CI or anywhere an interactive
browser consent isn't possible.

```
bun run mcp:create-token -- <email> "<token name>"
```

`db/schema/mcp_token.ts` stores `userId` + `tokenHash` (sha256; the raw token
is printed once and never stored) + `revokedAt`. The token inherits whatever
role the underlying user account holds — it is a credential, not a separate
identity — so authorization still runs through the same matrix.

Note there is no API-key concept elsewhere in this app, and better-auth's
`bearer` plugin is not a substitute: it only re-presents an existing
short-lived *session* token via a header (8h expiry — see `lib/auth.ts`), and
never mints a long-lived credential. A static header in an MCP client config
needs one that doesn't expire in hours, hence the purpose-built table.

**Interactive: OAuth 2.1.** See [OAuth flow](#oauth-flow) below.

`mcpAuth()` checks the `mcp_token` table first, then falls back to
`auth.api.getMcpSession({ headers })`. Both set `mcpUserId` the same way.

## Tool registry

`apps/api/src/mcp/tool-registry.ts` drives the MCP `Server`'s low-level
`tools/list` / `tools/call` request handlers directly rather than calling
`McpServer.registerTool()`. This is a workaround, not a preference.

`registerTool()`'s generic inference over a Zod input
(`ZodRawShapeCompat`/`ShapeOutput`, the SDK's zod3/zod4 compat layer) crashes
TypeScript 6.0.3 with a native SIGABRT — or, just under the threshold that
aborts outright, `TS2589: Type instantiation is excessively deep`. Confirmed
down to a single `{ foo: z.string().optional() }` field, so it is not a
complexity threshold in this repo's schemas. Unaffected by `as any` at the
call site, by an intermediate generic wrapper, or by raising the process stack
size (tried to 64 MB; the crash depth never moved, which is the signature of an
internal recursion-depth guard, not real stack exhaustion).

The registry sidesteps it entirely: each tool's schema is a plain
`z.object(...)`, `zod-to-json-schema` converts it for `tools/list`, and
`schema.parse()` validates each `tools/call`. Only ordinary `z.infer<Schema>`
is ever computed, so the SDK's compat types are never instantiated against one
of our schemas. `McpServer` is still used for `connect()`/capability/transport
plumbing — `registerTool()` is simply never called.

Retry `registerTool()` when the SDK or TypeScript moves; if it typechecks, the
registry can go.

## Tool results

Every tool returns pretty-printed JSON as its text content (`tool-result.ts`) —
simple, greppable in a transcript, parseable if a client wants it. No
`outputSchema` on any tool: the description documents the shape in prose
instead, which is what models actually read.

## Keeping the tool count down

Selection accuracy degrades as the tool list grows, so treat the count as a
budget. A cross-module *reference* tool that returns ids and vocabulary in one
call, plus a `groupBy`-style parameter, beats exposing one tool per lookup or
per filter combination. The example surface instructs the model to call
`task_reference` first, then pass ids to everything else.

## Name resolution

Reference tools make ids cheap, but models still pass names, and failing hard
on that wastes a turn. So an id field accepts a name/key as a fallback,
resolved server-side (`mcp/resolve.ts`) with three outcomes:

1. **Unambiguous case-insensitive match** → resolve, and echo the resolved
   entity back in the result so a wrong guess is visible.
2. **Ambiguous** → `ApiErrors.badRequest` listing the candidate ids and names.
   The model self-corrects in one turn instead of guessing.
3. **No match** → error listing the nearest few.

Never auto-create on a miss — a typo must not silently grow the taxonomy.

## Write safety

- **`dryRun`** on create tools returns the fully resolved input without
  committing, making a mis-resolution visible before it's saved. Optional,
  defaults to `false`.
- **No idempotency key** on the example surface: a duplicate task or project is
  low-stakes and easy to spot and delete. Add one when a module's writes are
  expensive to undo (money moved, an email sent).
- **Dates** are ISO `YYYY-MM-DD` or a full timestamp, normalized by
  `mcp/date.ts` — a model reasoning about "next Friday" lands on a bare date.

## Audit and PII

**No MCP-specific action codes.** An MCP write emits the same
`task.create`/`task.update` the REST route does, because it calls the same
service function. Adding `mcp.task.create` would fork the taxonomy over a
transport detail, and threading a "channel" argument through `createTask()`
would leak an MCP concern into a function the REST route also calls. If "was
this entered via MCP" ever needs to be queryable, `clientUserAgent` is already
captured per request into `audit_event` and reads distinctly from a browser's.

**Events are attributed to the real user.** `runWithAuditContext()` supplies
`actorUserId` from the resolved token, not `actorType: 'system'` — the token
belongs to a person, and the trail should say so.

**PII exposure is a per-tool decision, recorded in `docs/Domain.md`.** A
reference tool called on every turn is the wrong place for Tier A fields; a
`*_get` tool returning one entity's own detail is a reasonable place, since
that is what "get this" means and the REST route already returns it. Record
whichever tradeoff you take under `docs/Domain.md` > PII classification rather
than leaving it implicit.

**Blast radius.** A token reaches everything its user's role reaches. In the
example modules that is broad: no per-user scoping exists, matrix rows are
`role_only`/`owner_own`, and `ownerId`/`createdBy` are provenance only. No
amount of tool design narrows that without adding scoping the app doesn't have.
Two cheap mitigations: issue read-only tokens against a `viewer`-role account
(the matrix already restricts those to reads — no new code), and `dryRun`.

## OAuth flow

better-auth's `mcp` plugin, wired in `lib/auth.ts`:

```ts
plugins: [
  mcp({
    loginPage: `${webOrigin}/login`,
    oidcConfig: {
      loginPage: `${webOrigin}/login`, // yes, both — MCPOptions and OIDCOptions each require their own
      consentPage: `${webOrigin}/oauth/consent`,
      allowDynamicClientRegistration: true, // required — clients self-register, no pre-provisioned client_id
      requirePKCE: true,
    },
  }),
],
```

No `jwt` plugin: without `useJWTPlugin`, `id_token` is HS256-signed with the
client's own secret rather than a shared JWKS keypair. Fine here, since MCP auth
only cares about the opaque `access_token` as a bearer credential.

The plugin wraps better-auth's `oidc-provider` plugin, deprecated upstream in
favor of a future `@better-auth/oauth-provider` — a known migration item.

**Schema.** Three plugin-owned tables (`oauth_applications`,
`oauth_access_tokens`, `oauth_consents`) live in `db/schema/auth.ts` alongside
the other better-auth tables. Their names and FK targets were taken from
`bunx @better-auth/cli generate` run against the real plugin config rather than
guessed from the types, then adapted to this repo's
`uuid().primaryKey().$defaultFn(newUuid)` convention. Note the `clientId`
columns reference `oauthApplications.clientId`, not `.id` — that's the field
clients are actually looked up by. `clientId`/`clientSecret`/`accessToken`/
`refreshToken` stay `text`: the plugin generates those itself as random strings.

**Discovery.** `GET /.well-known/oauth-authorization-server` and
`GET /.well-known/oauth-protected-resource` are mounted on the root `app`.
RFC 8414 / RFC 9728 require them at a fixed root path, not under `/api/auth`,
so a client can find them starting from just the `/mcp` resource URL.

**The flow, end to end:**

1. Dynamic client registration: `POST /api/auth/mcp/register` with
   `redirect_uris` (+ `token_endpoint_auth_method: 'none'` for a public PKCE
   client) → `client_id`.
2. Client opens `GET /api/auth/mcp/authorize?client_id=…&code_challenge=…`. No
   session → redirect to `${webOrigin}/login?<same query string>`, plus a
   signed `oidc_login_prompt` cookie carrying those params.
3. The web `/login` route detects `client_id` in the search params and
   **skips** its normal "already signed in → bounce to `/app`" guard. An
   authenticated user still needs to continue on to `/mcp/authorize`; that
   redirect would strand them. `LoginPage` handles both cases itself.
4. After sign-in (or immediately, if already signed in), `login.tsx` navigates —
   a real `window.location.href`, not a fetch — to
   `${apiOrigin}/api/auth/mcp/authorize${window.location.search}`, replaying the
   exact query string it received. (better-auth also runs an "after" hook that
   re-invokes the authorize logic when it sees a fresh session cookie plus a
   pending `oidc_login_prompt`. That does fire, but the explicit re-navigation
   doesn't depend on it.)
5. If the client requested `prompt=consent`, this second `/mcp/authorize`
   redirects to `${webOrigin}/oauth/consent?consent_code=…`. Allow and Deny both
   `POST /api/auth/oauth2/consent {accept, consent_code}`, which returns
   `{redirectURI}` uniformly — an authorization code on accept,
   `error=access_denied` on deny — and the page navigates there. Without
   `prompt=consent` this step is skipped: consent is opt-in per request by the
   *client*, not forced by `consentPage` being configured.
6. Client exchanges the code at `POST /api/auth/mcp/token`
   (`grant_type=authorization_code` + `code_verifier`, standard PKCE).
7. `mcpAuth()` resolves the resulting access token via
   `auth.api.getMcpSession({ headers })`.

Both paths coexist deliberately: the scripted token for headless use, OAuth for
the "connect" experience that makes claude.ai and mobile access viable.

## Testing

`apps/api/test/integration/mcp.int.test.ts` drives the real JSON-RPC-over-HTTP
wire protocol through `app.request()` — not the service functions directly — so
a real client's exact request/response shape is what's under test. Transport
and auth behavior that applies regardless of tool lives there; per-tool
coverage lives beside the module (`task-mcp.int.test.ts`).
