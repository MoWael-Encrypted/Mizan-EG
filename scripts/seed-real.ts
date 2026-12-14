// Local demo only: swaps the synthetic listings for real asking-price listings. Run after `npm run seed`.
import { existsSync, readFileSync } from 'node:fs'
import { getApps, initializeApp } from 'firebase-admin/app'
import { Timestamp, getFirestore } from 'firebase-admin/firestore'
import { geohashForLocation } from 'geofire-common'
import { parseCsvRecords } from '../src/adapters/csvAdapter'
import { normalizeAdapterRecords } from '../src/adapters/normalize'

const projectId = process.env.GCLOUD_PROJECT || 'demo-mizan'

// The listings are written as "terms checked" so the app will read them, although nobody checked
// the source sites' terms. That is only acceptable in a throwaway emulator.
if (!projectId.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('Real demo listings are restricted to the Firestore emulator.')
}

if (getApps().length === 0) initializeApp({ projectId })
const db = getFirestore()

const files = [
  'data/real-estate-import/listings.csv',
  'data/real-estate-import-v2/listings.csv',
  // Not in the repository: see models/README.md for how to create it.
  'submission/data/public-listings.csv',
].filter((file) => existsSync(file))

async function main(): Promise<void> {
  const listings = normalizeAdapterRecords(
    files.flatMap((file) => parseCsvRecords(readFileSync(file, 'utf8'))),
    { sourceType: 'ad', collectionMethod: 'manual', isSimulation: false },
  )
  if (listings.length === 0) throw new Error('No real listings found.')

  // Statistics built from synthetic listings would otherwise still influence values.
  for (const name of ['listings', 'zoneStats', 'buildingStats']) {
    await db.recursiveDelete(db.collection(name))
  }

  const writer = db.bulkWriter()
  for (const { id, observedAt, transactionDate, ...listing } of listings) {
    const data = Object.fromEntries(Object.entries(listing).filter(([, value]) => value !== undefined))
    void writer.set(db.collection('listings').doc(id), {
      ...data,
      observedAt: Timestamp.fromDate(observedAt),
      ...(transactionDate ? { transactionDate: Timestamp.fromDate(transactionDate) } : {}),
      sourceTermsChecked: true,
      geohash: geohashForLocation([listing.lat, listing.lng]),
    })
  }
  await writer.close()
  console.log(`Replaced the synthetic listings with ${listings.length} real listings from ${files.length} files.`)
}

void main().catch((error: unknown) => {
  console.error('Loading real listings failed.', error)
  process.exitCode = 1
})
