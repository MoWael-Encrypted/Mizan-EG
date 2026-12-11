import { roles } from '../src/auth/roles'
import {
  initFirebaseAdmin,
  parseRole,
  provisionUser,
  readArg,
  resolveProjectId,
} from './provision-lib'

function mainArgs(argv: string[]) {
  const email = readArg(argv, '--email')?.trim()
  const roleValue = readArg(argv, '--role')?.trim()
  const entity = readArg(argv, '--entity')?.trim()
  const name = readArg(argv, '--name')?.trim()
  const password = readArg(argv, '--password')
  const serviceAccountPath = readArg(argv, '--service-account')?.trim()
  const projectId = resolveProjectId(argv)

  if (!email || !roleValue || !entity) {
    throw new Error(
      `Usage: npm run provision:user -- --email <email> --role <${roles.join('|')}> --entity <entity> [--name <name>] [--password <password>] [--service-account <path>] [--project <projectId>]`,
    )
  }

  const role = parseRole(roleValue)
  const displayName = name || email.split('@')[0] || 'User'

  return { email, role, entity, name: displayName, password, serviceAccountPath, projectId }
}

async function main(): Promise<void> {
  const { email, role, entity, name, password, serviceAccountPath, projectId } = mainArgs(
    process.argv.slice(2),
  )

  initFirebaseAdmin(projectId, serviceAccountPath)
  const result = await provisionUser({ email, role, entity, name, password })

  console.log(
    `Provisioned ${result.email} (uid: ${result.uid}) on project "${projectId}" with role="${result.role}" and entity="${result.entity}".`,
  )
  console.log(
    'If the user is already signed in, have them sign out and sign back in to refresh their ID token claims.',
  )
}

void main().catch((error: unknown) => {
  console.error('Failed to provision user:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
