import { resolve } from 'node:path'
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth, type UserRecord } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { isRole, roles, type Role } from '../src/auth/roles'

export interface ProvisionUserOptions {
  email: string
  role: Role
  entity: string
  name: string
  password?: string
}

export function readArg(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  if (index === -1) return undefined
  const value = args[index + 1]
  if (!value || value.startsWith('--')) return undefined
  return value
}

export function resolveProjectId(args: string[]): string {
  return (
    readArg(args, '--project')?.trim() ||
    process.env.GCLOUD_PROJECT ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    'mizan-eg'
  )
}

export function parseRole(value: string | undefined): Role {
  if (!value || !isRole(value)) {
    throw new Error(`Invalid role "${value ?? ''}". Expected one of: ${roles.join(', ')}`)
  }
  return value
}

export function initFirebaseAdmin(projectId: string, serviceAccountPath?: string): void {
  if (getApps().length > 0) return

  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    initializeApp({ projectId })
    return
  }

  if (serviceAccountPath) {
    initializeApp({
      credential: cert(resolve(serviceAccountPath)),
      projectId,
    })
    return
  }

  initializeApp({ credential: applicationDefault(), projectId })
}

export async function provisionUser(options: ProvisionUserOptions): Promise<{
  uid: string
  email: string
  role: Role
  entity: string
  name: string
}> {
  const auth = getAuth()
  const db = getFirestore()
  const { email, role, entity, name, password } = options

  let user: UserRecord
  try {
    user = await auth.getUserByEmail(email)
    if (password || name) {
      user = await auth.updateUser(user.uid, {
        ...(password ? { password } : {}),
        ...(name ? { displayName: name } : {}),
      })
    }
  } catch (error) {
    if (
      typeof error !== 'object' ||
      error === null ||
      !('code' in error) ||
      error.code !== 'auth/user-not-found'
    ) {
      throw error
    }
    if (!password) {
      throw new Error(`User ${email} does not exist in Firebase Auth. Pass --password to create it.`)
    }
    user = await auth.createUser({
      email,
      password,
      displayName: name,
      emailVerified: true,
    })
  }

  await auth.setCustomUserClaims(user.uid, { role, entity })
  const resolvedName = user.displayName || name
  await db.collection('users').doc(user.uid).set(
    {
      name: resolvedName,
      entity,
    },
    { merge: true },
  )

  return { uid: user.uid, email, role, entity, name: resolvedName }
}
