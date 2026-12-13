import { Timestamp, type Firestore } from 'firebase-admin/firestore'
import { geohashForLocation } from 'geofire-common'
import type { PropertyType, UsageType } from '../src/engine/types'

const propertyTypes = [
  'residential',
  'commercial',
  'administrative',
  'industrial',
  'hotel',
  'land',
] as const
const demoSourceUrl = 'https://example.invalid/mizan-synthetic-demo-data'
const coefficientTable = {
  finishing: { unfinished: 0, semi: -0.15, finished: 0, superLuxury: 0.2 },
  floor: { ground: 0, mid: 0, high: 0, basement: 0 },
  view: { internal: 0, street: 0, open: 0 },
  age: { new: 0, mid: 0, old: 0 },
  condition: { excellent: 0, good: 0, fair: 0, poor: 0 },
  metroProximity: { near: 0, far: 0 },
  bedrooms: {},
  lift: {},
  frontage: {},
  parking: {},
  streetType: {},
  ceilingHeight: {},
  powerCapacity: {},
  loadingAccess: {},
  industrialZone: {},
  stars: {},
  facilities: {},
  permittedUse: {},
  shape: {},
  corner: {},
  utilities: {},
}
const usageByType: Record<PropertyType, UsageType> = {
  residential: 'residential',
  commercial: 'commercial',
  administrative: 'administrative',
  industrial: 'industrial',
  hotel: 'hotel',
  land: 'mixed',
}
const buildingTypesByProperty: Record<PropertyType, readonly string[]> = {
  residential: ['apartment', 'villa', 'townhouse', 'duplex'],
  commercial: ['officeBuilding', 'retailUnit'],
  administrative: ['officeBuilding'],
  industrial: ['warehouse', 'industrialFacility'],
  hotel: ['hotel'],
  land: ['vacantLand'],
}
export const seedRegions = [
  {
    id: 'new-cairo-5th-settlement',
    nameEn: 'New Cairo - 5th Settlement',
    governorate: 'Cairo',
    district: '5th Settlement',
    lat: 30.0074,
    lng: 31.4913,
    count: 1800,
  },
  {
    id: '6th-of-october',
    nameEn: '6th of October',
    governorate: 'Giza',
    district: '6th of October',
    lat: 29.9668,
    lng: 30.9438,
    count: 1800,
  },
] as const

function randomFor(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return (state - 1) / 2147483646
  }
}

export async function seedZones(db: Firestore): Promise<void> {
  const batch = db.batch()
  for (const region of seedRegions) {
    for (const direction of ['north', 'south'] as const) {
      const zoneId = `${region.id}-${direction}`
      const minLat = direction === 'north' ? region.lat + 0.0005 : region.lat - 0.015
      const maxLat = direction === 'north' ? region.lat + 0.015 : region.lat - 0.0005
      const minLng = region.lng - 0.018
      const maxLng = region.lng + 0.018
      const zoneRef = db.collection('zones').doc(zoneId)
      batch.set(zoneRef, {
        nameAr: `${region.nameEn} ${direction === 'north' ? 'شمالية' : 'جنوبية'}`,
        nameEn: `${region.nameEn} ${direction} homogeneous zone`,
        criteria: {
          urbanLevel: 'new urban community',
          planningPattern: 'planned residential grid',
          usePattern: 'type-specific residential and service mix',
          serviceLevel: 'synthetic standard service tier',
          priceSimilarity: 'synthetic price-band cluster',
        },
        adminGovernorate: region.governorate,
        adminDistrict: region.district,
        adminCode: region.id,
        geojson: JSON.stringify({
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [[
              [minLng, minLat],
              [maxLng, minLat],
              [maxLng, maxLat],
              [minLng, maxLat],
              [minLng, minLat],
            ]],
          },
          properties: { synthetic: true },
        }),
        isSynthetic: true,
      })
    }
  }
  const coefficients = Object.fromEntries(
    propertyTypes.map((propertyType) => [propertyType, coefficientTable]),
  )
  batch.set(db.collection('config').doc('coefficients'), {
    askingDiscount: 0.93,
    installmentDiscountRateAnnual: null,
    incomeCapRates: Object.fromEntries(propertyTypes.map((propertyType) => [propertyType, null])),
    coefficients,
    coefficientStatus: 'default',
    limits: { listingsPerQuery: 120 },
    version: 'demo-1',
  })
  await batch.commit()
}

interface WeightedPrice {
  value: number
  weight: number
}

function weightedMedian(records: WeightedPrice[]): number {
  const sorted = [...records].sort((first, second) => first.value - second.value)
  const totalWeight = sorted.reduce((total, record) => total + record.weight, 0)
  let accumulated = 0
  for (const record of sorted) {
    accumulated += record.weight
    if (accumulated >= totalWeight / 2) return record.value
  }
  return sorted.at(-1)?.value ?? 0
}

