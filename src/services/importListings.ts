import { Timestamp, collection, doc, writeBatch } from 'firebase/firestore'
import { geohashForLocation } from 'geofire-common'
import { evaluateBatchQuality, type BatchQualitySummary } from '../engine/quality'
import type { ComparableListing } from '../engine/types'
import { db } from '../lib/firebase'
import { recordUsage } from './usage'

export async function importValidatedListings(
  listings: ComparableListing[],
): Promise<{ importedCount: number; summary: BatchQualitySummary }> {
  const summary = evaluateBatchQuality(listings)
  const accepted = summary.evaluations.filter(
    (entry) => entry.evaluation.accepted && entry.listing.sourceTermsChecked,
  )

  let batch = writeBatch(db)
  let writes = 0
  for (const { listing, evaluation } of accepted) {
    const listingRef = doc(collection(db, 'listings'), `imp-${listing.id}`)
    batch.set(listingRef, {
      type: listing.type,
      usage: listing.usage,
      deal: listing.deal,
      buildingType: listing.buildingType,
      ...(listing.zoneId ? { zoneId: listing.zoneId } : {}),
      ...(listing.buildingKey ? { buildingKey: listing.buildingKey } : {}),
      price: listing.price,
      currency: listing.currency ?? 'EGP',
      priceType: listing.priceType,
      ...(listing.rentPeriod ? { rentPeriod: listing.rentPeriod } : {}),
      paymentType: listing.paymentType,
      area: listing.area,
      ...(listing.rooms ? { rooms: listing.rooms } : {}),
      ...(listing.areaBasis ? { areaBasis: listing.areaBasis } : {}),
      areaUnit: listing.areaUnit ?? 'm2',
      status: listing.status ?? 'available',
      observedAt: Timestamp.fromDate(listing.observedAt),
      ...(listing.transactionDate ? { transactionDate: Timestamp.fromDate(listing.transactionDate) } : {}),
      lat: listing.lat,
      lng: listing.lng,
      coordAccuracy: listing.coordAccuracy,
      geohash: geohashForLocation([listing.lat, listing.lng]),
      sourceType: listing.sourceType,
      sourceName: listing.sourceName,
      sourceUrl: listing.sourceUrl,
      collectionMethod: listing.collectionMethod,
      sourceTermsChecked: true,
      dedupKey: evaluation.dedupKey,
      qualityFlags: evaluation.flags,
      attributes: listing.attributes,
      isSynthetic: listing.isSynthetic,
    })
    writes += 1
    if (writes === 350) {
      await batch.commit()
      batch = writeBatch(db)
      writes = 0
    }
  }
  if (writes > 0) await batch.commit()

  await recordUsage({
    estimatedReads: listings.length,
    estimatedWrites: accepted.length,
    kind: 'import',
  })

  return { importedCount: accepted.length, summary }
}
