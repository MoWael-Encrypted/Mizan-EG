import { Timestamp, getFirestore } from 'firebase-admin/firestore'
import { aggregateBuildingStats } from '../src/engine/buildingStats'
import type { ComparableListing } from '../src/engine/types'
import { initFirebaseAdmin, readArg, resolveProjectId } from './provision-lib'

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const serviceAccountPath = readArg(argv, '--service-account')?.trim()
  const projectId = resolveProjectId(argv)

  initFirebaseAdmin(projectId, serviceAccountPath)
  const db = getFirestore()
  const now = new Date()

  const snapshot = await db.collection('listings').get()
  const listings: ComparableListing[] = []
  for (const docSnapshot of snapshot.docs) {
    const data = docSnapshot.data()
    if (!data.observedAt || typeof data.price !== 'number' || typeof data.area !== 'number') continue
    listings.push({
      id: docSnapshot.id,
      type: data.type,
      usage: data.usage,
      deal: data.deal,
      buildingType: data.buildingType,
      zoneId: data.zoneId,
      buildingKey: data.buildingKey,
      price: data.price,
      priceType: data.priceType,
      rentPeriod: data.rentPeriod,
      paymentType: data.paymentType ?? 'cash',
      area: data.area,
      rooms: data.rooms,
      areaBasis: data.areaBasis,
      lat: data.lat,
      lng: data.lng,
      observedAt: data.observedAt.toDate(),
      sourceType: data.sourceType,
      sourceName: data.sourceName,
      sourceUrl: data.sourceUrl,
      collectionMethod: data.collectionMethod,
      sourceTermsChecked: Boolean(data.sourceTermsChecked),
      isSynthetic: Boolean(data.isSynthetic),
      coordAccuracy: data.coordAccuracy ?? 'street',
      qualityFlags: Array.isArray(data.qualityFlags) ? data.qualityFlags : [],
      attributes: data.attributes ?? {},
    })
  }

  const buildingStats = aggregateBuildingStats(listings, { now, minValidRecords: 3 })
  let batch = db.batch()
  let count = 0
  for (const stat of buildingStats) {
    const { id, ...fields } = stat
    batch.set(db.collection('buildingStats').doc(id), {
      ...fields,
      updatedAt: Timestamp.fromDate(now),
    })
    count += 1
    if (count % 400 === 0) {
      await batch.commit()
      batch = db.batch()
    }
  }
  if (count % 400 !== 0) await batch.commit()

  await db.collection('config').doc('coefficients').set(
    { zoneStatsUpdatedAt: Timestamp.fromDate(now) },
    { merge: true },
  )

  console.log(`Refreshed stats from ${listings.length} listings (${count} buildingStats written).`)
}

void main().catch((error: unknown) => {
  console.error('Stats refresh failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
