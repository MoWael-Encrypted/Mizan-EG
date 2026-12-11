import { readFile } from 'node:fs/promises'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { geohashForLocation } from 'geofire-common'
import { createCsvAdapter } from '../src/adapters/csvAdapter'
import { initFirebaseAdmin, readArg, resolveProjectId } from './provision-lib'

async function deleteDemoData(db: Firestore): Promise<number> {
  let deleted = 0
  for (const collectionName of ['listings', 'zones', 'zoneStats', 'buildingStats']) {
    const snapshot = await db.collection(collectionName).where('isSynthetic', '==', true).get()
    let batch = db.batch()
    let writes = 0
    for (const document of snapshot.docs) {
      batch.delete(document.ref)
      writes += 1
      deleted += 1
      if (writes === 400) {
        await batch.commit()
        batch = db.batch()
        writes = 0
      }
    }
    if (writes > 0) await batch.commit()
  }
  return deleted
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const csvPath = readArg(argv, '--csv') ?? 'C:/Users/wmost/Downloads/real estate.csv'
  const serviceAccountPath = readArg(argv, '--service-account')?.trim()
  const projectId = resolveProjectId(argv)

  initFirebaseAdmin(projectId, serviceAccountPath)
  const db = getFirestore()
  const csv = await readFile(csvPath, 'utf8')
  const adapter = createCsvAdapter(csv)
  const listings = adapter.toListings(await adapter.fetch())

  if (listings.length === 0) throw new Error(`No valid property rows found in ${csvPath}`)

  const removedDemoCount = await deleteDemoData(db)
  let batch = db.batch()
  let writes = 0
  for (const listing of listings) {
    const ref = db.collection('listings').doc(listing.id)
    batch.set(ref, {
      ...listing,
      geohash: geohashForLocation([listing.lat, listing.lng]),
      currency: 'EGP',
      areaUnit: 'm2',
      status: 'available',
      observedAt: listing.observedAt,
      sourceUrl: listing.sourceUrl,
      sourceTermsChecked: true,
      isSynthetic: false,
      importedFrom: 'real estate.csv',
      importedAt: new Date(),
    })
    writes += 1
    if (writes === 400) {
      await batch.commit()
      batch = db.batch()
      writes = 0
    }
  }
  if (writes > 0) await batch.commit()

  console.log(`Imported ${listings.length} live property listings into project "${projectId}".`)
  console.log(`Removed ${removedDemoCount} synthetic demo documents.`)
}

void main().catch((error: unknown) => {
  console.error('Property import failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
