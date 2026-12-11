import type { Role } from '../src/auth/roles'
import {
  initFirebaseAdmin,
  provisionUser,
  readArg,
  resolveProjectId,
} from './provision-lib'

interface RoleAccountSpec {
  role: Role
  email: string
  name: string
}

function parseArgs(argv: string[]) {
  const password = readArg(argv, '--password') || process.env.MIZAN_USER_PASSWORD
  const entity = readArg(argv, '--entity')?.trim() || 'Mizan'
  const domain = readArg(argv, '--domain')?.trim() || 'mizan.eg'
  const adminEmail = readArg(argv, '--admin-email')?.trim()
  const officerEmail = readArg(argv, '--officer-email')?.trim()
  const expertEmail = readArg(argv, '--expert-email')?.trim()
  const serviceAccountPath = readArg(argv, '--service-account')?.trim()
  const projectId = resolveProjectId(argv)

  if (!password) {
    throw new Error(
      'Usage: npm run provision:roles -- --password <password> [--service-account <path>] [--entity <entity>] [--domain <domain>] [--officer-email <email>] [--expert-email <email>] [--admin-email <email>] [--project <projectId>]',
    )
  }

  const accounts: RoleAccountSpec[] = [
    { role: 'officer', email: officerEmail || `officer@${domain}`, name: 'Mizan Officer' },
    { role: 'expert', email: expertEmail || `expert@${domain}`, name: 'Mizan Expert' },
    { role: 'admin', email: adminEmail || `admin@${domain}`, name: 'Mizan Administrator' },
  ]

  return { password, entity, accounts, serviceAccountPath, projectId }
}

async function main(): Promise<void> {
  const { password, entity, accounts, serviceAccountPath, projectId } = parseArgs(
    process.argv.slice(2),
  )

  initFirebaseAdmin(projectId, serviceAccountPath)

  for (const account of accounts) {
    const result = await provisionUser({
      email: account.email,
      role: account.role,
      entity,
      name: account.name,
      password,
    })
    console.log(
      `Provisioned [${result.role}] ${result.email} (uid: ${result.uid}, entity: "${result.entity}")`,
    )
  }
}

void main().catch((error: unknown) => {
  console.error('Failed to provision role accounts:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
