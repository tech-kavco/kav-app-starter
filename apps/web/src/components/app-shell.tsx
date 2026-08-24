import { Link, Outlet } from '@tanstack/react-router'
import { FolderKanban, ListChecks, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { APP_NAME } from '@/lib/app-config'
import { invalidateSessionCache, signOut, useSession } from '@/lib/auth'

type NavLink = { to: string; label: string; icon: LucideIcon }
type NavGroup = { label: string; items: NavLink[] }
type NavEntry = NavLink | NavGroup

function isNavGroup(entry: NavEntry): entry is NavGroup {
  return 'items' in entry
}

// Placeholder mark — inline so the starter has no binary logo asset to
// carry around. Replace with your own <img src="/your-logo.svg" /> (drop the
// file in apps/web/public/) when you rebrand; keep the h-6 w-6 box so the
// header layout doesn't shift.
function Logo() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
      <rect width="24" height="24" rx="6" className="fill-current opacity-20" />
      <path d="M7 16.5 12 7l5 9.5z" className="fill-current" />
    </svg>
  )
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
    >
      {open ? (
        <>
          <path d="M6 6l12 12" />
          <path d="M18 6 6 18" />
        </>
      ) : (
        <>
          <path d="M4 7h16" />
          <path d="M4 12h16" />
          <path d="M4 17h16" />
        </>
      )}
    </svg>
  )
}

// The app's primary navigation. An entry is either a single link or a
// labelled group of links; add your module's pages here. Config-flavored
// pages (just Account for now) live under Settings instead — see
// SettingsLayout.
//
// Nav is not an authorization boundary: showing a link the current user
// can't use is fine — the API's matrix (apps/api/src/authz/matrix.ts) is
// what enforces access, and the page renders the resulting 403.
const NAV_ENTRIES: NavEntry[] = [
  {
    label: 'Work',
    items: [
      { to: '/app/work/tasks', label: 'Tasks', icon: ListChecks },
      { to: '/app/work/projects', label: 'Projects', icon: FolderKanban },
    ],
  },
]

const LIGHT_LINK_CLASS =
  'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-ink-soft hover:bg-surface-2 hover:text-ink [&.active]:bg-moss-soft [&.active]:text-moss-ink'

// The desktop rail sits on a dark moss-ink ground (see the UI/UX assessment
// artifact's mockup) — links need a light-on-dark treatment instead.
const DARK_LINK_CLASS =
  'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white [&.active]:bg-white/15 [&.active]:text-white'

function NavSection({
  entry,
  onNavigate,
  dark = false,
}: {
  entry: NavEntry
  onNavigate?: () => void
  dark?: boolean
}) {
  const linkClass = dark ? DARK_LINK_CLASS : LIGHT_LINK_CLASS

  if (!isNavGroup(entry)) {
    const Icon = entry.icon
    return (
      <Link
        to={entry.to}
        onClick={onNavigate}
        className={linkClass}
        activeProps={{ className: 'active' }}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {entry.label}
      </Link>
    )
  }

  return (
    <div>
      <div
        className={`px-2.5 text-xs font-semibold uppercase tracking-wide ${dark ? 'text-white/35' : 'text-ink-faint'}`}
      >
        {entry.label}
      </div>
      <div className="mt-1 flex flex-col gap-0.5">
        {entry.items.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={linkClass}
            activeProps={{ className: 'active' }}
          >
            <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  )
}

export function AppShell() {
  const { data } = useSession()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const onLogout = async () => {
    await signOut()
    invalidateSessionCache()
    toast.success('Signed out')
    window.location.href = '/login'
  }

  return (
    <div className="min-h-screen bg-paper md:flex">
      {/* Mobile top bar — the sidebar below becomes a slide-down panel under md */}
      <header className="flex items-center justify-between border-b border-sand bg-surface px-4 py-3 md:hidden">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span className="text-moss-ink">
            <Logo />
          </span>
          {APP_NAME}
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((value) => !value)}
          aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileMenuOpen}
          className="rounded-md p-2 text-ink-soft hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1"
        >
          <MenuIcon open={mobileMenuOpen} />
        </button>
      </header>

      {mobileMenuOpen && (
        <nav className="flex flex-col gap-4 border-b border-sand bg-surface px-4 py-4 md:hidden">
          {NAV_ENTRIES.map((entry) => (
            <NavSection
              key={isNavGroup(entry) ? entry.label : entry.to}
              entry={entry}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          ))}
          <div className="flex flex-col gap-1 border-t border-sand pt-3">
            {data?.user?.email && (
              <span className="px-2.5 text-xs text-ink-faint">{data.user.email}</span>
            )}
            <Link
              to="/app/settings"
              onClick={() => setMobileMenuOpen(false)}
              className={LIGHT_LINK_CLASS}
              activeProps={{ className: 'active' }}
            >
              Settings
            </Link>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-md px-2.5 py-1.5 text-left text-sm font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              Sign out
            </button>
          </div>
        </nav>
      )}

      {/* Desktop sidebar rail */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-56 md:shrink-0 md:flex-col md:gap-6 md:overflow-y-auto md:bg-moss-ink md:px-4 md:py-5">
        <span className="flex items-center gap-2 px-1 text-sm font-semibold text-white">
          <span className="text-white">
            <Logo />
          </span>
          {APP_NAME}
        </span>
        <nav className="flex flex-1 flex-col gap-5">
          {NAV_ENTRIES.map((entry) => (
            <NavSection key={isNavGroup(entry) ? entry.label : entry.to} entry={entry} dark />
          ))}
        </nav>
        <div className="flex flex-col gap-1 border-t border-white/10 pt-3">
          {data?.user?.email && (
            <span className="truncate px-2.5 text-xs text-white/45">{data.user.email}</span>
          )}
          <Link
            to="/app/settings"
            className={DARK_LINK_CLASS}
            activeProps={{ className: 'active' }}
          >
            Settings
          </Link>
          <button
            type="button"
            onClick={onLogout}
            className="rounded-md px-2.5 py-1.5 text-left text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white"
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-6">
        <Outlet />
      </main>
    </div>
  )
}
