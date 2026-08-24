// Bootstrap script — creates a login-able account via better-auth's sign-up
// endpoint and optionally grants it a role. Run via:
//   bun run dev:create-user -- <email> <password> "<name>" [role]
//
// role must be one of the roleCode values in packages/shared/src/schema/identity.ts
// (admin | member | viewer). Omit it to create a plain account with no role
// (task.create/read/etc. all 403 until a role is granted).
import { roleCode } from '@app/shared'
import { userRole } from '../db/schema'
import { auth } from '../lib/auth'
import { db } from '../lib/db'

const [email, password, name, role] = process.argv.slice(2)

if (!email || !password || !name) {
  console.error('Usage: bun run dev:create-user -- <email> <password> "<name>" [role]')
  process.exit(1)
}

if (role && !roleCode.safeParse(role).success) {
  console.error(`Invalid role "${role}". Must be one of: ${roleCode.options.join(', ')}`)
  process.exit(1)
}

const result = await auth.api.signUpEmail({ body: { email, password, name } })

if (!result?.user) {
  console.error('[create-user] sign-up failed')
  process.exit(1)
}

if (role) {
  await db.insert(userRole).values({ userId: result.user.id, roleCode: role })
  console.log(`[create-user] OK: ${email} created and granted "${role}" (id=${result.user.id})`)
} else {
  console.log(`[create-user] OK: ${email} created with no role (id=${result.user.id})`)
}
process.exit(0)
