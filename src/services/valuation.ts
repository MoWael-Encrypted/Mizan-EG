import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore'
import { geohashQueryBounds } from 'geofire-common'
import { z } from 'zod'
import { computePoiDistances } from '../engine/poi'
import { db } from '../lib/firebase'
import { calculateDualValuation } from '../engine/valuation'
import { getOrLoadCell } from './cellCache'
import { estimateValuationReads, recordUsage } from './usage'
import {
  buildingTypes,
  factorKeys,
  propertyTypes,
  type ComparableListing,
  type Coefficients,
  type DualValuationCalculation,
  type EngineConfig,
  type FactorKey,
  type SubjectProperty,
  type ValuationCalculation,
} from '../engine/types'
import { listingStatusValues, areaUnitValues } from '../engine/dataDictionary'
import type { PropertyFormValues } from '../engine/propertySchema'

const listingSchema = z.object({
  type: z.enum(propertyTypes),
  usage: z.enum(['residential', 'commercial', 'administrative', 'industrial', 'hotel', 'agricultural', 'mixed']),
  deal: z.enum(['sale', 'rent']),
  buildingType: z.enum(buildingTypes),
  zoneId: z.string().optional(),
  buildingKey: z.string().optional(),
  price: z.number().positive(),
  currency: z.literal('EGP'),
  priceType: z.enum(['asking', 'transaction', 'auction', 'official']),
  rentPeriod: z.enum(['monthly', 'yearly']).optional(),
  paymentType: z.enum(['cash', 'installment']),
  downPayment: z.number().nonnegative().optional(),
  installmentAmount: z.number().positive().optional(),
  installmentCount: z.number().int().positive().optional(),
  installmentFrequency: z.enum(['monthly', 'quarterly']).optional(),
  totalContractPrice: z.number().positive().optional(),
  pvPrice: z.number().positive().optional(),
  area: z.number().positive(),
  rooms: z.number().int().positive().optional(),
  areaBasis: z.enum(['land', 'built']).optional(),
  areaUnit: z.enum(areaUnitValues),
  status: z.enum(listingStatusValues),
  lat: z.number().min(22).max(32),
  lng: z.number().min(24.5).max(37),
  observedAt: z.instanceof(Timestamp),
  transactionDate: z.instanceof(Timestamp).nullable().optional(),
  sourceType: z.enum(['transaction', 'auction', 'official', 'ad', 'internal']),
  sourceName: z.string().min(1),
  sourceUrl: z.string().min(1),
  dedupKey: z.string().min(1),
  collectionMethod: z.enum(['manual', 'automated', 'licensed', 'field', 'synthetic']),
  sourceTermsChecked: z.boolean(),
  isSynthetic: z.boolean(),
  coordAccuracy: z.enum(['exact', 'street', 'district', 'governorate']),
  qualityFlags: z.array(z.string()).default([]),
  attributes: z.record(z.string(), z.string()).default({}),
}).superRefine((value, context) => {
  if (value.deal === 'rent' && !value.rentPeriod) {
    context.addIssue({ code: 'custom', path: ['rentPeriod'], message: 'Rent listings require rentPeriod.' })
  }
  if (!value.sourceTermsChecked) {
    context.addIssue({ code: 'custom', path: ['sourceTermsChecked'], message: 'Unchecked source terms cannot enter production.' })
  }
})

const configSchema = z.object({
  askingDiscount: z.number().positive().max(1),
  installmentDiscountRateAnnual: z.number().nonnegative().nullable(),
  installmentDiscountRateSource: z.string().optional(),
  installmentDiscountRateConfirmedAt: z.instanceof(Timestamp).nullable().optional(),
  poiEnrichmentEnabled: z.boolean().optional(),
  zoneStatsUpdatedAt: z.instanceof(Timestamp).optional(),
  limits: z.object({ listingsPerQuery: z.number().int().positive().max(120) }).optional(),
  coefficients: z.record(
    z.string(),
    z.record(z.string(), z.record(z.string(), z.number())),
  ),
})

const zoneSchema = z.object({
  geojson: z.string(),
})

function isFactorKey(value: string): value is FactorKey {
  return factorKeys.some((key) => key === value)
}

function parseCoefficients(data: z.infer<typeof configSchema>['coefficients']): Coefficients {
  const coefficients: Coefficients = {}
  for (const propertyType of propertyTypes) {
    const rawFactors = data[propertyType]
    if (!rawFactors) continue
    const propertyFactors: Partial<Record<FactorKey, Record<string, number>>> = {}
    for (const [factorKey, values] of Object.entries(rawFactors)) {
      if (isFactorKey(factorKey)) propertyFactors[factorKey] = values
    }
    coefficients[propertyType] = propertyFactors
  }
  return coefficients
}

