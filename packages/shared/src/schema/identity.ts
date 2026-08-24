import { z } from 'zod'

// Role taxonomy for the example task/label module — see AGENTS.md >
// Authorization. A string column (not native ENUM), validated app-side, so
// adding a role never needs a migration.
export const roleCode = z.enum(['admin', 'member', 'viewer'])
export type RoleCode = z.infer<typeof roleCode>
