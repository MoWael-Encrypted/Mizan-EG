import { Timestamp, getFirestore } from 'firebase-admin/firestore'
import { aggregateBuildingStats, aggregateZoneStats } from '../src/engine/buildingStats'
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
  const zoneStats = aggregateZoneStats(listings)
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

  let zoneBatch = db.batch()
  let zoneCount = 0
  for (const stat of zoneStats) {
    const { id, ...fields } = stat
    zoneBatch.set(db.collection('zoneStats').doc(id), {
      ...fields,
      updatedAt: Timestamp.fromDate(now),
    })
    zoneCount += 1
    if (zoneCount % 400 === 0) {
      await zoneBatch.commit()
      zoneBatch = db.batch()
    }
  }
  if (zoneCount % 400 !== 0) await zoneBatch.commit()

  const zonesSnapshot = await db.collection('zones').get()
  const refreshedZoneIds = new Set(zoneStats.map((stat) => stat.zoneId))
  let staleZoneCount = 0
  let zoneFlagBatch = db.batch()
  let zoneFlagCount = 0
  for (const zoneDocument of zonesSnapshot.docs) {
    const stale = !refreshedZoneIds.has(zoneDocument.id)
    if (stale) staleZoneCount += 1
    zoneFlagBatch.update(zoneDocument.ref, {
      statsStale: stale,
      statsUpdatedAt: Timestamp.fromDate(now),
    })
    zoneFlagCount += 1
    if (zoneFlagCount % 400 === 0) {
      await zoneFlagBatch.commit()
      zoneFlagBatch = db.batch()
    }
  }
  if (zoneFlagCount % 400 !== 0) await zoneFlagBatch.commit()

  await db.collection('config').doc('coefficients').set(
    {
      zoneStatsUpdatedAt: Timestamp.fromDate(now),
      statsLastRunAt: Timestamp.fromDate(now),
      staleZoneCount,
    },
    { merge: true },
  )

  console.log(`Refreshed stats from ${listings.length} listings (${zoneCount} zoneStats, ${count} buildingStats, ${staleZoneCount} stale zones).`)
}

void main().catch((error: unknown) => {
  console.error('Stats refresh failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
