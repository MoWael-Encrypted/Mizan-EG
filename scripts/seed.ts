import { getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { seedListings, seedRegions, seedZones } from './seed-lib'

const projectId = process.env.GCLOUD_PROJECT || 'demo-mizan'
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
const firestoreEmulatorHost = process.env.FIRESTORE_EMULATOR_HOST
const demoPassword = process.env.VITE_DEMO_PASSWORD || 'MizanDemo!2026'

if (!projectId.startsWith('demo-') || !authEmulatorHost || !firestoreEmulatorHost) {
  throw new Error('Seed data is restricted to the Firebase Auth and Firestore emulators.')
}

if (getApps().length === 0) {
  initializeApp({ projectId })
}

const auth = getAuth()
const db = getFirestore()
const entity = 'Demo Authority'
const demoUsers = [
  { role: 'officer', email: 'demo.officer@example.com', name: 'Demo Officer' },
  { role: 'expert', email: 'demo.expert@example.com', name: 'Demo Expert' },
  { role: 'admin', email: 'demo.admin@example.com', name: 'Demo Administrator' },
] as const

async function ensureDemoUsers(): Promise<void> {
  for (const demoUser of demoUsers) {
    let user
    try {
      user = await auth.getUserByEmail(demoUser.email)
    } catch (error) {
      if (
        typeof error !== 'object' ||
        error === null ||
        !('code' in error) ||
        error.code !== 'auth/user-not-found'
      ) {
        throw error
      }
      user = await auth.createUser({
        email: demoUser.email,
        password: demoPassword,
        displayName: demoUser.name,
        emailVerified: true,
      })
    }

    await auth.updateUser(user.uid, {
      password: demoPassword,
      displayName: demoUser.name,
      emailVerified: true,
    })
    await auth.setCustomUserClaims(user.uid, { role: demoUser.role, entity })
    await db.collection('users').doc(user.uid).set(
      { name: demoUser.name, entity },
      { merge: true },
    )
  }
}

async function main(): Promise<void> {
  await ensureDemoUsers()
  await seedZones(db)
  const { count: listingCount, zoneStatsCount, buildingStatsCount } = await seedListings(db)
  console.log(`Seeded ${listingCount} synthetic listings, ${zoneStatsCount} zone statistics, and ${buildingStatsCount} building statistics in ${seedRegions.length * 2} demo zones.`)
  console.log(`Demo users use the local-only password: ${demoPassword}`)
}

void main().catch((error: unknown) => {
  console.error('Firebase emulator seed failed.', error)
  process.exitCode = 1
})
