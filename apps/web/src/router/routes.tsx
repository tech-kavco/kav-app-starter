import type { TaskPriority, TaskSize, TaskStatus } from '@app/shared'
import { taskPriority, taskSize, taskStatus } from '@app/shared'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router'

import { AppShell } from '@/components/app-shell'
import { loadSession } from '@/lib/auth'
import { ProjectDetailPage } from '@/modules/project/pages/project-detail-page'
import { ProjectsPage } from '@/modules/project/pages/projects-page'
import { ChangePasswordPage } from '@/modules/settings/pages/change-password-page'
import { SettingsLayout } from '@/modules/settings/settings-layout'
import { TaskDetailPage } from '@/modules/task/pages/task-detail-page'
import { TasksPage } from '@/modules/task/pages/tasks-page'
import { LoginPage } from '@/pages/login'
import { OAuthConsentPage } from '@/pages/oauth-consent'

const rootRoute = createRootRoute({
  component: () => <Outlet />,
})

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  // client_id present means better-auth's MCP OAuth flow (docs/MCP.md >
  // OAuth flow) sent the user here mid-authorize — see its `loginPage`
  // config. That is NOT a normal "already signed in, bounce to /app" — an
  // already-authenticated user still needs to continue on to
  // /api/auth/mcp/authorize, which LoginPage handles itself, so beforeLoad
  // must not redirect out from under it.
  validateSearch: (s: Record<string, unknown>): { redirect?: string; client_id?: string } => ({
    redirect: typeof s.redirect === 'string' ? s.redirect : undefined,
    client_id: typeof s.client_id === 'string' ? s.client_id : undefined,
  }),
  beforeLoad: async ({ search }) => {
    if (search.client_id) return
    const session = await loadSession()
    if (session) {
      throw redirect({ href: search.redirect ?? '/app/work/tasks' })
    }
  },
  component: LoginPage,
})

const oauthConsentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/oauth/consent',
  validateSearch: (
    s: Record<string, unknown>,
  ): { consent_code?: string; client_id?: string; scope?: string } => ({
    consent_code: typeof s.consent_code === 'string' ? s.consent_code : undefined,
    client_id: typeof s.client_id === 'string' ? s.client_id : undefined,
    scope: typeof s.scope === 'string' ? s.scope : undefined,
  }),
  component: OAuthConsentPage,
})

const appLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app-layout',
  beforeLoad: async ({ location }) => {
    const session = await loadSession()
    if (!session) {
      throw redirect({ to: '/login', search: { redirect: location.href } })
    }
  },
  component: AppShell,
})

// Routes with validateSearch below are exported (not just used in routeTree)
// so their page component can call `<route>.useSearch()`/`.useNavigate()`
// directly — same reason as taskDetailRoute above: appLayoutRoute is a
// pathless layout route (`id`, not `path`), so its children's resolved
// route id doesn't match their URL path 1:1, and `useSearch({ from:
// '/app/...' })` fails to type-check against that literal path. Binding to
// the route object sidesteps the mismatch entirely.
type TasksSearch = {
  status?: TaskStatus
  // Projects toggled OFF in the filter bar — absent/empty means every
  // project (and the "no project" bucket) is shown, so the common case
  // costs nothing in the URL. See tasks-page.tsx's NO_PROJECT_KEY.
  hiddenProjectIds?: string[]
  priority?: TaskPriority
  size?: TaskSize
  view?: 'list' | 'board'
  q?: string
}

export const tasksRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/app/work/tasks',
  validateSearch: (s: Record<string, unknown>): TasksSearch => ({
    status: taskStatus.options.includes(s.status as TaskStatus)
      ? (s.status as TaskStatus)
      : undefined,
    hiddenProjectIds: Array.isArray(s.hiddenProjectIds)
      ? s.hiddenProjectIds.filter((v): v is string => typeof v === 'string')
      : undefined,
    priority: taskPriority.options.includes(s.priority as TaskPriority)
      ? (s.priority as TaskPriority)
      : undefined,
    size: taskSize.options.includes(s.size as TaskSize) ? (s.size as TaskSize) : undefined,
    view: s.view === 'board' ? 'board' : undefined,
    q: typeof s.q === 'string' && s.q.length > 0 ? s.q : undefined,
  }),
  component: TasksPage,
})

export const taskDetailRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/app/work/tasks/$id',
  component: TaskDetailPage,
})

const projectsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/app/work/projects',
  component: ProjectsPage,
})

// Exported (not just used in routeTree) so ProjectDetailPage can call
// `.useParams()` directly — same reason as taskDetailRoute above:
// appLayoutRoute is a pathless layout route (`id`, not `path`), so the
// generic `useParams({ from: '/app/work/projects/$id' })` fails to type-check
// against that literal path. Binding to the route object sidesteps it.
export const projectDetailRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/app/work/projects/$id',
  component: ProjectDetailPage,
})

// Pathless — hosts the settings sub-nav (see SettingsLayout) around the
// account page below, so it reads as one "Settings" area instead of
// cluttering the main app sidebar.
const settingsLayoutRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  id: 'settings-layout',
  component: SettingsLayout,
})

// Bare /app/settings has nothing of its own to show — bounce to Account.
const settingsIndexRoute = createRoute({
  getParentRoute: () => settingsLayoutRoute,
  path: '/app/settings',
  beforeLoad: () => {
    throw redirect({ to: '/app/settings/account' })
  },
})

const settingsAccountRoute = createRoute({
  getParentRoute: () => settingsLayoutRoute,
  path: '/app/settings/account',
  component: ChangePasswordPage,
})

// Base URL (`/`) redirects to the app; the layout route's own guard then
// bounces to /login if there's no session.
const homeRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/app/work/tasks' })
  },
})

const routeTree = rootRoute.addChildren([
  loginRoute,
  oauthConsentRoute,
  homeRedirectRoute,
  appLayoutRoute.addChildren([
    tasksRoute,
    taskDetailRoute,
    projectsRoute,
    projectDetailRoute,
    settingsLayoutRoute.addChildren([settingsIndexRoute, settingsAccountRoute]),
  ]),
])

export const router = createRouter({ routeTree })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
