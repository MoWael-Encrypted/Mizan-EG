import { getFirestore } from 'firebase-admin/firestore'
import { initFirebaseAdmin, readArg, resolveProjectId } from './provision-lib'
import { seedListings, seedRegions, seedZones } from './seed-lib'

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const serviceAccountPath = readArg(argv, '--service-account')?.trim()
  const projectId = resolveProjectId(argv)

  initFirebaseAdmin(projectId, serviceAccountPath)
  const db = getFirestore()

  await seedZones(db)
  const { count: listingCount, zoneStatsCount, buildingStatsCount } = await seedListings(db)

  console.log(
    `Seeded config/coefficients, ${seedRegions.length * 2} zones, ${listingCount} synthetic listings, ${zoneStatsCount} zoneStats, and ${buildingStatsCount} buildingStats on project "${projectId}".`,
  )
}

void main().catch((error: unknown) => {
  console.error('Failed to seed market data:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