export async function seedListings(db: Firestore): Promise<{ count: number; zoneStatsCount: number }> {
  const random = randomFor(20261211)
  const now = new Date()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  let count = 0
  const zonePrices = new Map<string, {
    zoneId: string
    usage: UsageType
    buildingType: string
    deal: 'sale' | 'rent'
    month: string
    records: WeightedPrice[]
  }>()
  const buildingPrices = new Map<string, {
    buildingKey: string
    zoneId: string
    usage: UsageType
    buildingType: string
    deal: 'sale' | 'rent'
    month: string
    latSum: number
    lngSum: number
    records: WeightedPrice[]
  }>()
  let batch = db.batch()
  let batchWrites = 0

  for (const region of seedRegions) {
    for (let index = 0; index < region.count; index += 1) {
      const propertyType = propertyTypes[index % propertyTypes.length]
      const typeCycle = Math.floor(index / propertyTypes.length)
      const zoneDirection = typeCycle % 2 === 0 ? 'north' : 'south'
      const zoneId = `${region.id}-${zoneDirection}`
      const usage = usageByType[propertyType]
      const deal = Math.floor(typeCycle / 2) % 2 === 0 ? 'sale' : 'rent'
      const slot = Math.floor(typeCycle / 4)
      const buildingCluster = slot < 48 ? 1 : slot < 60 ? 2 : 3 + (slot % 5)
      const buildingTypeOptions = buildingTypesByProperty[propertyType]
      const buildingType =
        buildingCluster === 1
          ? buildingTypeOptions[0]
          : buildingTypeOptions[buildingCluster % buildingTypeOptions.length] ?? buildingTypeOptions[0]
      if (!buildingType) throw new Error(`Missing building type for ${propertyType}.`)
      const area = Math.round(55 + random() * 280)
      const rooms = propertyType === 'hotel' ? 20 + Math.floor(random() * 180) : undefined
      const areaBasis =
        propertyType === 'industrial'
          ? buildingCluster % 2 === 0 ? 'land' : 'built'
          : undefined
      const finishing = ['finished', 'superLuxury', 'semi'][index % 3]
      const floor = ['ground', 'mid', 'high', 'basement'][index % 4]
      const view = ['internal', 'street', 'open'][index % 3]
      const age = ['new', 'mid', 'old'][index % 3]
      const condition = ['excellent', 'good', 'fair', 'poor'][index % 4]
      const metroProximity = index % 2 === 0 ? 'near' : 'far'
      const attributes: Record<string, string> = {
        finishing,
        floor,
        view,
        age,
        condition,
        metroProximity,
        ...(propertyType === 'residential'
          ? { bedrooms: String(1 + (buildingCluster % 5)), lift: buildingCluster % 2 === 0 ? 'available' : 'unavailable' }
          : {}),
        ...(propertyType === 'commercial' || propertyType === 'administrative'
          ? {
              frontage: String(3 + (buildingCluster % 20)),
              parking: buildingCluster % 2 === 0 ? 'available' : 'unavailable',
              streetType: buildingCluster % 2 === 0 ? 'main' : 'local',
            }
          : {}),
        ...(propertyType === 'industrial'
          ? {
              ceilingHeight: String(4 + (buildingCluster % 12)),
              powerCapacity: String(100 + (buildingCluster % 8) * 50),
              loadingAccess: 'available',
              industrialZone: 'standard',
            }
          : {}),
        ...(propertyType === 'hotel'
          ? {
              stars: String(1 + (buildingCluster % 5)),
              facilities: buildingCluster % 2 === 0 ? 'full' : 'basic',
            }
          : {}),
        ...(propertyType === 'land'
          ? {
              permittedUse: 'mixed',
              frontage: String(5 + (buildingCluster % 20)),
              shape: buildingCluster % 2 === 0 ? 'regular' : 'irregular',
              corner: buildingCluster % 4 === 0 ? 'yes' : 'no',
              utilities: 'available',
            }
          : {}),
      }
      const pricePerUnit = 14_000 + Math.round(random() * 24_000)
      const price =
        deal === 'rent'
          ? Math.round((rooms ?? area) * (pricePerUnit / 120))
          : (rooms ?? area) * pricePerUnit
      const monthOffset = slot % 12
      const observedAt = new Date(
        startOfMonth.getFullYear(),
        startOfMonth.getMonth() - monthOffset,
        1 + Math.floor(random() * 27),
      )
      const typeIndex = propertyTypes.indexOf(propertyType)
      const latOffset =
        0.002 + ((buildingCluster * 7 + typeIndex) % 30) * 0.00035 + random() * 0.00008
      const lat = region.lat + (zoneDirection === 'north' ? latOffset : -latOffset)
      const lng =
        region.lng - 0.014 + ((buildingCluster * 5 + typeIndex * 3) % 40) * 0.0006 + random() * 0.00008
      const listingId = `${region.id}-${String(index + 1).padStart(3, '0')}`
      const listingRef = db.collection('listings').doc(listingId)
      const buildingKey = `${zoneId}-${propertyType}-${String(buildingCluster).padStart(2, '0')}`
      const priceType = typeCycle % 5 === 0 ? 'asking' : 'transaction'
      const month = `${observedAt.getFullYear()}-${String(observedAt.getMonth() + 1).padStart(2, '0')}`
      const statsKey = `${zoneId}_${usage}_${buildingType}_${deal}_${month}`
      const stats = zonePrices.get(statsKey) ?? {
        zoneId,
        usage,
        buildingType,
        deal,
        month,
        records: [],
      }
      const sourceWeight = priceType === 'asking' ? 0.6 : 1
      const ageDays = Math.max(0, (now.getTime() - observedAt.getTime()) / 86_400_000)
      const normalizedUnitPrice = (priceType === 'asking' ? price * 0.93 : price) / (rooms ?? area)
      const weight = Math.exp(-ageDays / 180) * sourceWeight
      stats.records.push({ value: normalizedUnitPrice, weight })
      zonePrices.set(statsKey, stats)

      const buildingStatsKey = `${buildingKey}_${usage}_${deal}_${month}`
      const buildingStat = buildingPrices.get(buildingStatsKey) ?? {
        buildingKey,
        zoneId,
        usage,
        buildingType,
        deal,
        month,
        latSum: 0,
        lngSum: 0,
        records: [],
      }
      buildingStat.records.push({ value: normalizedUnitPrice, weight })
      buildingStat.latSum += lat
      buildingStat.lngSum += lng
      buildingPrices.set(buildingStatsKey, buildingStat)

      batch.set(listingRef, {
        type: propertyType,
        usage,
        deal,
        buildingType,
        buildingKey,
        zoneId,
        price,
        currency: 'EGP',
        priceType,
        paymentType: 'cash',
        ...(deal === 'rent' ? { rentPeriod: 'monthly' } : {}),
        area,
        ...(rooms ? { rooms } : {}),
        ...(areaBasis ? { areaBasis } : {}),
        areaUnit: 'm2',
        status: 'available',
        observedAt: Timestamp.fromDate(observedAt),
        lat,
        lng,
        coordAccuracy: 'street',
        geohash: geohashForLocation([lat, lng]),
        governorate: region.governorate,
        district: region.district,
        sourceType: priceType === 'asking' ? 'ad' : 'transaction',
        sourceName: 'Mizan synthetic demo data',
        sourceUrl: demoSourceUrl,
        collectionMethod: 'synthetic',
        sourceTermsChecked: true,
        dedupKey: `synthetic-${listingId}`,
        qualityFlags: [],
        attributes,
        isSynthetic: true,
      })
      count += 1
      batchWrites += 1

      if (batchWrites === 400) {
        await batch.commit()
        batch = db.batch()
        batchWrites = 0
      }
    }
  }

  if (batchWrites > 0) await batch.commit()
  let statsBatch = db.batch()
  let statsCount = 0
  for (const [statsKey, stat] of zonePrices) {
    const { records, ...statFields } = stat
    statsBatch.set(db.collection('zoneStats').doc(statsKey), {
      ...statFields,
      weightedMedianPricePerUnit: weightedMedian(records),
      method: 'weighted_median',
      count: records.length,
      updatedAt: Timestamp.fromDate(now),
      isSynthetic: true,
    })
    statsCount += 1
    if (statsCount % 400 === 0) {
      await statsBatch.commit()
      statsBatch = db.batch()
    }
  }
  if (statsCount % 400 !== 0) await statsBatch.commit()

  let buildingBatch = db.batch()
  let buildingStatsCount = 0
  for (const [bKey, stat] of buildingPrices) {
    if (stat.records.length < 3) continue
    const { records, latSum, lngSum, ...statFields } = stat
    buildingBatch.set(db.collection('buildingStats').doc(bKey), {
      ...statFields,
      weightedMedianPricePerUnit: weightedMedian(records),
      method: 'weighted_median',
      count: records.length,
      lat: latSum / records.length,
      lng: lngSum / records.length,
      updatedAt: Timestamp.fromDate(now),
      isSynthetic: true,
    })
    buildingStatsCount += 1
    if (buildingStatsCount % 400 === 0) {
      await buildingBatch.commit()
      buildingBatch = db.batch()
    }
  }
  if (buildingStatsCount % 400 !== 0) await buildingBatch.commit()

  await db.collection('config').doc('coefficients').set(
    { zoneStatsUpdatedAt: Timestamp.fromDate(now) },
    { merge: true },
  )
  return { count, zoneStatsCount: statsCount, buildingStatsCount }
}
