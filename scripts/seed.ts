import { getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { geohashForLocation } from 'geofire-common'
import type { PropertyType, UsageType } from '../src/engine/types'

const projectId = process.env.GCLOUD_PROJECT || 'demo-mizan'
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
const firestoreEmulatorHost = process.env.FIRESTORE_EMULATOR_HOST
const demoPassword = process.env.VITE_DEMO_PASSWORD || 'MizanDemo!2026'

if (!projectId.startsWith('demo-') || !authEmulatorHost || !firestoreEmulatorHost) {
  throw new Error('Seed data is restricted to the Firebase Auth and Firestore emulators.')
}

if (getApps().length === 0) {
  initializeApp({ projectId })
}

const auth = getAuth()
const db = getFirestore()
const entity = 'Demo Authority'
const demoUsers = [
  { role: 'officer', email: 'demo.officer@example.com', name: 'Demo Officer' },
  { role: 'expert', email: 'demo.expert@example.com', name: 'Demo Expert' },
  { role: 'admin', email: 'demo.admin@example.com', name: 'Demo Administrator' },
] as const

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
const regions = [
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

async function ensureDemoUsers(): Promise<void> {
  for (const demoUser of demoUsers) {
    let user
    try {
      user = await auth.getUserByEmail(demoUser.email)
    } catch (error) {
      if (
        typeof error !== 'object' ||
        error === null ||
        !('code' in error) ||
        error.code !== 'auth/user-not-found'
      ) {
        throw error
      }
      user = await auth.createUser({
        email: demoUser.email,
        password: demoPassword,
        displayName: demoUser.name,
        emailVerified: true,
      })
    }

    await auth.updateUser(user.uid, {
      password: demoPassword,
      displayName: demoUser.name,
      emailVerified: true,
    })
    await auth.setCustomUserClaims(user.uid, { role: demoUser.role, entity })
    await db.collection('users').doc(user.uid).set(
      { name: demoUser.name, entity },
      { merge: true },
    )
  }
}

async function seedZones(): Promise<void> {
  const batch = db.batch()
  for (const region of regions) {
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

async function seedListings(): Promise<{ count: number; zoneStatsCount: number }> {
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
  let batch = db.batch()
  let batchWrites = 0

  for (const region of regions) {
    for (let index = 0; index < region.count; index += 1) {
      const propertyType = propertyTypes[index % propertyTypes.length]
      const typeCycle = Math.floor(index / propertyTypes.length)
      const zoneDirection = typeCycle % 2 === 0 ? 'north' : 'south'
      const zoneId = `${region.id}-${zoneDirection}`
      const usage = usageByType[propertyType]
      const deal = Math.floor(typeCycle / 2) % 2 === 0 ? 'sale' : 'rent'
      const buildingCluster = Math.floor(typeCycle / 6)
      const buildingTypeOptions = buildingTypesByProperty[propertyType]
      const buildingType =
        buildingTypeOptions[buildingCluster % buildingTypeOptions.length] ?? buildingTypeOptions[0]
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
      const monthOffset = typeCycle % 12
      const observedAt = new Date(
        startOfMonth.getFullYear(),
        startOfMonth.getMonth() - monthOffset,
        1 + Math.floor(random() * 27),
      )
      const latOffset = 0.001 + (buildingCluster % 50) * 0.00025 + random() * 0.0001
      const lat = region.lat + (zoneDirection === 'north' ? latOffset : -latOffset)
      const lng = region.lng - 0.016 + ((buildingCluster * 7) % 100) * 0.0003 + random() * 0.0001
      const listingId = `${region.id}-${String(index + 1).padStart(3, '0')}`
      const listingRef = db.collection('listings').doc(listingId)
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
      stats.records.push({
        value: ((priceType === 'asking' ? price * 0.93 : price) / (rooms ?? area)),
        weight: Math.exp(-ageDays / 180) * sourceWeight,
      })
      zonePrices.set(statsKey, stats)

      batch.set(listingRef, {
        type: propertyType,
        usage,
        deal,
        buildingType,
        buildingKey: `${zoneId}-${propertyType}-${String(buildingCluster).padStart(2, '0')}`,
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
  await db.collection('config').doc('coefficients').set(
    { zoneStatsUpdatedAt: Timestamp.fromDate(now) },
    { merge: true },
  )
  return { count, zoneStatsCount: statsCount }
}

async function main(): Promise<void> {
  await ensureDemoUsers()
  await seedZones()
  const { count: listingCount, zoneStatsCount } = await seedListings()
  console.log(`Seeded ${listingCount} synthetic listings and ${zoneStatsCount} zone statistics in ${regions.length * 2} demo zones.`)
  console.log(`Demo users use the local-only password: ${demoPassword}`)
}

void main().catch((error: unknown) => {
  console.error('Firebase emulator seed failed.', error)
  process.exitCode = 1
})
