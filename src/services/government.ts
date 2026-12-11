import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { z } from 'zod'
import type { ZoneDescriptor, ZoneStatRecord } from '../engine/analytics'
import { computePoiDistances } from '../engine/poi'
import {
  buildingTypes,
  propertyTypes,
  usageTypes,
  type ComparableListing,
} from '../engine/types'
import { db } from '../lib/firebase'

const listingSchema = z.object({
  type: z.enum(propertyTypes),
  usage: z.enum(usageTypes),
  deal: z.enum(['sale', 'rent']),
  buildingType: z.enum(buildingTypes),
  zoneId: z.string().optional(),
  buildingKey: z.string().optional(),
  price: z.number().positive(),
  priceType: z.enum(['asking', 'transaction', 'auction', 'official']),
  rentPeriod: z.enum(['monthly', 'yearly']).optional(),
  paymentType: z.enum(['cash', 'installment']).default('cash'),
  area: z.number().positive(),
  rooms: z.number().int().positive().optional(),
  areaBasis: z.enum(['land', 'built']).optional(),
  lat: z.number().min(22).max(32),
  lng: z.number().min(24.5).max(37),
  observedAt: z.instanceof(Timestamp),
  sourceType: z.enum(['transaction', 'auction', 'official', 'ad', 'internal']),
  sourceName: z.string().min(1),
  sourceUrl: z.string().min(1),
  collectionMethod: z.enum(['manual', 'automated', 'licensed', 'field', 'synthetic']),
  sourceTermsChecked: z.boolean(),
  isSynthetic: z.boolean(),
  coordAccuracy: z.enum(['exact', 'street', 'district', 'governorate']),
  qualityFlags: z.array(z.string()).default([]),
  attributes: z.record(z.string(), z.string()).default({}),
})

const zoneStatSchema = z.object({
  zoneId: z.string(),
  usage: z.enum(usageTypes),
  buildingType: z.string(),
  deal: z.enum(['sale', 'rent']),
  month: z.string(),
  weightedMedianPricePerUnit: z.number().positive(),
  count: z.number().int().nonnegative(),
})

export interface AdminConfigRecord {
  askingDiscount: number
  installmentDiscountRateAnnual: number | null
  outlierThresholdPercent: number
  radarThresholdPercent: number
  poiEnrichmentEnabled: boolean
  coefficientStatus: string
  zoneStatsUpdatedAt: Date | null
}

export async function loadMarketListingsForBatch(
  max = 600,
): Promise<ComparableListing[]> {
  const snapshot = await getDocs(query(collection(db, 'listings'), limit(max)))
  const items: ComparableListing[] = []
  for (const listingDoc of snapshot.docs) {
    const parsed = listingSchema.safeParse(listingDoc.data())
    if (!parsed.success) continue
    items.push({
      ...parsed.data,
      id: listingDoc.id,
      observedAt: parsed.data.observedAt.toDate(),
    })
  }
  return items
}

export async function loadAllZoneStats(max = 800): Promise<ZoneStatRecord[]> {
  const snapshot = await getDocs(query(collection(db, 'zoneStats'), limit(max)))
  const items: ZoneStatRecord[] = []
  for (const statDoc of snapshot.docs) {
    const parsed = zoneStatSchema.safeParse(statDoc.data())
    if (!parsed.success) continue
    items.push(parsed.data)
  }
  return items
}

export async function loadZoneDescriptors(): Promise<ZoneDescriptor[]> {
  const snapshot = await getDocs(query(collection(db, 'zones'), limit(100)))
  return snapshot.docs.map((zoneDoc) => {
    const data = zoneDoc.data()
    return {
      id: zoneDoc.id,
      nameAr: typeof data.nameAr === 'string' ? data.nameAr : zoneDoc.id,
      nameEn: typeof data.nameEn === 'string' ? data.nameEn : zoneDoc.id,
    }
  })
}

export async function loadAdminConfig(): Promise<AdminConfigRecord> {
  const snapshot = await getDoc(doc(db, 'config', 'coefficients'))
  const data = snapshot.exists() ? snapshot.data() : {}
  return {
    askingDiscount: typeof data.askingDiscount === 'number' ? data.askingDiscount : 0.93,
    installmentDiscountRateAnnual:
      typeof data.installmentDiscountRateAnnual === 'number'
        ? data.installmentDiscountRateAnnual
        : null,
    outlierThresholdPercent:
      typeof data.outlierThresholdPercent === 'number' ? data.outlierThresholdPercent : 25,
    radarThresholdPercent:
      typeof data.radarThresholdPercent === 'number' ? data.radarThresholdPercent : 10,
    poiEnrichmentEnabled: Boolean(data.poiEnrichmentEnabled),
    coefficientStatus:
      typeof data.coefficientStatus === 'string' ? data.coefficientStatus : 'default',
    zoneStatsUpdatedAt:
      data.zoneStatsUpdatedAt instanceof Timestamp ? data.zoneStatsUpdatedAt.toDate() : null,
  }
}

export async function saveAdminConfig(config: {
  askingDiscount: number
  installmentDiscountRateAnnual: number | null
  outlierThresholdPercent: number
  radarThresholdPercent: number
  poiEnrichmentEnabled: boolean
}): Promise<void> {
  await updateDoc(doc(db, 'config', 'coefficients'), {
    askingDiscount: config.askingDiscount,
    installmentDiscountRateAnnual: config.installmentDiscountRateAnnual,
    outlierThresholdPercent: config.outlierThresholdPercent,
    radarThresholdPercent: config.radarThresholdPercent,
    poiEnrichmentEnabled: config.poiEnrichmentEnabled,
  })
}

export async function cachePropertyPoi(
  id: string,
  lat: number,
  lng: number,
): Promise<ReturnType<typeof computePoiDistances>> {
  const summary = computePoiDistances(lat, lng)
  await setDoc(doc(db, 'poi', id), {
    lat,
    lng,
    ...summary,
    updatedAt: serverTimestamp(),
  })
  return summary
}

export async function loadValuationsMetrics(): Promise<{
  totalLoaded: number
  approvedCount: number
  inReviewCount: number
}> {
  const snapshot = await getDocs(query(collection(db, 'valuations'), limit(100)))
  let approvedCount = 0
  let inReviewCount = 0
  for (const valDoc of snapshot.docs) {
    const status = valDoc.data().status
    if (status === 'approved') approvedCount += 1
    if (status === 'in_review') inReviewCount += 1
  }
  return {
    totalLoaded: snapshot.size,
    approvedCount,
    inReviewCount,
  }
}
