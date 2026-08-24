import { Link, Outlet } from '@tanstack/react-router'
import {
  Building2,
  KeyRound,
  Landmark,
  type LucideIcon,
  PiggyBank,
  Shapes,
  Tag,
  TrendingUp,
  Users,
} from 'lucide-react'

type SettingsLink = { to: string; label: string; icon: LucideIcon }
type SettingsGroup = { label: string; items: SettingsLink[] }
type SettingsEntry = SettingsLink | SettingsGroup

function isSettingsGroup(entry: SettingsEntry): entry is SettingsGroup {
  return 'items' in entry
}

// Everything here is config you set up once and rarely touch again — kept
// out of the main app sidebar (Dashboard/Transactions/Tasks/Projects) so
// that one stays short, and grouped under Settings instead since that's
// what it is.
const SETTINGS_NAV: SettingsEntry[] = [
  { to: '/app/settings/account', label: 'Account', icon: KeyRound },
  {
    label: 'Finance',
    items: [
      { to: '/app/settings/budgets', label: 'Budgets', icon: PiggyBank },
      { to: '/app/settings/categories', label: 'Categories', icon: Shapes },
      { to: '/app/settings/accounts', label: 'Accounts', icon: Landmark },
      { to: '/app/settings/net-worth', label: 'Net worth', icon: TrendingUp },
      { to: '/app/settings/people', label: 'People', icon: Users },
    ],
  },
  {
    label: 'Work',
    items: [
      { to: '/app/settings/clients', label: 'Clients', icon: Building2 },
      { to: '/app/settings/labels', label: 'Labels', icon: Tag },
    ],
  },
]

const LINK_CLASS =
  'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-ink-soft hover:bg-surface-2 hover:text-ink [&.active]:bg-moss-soft [&.active]:text-moss-ink'

function SettingsNavEntry({ entry }: { entry: SettingsEntry }) {
  if (!isSettingsGroup(entry)) {
    const Icon = entry.icon
    return (
      <Link to={entry.to} className={LINK_CLASS} activeProps={{ className: 'active' }}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {entry.label}
      </Link>
    )
  }

  return (
    <div>
      <div className="px-2.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">
        {entry.label}
      </div>
      <div className="mt-1 flex flex-col gap-0.5">
        {entry.items.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className={LINK_CLASS}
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

export function SettingsLayout() {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Settings</div>
      <div className="mt-3 grid grid-cols-1 gap-8 md:grid-cols-[180px_minmax(0,1fr)]">
        <nav className="flex flex-col gap-5">
          {SETTINGS_NAV.map((entry) => (
            <SettingsNavEntry key={isSettingsGroup(entry) ? entry.label : entry.to} entry={entry} />
          ))}
        </nav>
        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
