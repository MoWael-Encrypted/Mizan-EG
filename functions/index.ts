import { getApps, initializeApp } from 'firebase-admin/app'
import { Timestamp, getFirestore } from 'firebase-admin/firestore'
import { onRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { aggregateBuildingStats } from '../src/engine/buildingStats'
import type { ComparableListing } from '../src/engine/types'
import { createFirestoreApiStore } from '../src/api/firestoreStore'
import { SlidingWindowRateLimiter, handleV1Request } from '../src/api/v1Handler'

if (getApps().length === 0) {
  initializeApp()
}

const db = getFirestore()
const store = createFirestoreApiStore(db)
const rateLimiter = new SlidingWindowRateLimiter()

export const api = onRequest({ cors: true }, async (req, res) => {
  const headers: Record<string, string | undefined> = {}
  for (const [key, val] of Object.entries(req.headers)) {
    headers[key] = Array.isArray(val) ? val[0] : val
  }
  const query: Record<string, string | undefined> = {}
  for (const [key, val] of Object.entries(req.query)) {
    query[key] = typeof val === 'string' ? val : undefined
  }

  const response = await handleV1Request(
    {
      method: req.method,
      path: req.path.startsWith('/v1') ? req.path : `/v1${req.path}`,
      headers,
      query,
      body: req.body,
    },
    store,
    rateLimiter,
  )

  res.status(response.status).json(response.body)
})

export const scheduledStatsRefresh = onSchedule('every monday 02:00', async () => {
  const now = new Date()
  const snapshot = await db.collection('listings').get()
  const listings: ComparableListing[] = []
  for (const docSnap of snapshot.docs) {
    const data = docSnap.data()
    if (!data.observedAt || typeof data.price !== 'number' || typeof data.area !== 'number') continue
    listings.push({
      id: docSnap.id,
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
})