export function toSubject(values: PropertyFormValues): SubjectProperty {
  const attributes: SubjectProperty['attributes'] = {
    ...(values.attributes ?? {}),
    view: values.view,
    metroProximity: values.metroProximity,
    ...(values.type === 'land'
      ? {}
      : {
          finishing: values.finishing,
          floor: values.floor,
          age: values.buildingAge,
          condition: values.condition,
        }),
  }

  return {
    type: values.type,
    usage: values.usage,
    deal: 'sale',
    buildingType: values.buildingType,
    areaBasis: values.areaBasis,
    area: values.area,
    rooms: values.rooms,
    lat: values.lat,
    lng: values.lng,
    attributes,
  }
}

export async function loadEngineConfig(): Promise<EngineConfig> {
  const snapshot = await getDoc(doc(db, 'config', 'coefficients'))
  if (!snapshot.exists()) {
    throw new Error('Valuation coefficients are missing from Firestore config.')
  }
  const parsed = configSchema.parse(snapshot.data())
  return {
    askingDiscount: parsed.askingDiscount,
    coefficients: parseCoefficients(parsed.coefficients),
    installmentDiscountRateAnnual: parsed.installmentDiscountRateAnnual,
    poiEnrichmentEnabled: parsed.poiEnrichmentEnabled,
    zoneStatsUpdatedAt: parsed.zoneStatsUpdatedAt?.toDate(),
    listingsPerQuery: parsed.limits?.listingsPerQuery ?? 120,
  }
}

interface ZoneBoundary {
  id: string
  rings: number[][][]
}

function parseZoneBoundary(id: string, value: unknown): ZoneBoundary {
  const parsed = zoneSchema.safeParse(value)
  if (!parsed.success) {
    throw new Error(`Zone ${id} is missing its GeoJSON boundary.`)
  }
  let decodedGeoJson: unknown
  try {
    decodedGeoJson = JSON.parse(parsed.data.geojson)
  } catch {
    throw new Error(`Zone ${id} has invalid GeoJSON text.`)
  }
  const geojson = z.object({
    type: z.literal('Feature'),
    geometry: z.object({
      type: z.literal('Polygon'),
      coordinates: z.array(z.array(z.array(z.number()))),
    }),
  }).safeParse(decodedGeoJson)
  if (!geojson.success) {
    throw new Error(`Zone ${id} must have a valid Polygon boundary.`)
  }
  return { id, rings: geojson.data.geometry.coordinates }
}

function pointInRing(lat: number, lng: number, ring: number[][]): boolean {
  let inside = false
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [currentLng, currentLat] = ring[index] ?? []
    const [previousLng, previousLat] = ring[previous] ?? []
    if (currentLng === undefined || currentLat === undefined || previousLng === undefined || previousLat === undefined) {
      continue
    }
    const crosses =
      currentLat > lat !== previousLat > lat &&
      lng < ((previousLng - currentLng) * (lat - currentLat)) / (previousLat - currentLat) + currentLng
    if (crosses) inside = !inside
  }
  return inside
}

function findContainingZone(
  lat: number,
  lng: number,
  boundaries: ZoneBoundary[],
): string | undefined {
  return boundaries.find((zone) =>
    zone.rings[0] ? pointInRing(lat, lng, zone.rings[0]) : false,
  )?.id
}

async function loadZones(): Promise<ZoneBoundary[]> {
  const snapshot = await getDocs(collection(db, 'zones'))
  return snapshot.docs.map((zoneDocument) =>
    parseZoneBoundary(zoneDocument.id, zoneDocument.data()),
  )
}

// The engine only compares listings with the same type, usage and building type, so
// filter on those in the query and read every match, one page at a time: stopping
// after the first page would drop comparables.
export async function loadListings(subject: SubjectProperty, listingsPerQuery: number): Promise<{
  listings: ComparableListing[]
  cellsRead: number
  cacheHits: number
}> {
  const bounds = geohashQueryBounds([subject.lat, subject.lng], 25_000)
  const listingCollection = collection(db, 'listings')
  const found = new Map<string, ComparableListing>()
  let cellsRead = 0
  let cacheHits = 0

  for (const [start, end] of bounds) {
    const cacheKey = `listings:${subject.type}:${subject.usage}:${subject.buildingType}:${start}:${end}`
    const cached = await getOrLoadCell(cacheKey, async () => {
      const listings: ComparableListing[] = []
      let cursor: QueryDocumentSnapshot | undefined
      do {
        // Each page is counted as one cell read for the daily usage estimate.
        cellsRead += 1
        const snapshot = await getDocs(
          query(
            listingCollection,
            where('type', '==', subject.type),
            where('usage', '==', subject.usage),
            where('buildingType', '==', subject.buildingType),
            where('geohash', '>=', start),
            where('geohash', '<=', end),
            orderBy('geohash'),
            ...(cursor ? [startAfter(cursor)] : []),
            limit(listingsPerQuery),
          ),
        )
        for (const listingDocument of snapshot.docs) {
          const parsed = listingSchema.parse(listingDocument.data())
          listings.push({
            ...parsed,
            id: listingDocument.id,
            observedAt: parsed.observedAt.toDate(),
            transactionDate: parsed.transactionDate?.toDate() ?? null,
            attributes: parsed.attributes,
          })
        }
        cursor = snapshot.docs.length === listingsPerQuery ? snapshot.docs.at(-1) : undefined
      } while (cursor)
      return listings
    })
    if (cached.fromCache) cacheHits += 1
    for (const listing of cached.value) {
      found.set(listing.id, listing)
    }
  }
  return { listings: [...found.values()], cellsRead, cacheHits }
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(stripUndefined) as T
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const cleaned: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== undefined) cleaned[key] = stripUndefined(entry)
    }
    return cleaned as T
  }
  return value
}

export function serializeCalculation(result: ValuationCalculation): Record<string, unknown> {
  if (result.status === 'insufficient_data') return stripUndefined({ ...result })
  return stripUndefined({
    ...result,
    latestObservedAt: result.latestObservedAt.toISOString(),
    comparables: result.comparables.map((item) => ({
      ...item,
      observedAt: item.observedAt.toISOString(),
    })),
  })
}

export function serializeResult(result: DualValuationCalculation): Record<string, unknown> {
  return {
    ...result,
    marketValue: serializeCalculation(result.marketValue),
    rentalValue: serializeCalculation(result.rentalValue),
  }
}

export async function createValuation(
  values: PropertyFormValues,
  userId: string,
  entity: string,
): Promise<string> {
  const [config, zones] = await Promise.all([loadEngineConfig(), loadZones()])
  const subject = toSubject(values)
  subject.zoneId = findContainingZone(subject.lat, subject.lng, zones)
  const candidateLoad = await loadListings(subject, config.listingsPerQuery ?? 120)
  const result = calculateDualValuation(subject, candidateLoad.listings, config)
  const batch = writeBatch(db)
  const propertyRef = doc(collection(db, 'properties'))
  const valuationRef = doc(collection(db, 'valuations'))
  const propertySnapshot = stripUndefined({
    ...values,
    zoneId: subject.zoneId ?? null,
  })
  const propertyRecord = {
    ...propertySnapshot,
    createdBy: userId,
    entity,
    createdAt: serverTimestamp(),
  }

  const candidateMarketComparables =
    result.marketValue.status === 'success'
      ? result.marketValue.comparables.map((item) =>
          stripUndefined({ ...item, observedAt: item.observedAt.toISOString() }),
        )
      : []
  const candidateRentalComparables =
    result.rentalValue.status === 'success'
      ? result.rentalValue.comparables.map((item) =>
          stripUndefined({ ...item, observedAt: item.observedAt.toISOString() }),
        )
      : []

  batch.set(propertyRef, propertyRecord)
  if (config.poiEnrichmentEnabled) {
    const poiRef = doc(db, 'poi', propertyRef.id)
    batch.set(poiRef, {
      lat: values.lat,
      lng: values.lng,
      ...computePoiDistances(values.lat, values.lng),
      updatedAt: serverTimestamp(),
    })
  }
  batch.set(valuationRef, {
    propertyId: propertyRef.id,
    createdBy: userId,
    entity,
    input: propertySnapshot,
    marketComparableIds:
      result.marketValue.status === 'success'
        ? result.marketValue.comparables.map((item) => item.id)
        : [],
    rentalComparableIds:
      result.rentalValue.status === 'success'
        ? result.rentalValue.comparables.map((item) => item.id)
        : [],
    candidateMarketComparables,
    candidateRentalComparables,
    excludedMarketComparableIds: [],
    excludedRentalComparableIds: [],
    configSnapshot: stripUndefined({
      askingDiscount: config.askingDiscount,
      installmentDiscountRateAnnual: config.installmentDiscountRateAnnual ?? null,
      zoneStatsUpdatedAt: config.zoneStatsUpdatedAt?.toISOString() ?? null,
      coefficients: config.coefficients,
    }),
    coefficientStatus: 'default',
    result: serializeResult(result),
    status: 'draft',
    engineVersion: '1.0.0',
    methodologyVersion: '2026.1',
    createdAt: serverTimestamp(),
  })
  await batch.commit()
  await recordUsage({
    estimatedReads: estimateValuationReads(
      candidateLoad.cellsRead,
      config.listingsPerQuery ?? 120,
    ),
    estimatedWrites: 2 + (config.poiEnrichmentEnabled ? 1 : 0),
    kind: 'valuation',
  })
  return valuationRef.id
}
