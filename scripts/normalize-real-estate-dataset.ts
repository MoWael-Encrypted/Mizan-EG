import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { Timestamp, getFirestore } from 'firebase-admin/firestore'
import { geohashForLocation } from 'geofire-common'
import { parseCsvRecords } from '../src/adapters/csvAdapter'
import type {
  BuildingType,
  ComparableListing,
  CoordinateAccuracy,
  DealType,
  PaymentType,
  PriceType,
  PropertyType,
  SourceType,
  UsageType,
} from '../src/engine/types'
import { initFirebaseAdmin, readArg, resolveProjectId } from './provision-lib'

const defaultInput = 'C:/Users/wmost/Downloads/egypt_real_estate_valuation_dataset.md'
const defaultOutput = 'data/real-estate-import'
const hardFlags = new Set([
  'down_payment_listed_as_price',
  'unclear_area',
  'suspicious_price',
  'statistical_outlier_ppm2',
  'daily_rent_unit',
  'category_mismatch',
])

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function flags(value: unknown): string[] {
  return text(value).split('|').map((flag) => flag.trim()).filter(Boolean)
}

function parseAttributes(value: unknown): Record<string, string> {
  if (!text(value)) return {}
  try {
    const parsed = JSON.parse(text(value)) as Record<string, unknown>
    return Object.fromEntries(
      Object.entries(parsed).map(([key, item]) => [
        key,
        typeof item === 'string' ? item : JSON.stringify(item),
      ]),
    )
  } catch {
    return { rawAttributes: text(value) }
  }
}

function mapType(rawType: string, usage: string): PropertyType {
  if (rawType === 'land') return 'land'
  if (rawType === 'warehouse') return 'industrial'
  if (rawType === 'office' || rawType === 'clinic') return 'administrative'
  if (rawType === 'retail' || rawType === 'commercial_building') return 'commercial'
  if (rawType === 'hotel_apartment') return 'hotel'
  if (usage.includes('industrial')) return 'industrial'
  if (usage.includes('medical') || usage.includes('administrative')) return 'administrative'
  if (usage.includes('commercial')) return 'commercial'
  return 'residential'
}

function mapUsage(rawUsage: string, type: PropertyType): UsageType {
  if (rawUsage.includes('industrial')) return 'industrial'
  if (rawUsage.includes('hotel') || rawUsage === 'hospitality') return 'hotel'
  if (rawUsage.includes('medical') || rawUsage.includes('administrative')) return 'administrative'
  if (rawUsage.includes('commercial')) return 'commercial'
  if (rawUsage.includes('residential')) return 'residential'
  return type === 'land' ? 'mixed' : type
}

function mapBuildingType(rawType: string, propertyType: PropertyType): BuildingType {
  if (rawType.includes('warehouse')) return 'warehouse'
  if (rawType.includes('land')) return 'vacantLand'
  if (rawType.includes('office') || rawType.includes('clinic') || rawType.includes('mall') || rawType.includes('commercial')) return 'officeBuilding'
  if (rawType.includes('retail')) return 'retailUnit'
  if (rawType.includes('duplex')) return 'duplex'
  if (rawType.includes('townhouse')) return 'townhouse'
  if (rawType.includes('twinhouse')) return 'townhouse'
  if (rawType.includes('villa') || rawType === 'ivilla') return 'villa'
  if (rawType.includes('hotel') || propertyType === 'hotel') return 'hotel'
  return 'apartment'
}

function mapSourceType(raw: string): SourceType {
  return raw.includes('official') ? 'official' : 'ad'
}

function mapPriceType(raw: string): PriceType {
  if (raw === 'official') return 'official'
  if (raw === 'transaction') return 'transaction'
  if (raw === 'auction') return 'auction'
  return 'asking'
}

function mapCoordAccuracy(raw: string): CoordinateAccuracy {
  if (raw === 'exact') return 'exact'
  if (raw === 'district') return 'district'
  if (raw === 'governorate') return 'governorate'
  return 'street'
}

function normalizeRecord(raw: Record<string, unknown>): ComparableListing | null {
  const rawType = text(raw.type).toLowerCase()
  const rawUsage = text(raw.usage).toLowerCase()
  const propertyType = mapType(rawType, rawUsage)
  const deal = text(raw.deal).toLowerCase() as DealType
  const rentPeriod = text(raw.rentPeriod).toLowerCase()
  const area = Number(raw.area)
  const price = Number(raw.price)
  const lat = Number(raw.latitude)
  const lng = Number(raw.longitude)
  if (!text(raw.id) || !['sale', 'rent'].includes(deal) || !Number.isFinite(area) || area <= 0 || !Number.isFinite(price) || price <= 0) return null
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (deal === 'rent' && !['monthly', 'yearly'].includes(rentPeriod))) return null

  const qualityFlags = flags(raw.qualityFlags)
  const rawRooms = Number(raw.rooms)
  const paymentType = text(raw.paymentType).toLowerCase() === 'installment' ? 'installment' : 'cash'
  const attributes = parseAttributes(raw.attributes)
  const rawFinishing = attributes.finishing
  const rawView = attributes.view
  const rawFloor = attributes.floor
  const rawAge = attributes.age
  const rawCondition = attributes.condition
  if (rawFinishing) attributes.finishing = rawFinishing
  if (rawView) attributes.view = rawView
  if (rawFloor) attributes.floor = rawFloor
  if (rawAge) attributes.age = rawAge
  if (rawCondition) attributes.condition = rawCondition

  return {
    id: text(raw.id),
    type: propertyType,
    usage: mapUsage(rawUsage, propertyType),
    deal,
    buildingType: mapBuildingType(rawType, propertyType),
    price,
    priceType: mapPriceType(text(raw.priceType).toLowerCase()),
    ...(rentPeriod ? { rentPeriod: rentPeriod as 'monthly' | 'yearly' } : {}),
    paymentType: paymentType as PaymentType,
    area,
    ...(Number.isInteger(rawRooms) && rawRooms > 0 ? { rooms: rawRooms } : {}),
    ...(text(raw.areaBasis) === 'land' || text(raw.areaBasis) === 'built' ? { areaBasis: text(raw.areaBasis) as 'land' | 'built' } : {}),
    lat,
    lng,
    observedAt: new Date(text(raw.observedAt)),
    sourceType: mapSourceType(text(raw.sourceType)),
    sourceName: text(raw.sourceName),
    sourceUrl: text(raw.sourceUrl),
    collectionMethod: 'manual',
    sourceTermsChecked: text(raw.sourceTermsChecked).toLowerCase() === 'true',
    isSynthetic: false,
    coordAccuracy: mapCoordAccuracy(text(raw.coordAccuracy)),
    qualityFlags,
    attributes,
  }
}

function csvCell(value: unknown): string {
  const raw = value instanceof Date ? value.toISOString() : typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')
  return /[",\n]/.test(raw) ? `"${raw.replaceAll('"', '""')}"` : raw
}

function toCsv(listings: ComparableListing[]): string {
  const headers = ['id', 'type', 'usage', 'deal', 'buildingType', 'price', 'currency', 'priceType', 'rentPeriod', 'paymentType', 'area', 'rooms', 'areaBasis', 'lat', 'lng', 'observedAt', 'sourceType', 'sourceName', 'sourceUrl', 'collectionMethod', 'sourceTermsChecked', 'isSynthetic', 'coordAccuracy', 'qualityFlags', 'attributes']
  const rows = listings.map((listing) => [
    listing.id, listing.type, listing.usage, listing.deal, listing.buildingType, listing.price, 'EGP', listing.priceType, listing.rentPeriod, listing.paymentType, listing.area, listing.rooms, listing.areaBasis, listing.lat, listing.lng, listing.observedAt, listing.sourceType, listing.sourceName, listing.sourceUrl, listing.collectionMethod, listing.sourceTermsChecked, listing.isSynthetic, listing.coordAccuracy, listing.qualityFlags.join('|'), listing.attributes,
  ].map(csvCell).join(','))
  return `${headers.join(',')}\n${rows.join('\n')}\n`
}

async function importToFirestore(listings: ComparableListing[], projectId: string, serviceAccountPath?: string): Promise<void> {
  initFirebaseAdmin(projectId, serviceAccountPath)
  const db = getFirestore()
  let batch = db.batch()
  let writes = 0
  for (const listing of listings) {
    const ref = db.collection('listings').doc(listing.id)
    batch.set(ref, {
      ...listing,
      observedAt: Timestamp.fromDate(listing.observedAt),
      currency: 'EGP',
      areaUnit: 'm2',
      status: 'available',
      geohash: geohashForLocation([listing.lat, listing.lng]),
      importedFrom: 'egypt_real_estate_valuation_dataset.md',
      importedAt: new Date(),
    })
    writes += 1
    if (writes === 350) {
      await batch.commit()
      batch = db.batch()
      writes = 0
    }
  }
  if (writes > 0) await batch.commit()
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const input = readArg(argv, '--input') ?? defaultInput
  const outputDir = readArg(argv, '--output') ?? defaultOutput
  const shouldImport = argv.includes('--import')
  const projectId = resolveProjectId(argv)
  const serviceAccountPath = readArg(argv, '--service-account')?.trim()
  const records = parseCsvRecords(await readFile(input, 'utf8'))
  const normalized: ComparableListing[] = []
  const rejected: Array<{ id: string; reason: string; flags: string[] }> = []
  for (const raw of records) {
    const id = text(raw.id)
    const recordFlags = flags(raw.qualityFlags)
    if (recordFlags.some((flag) => hardFlags.has(flag))) {
      rejected.push({ id, reason: 'hard quality flag', flags: recordFlags })
      continue
    }
    const listing = normalizeRecord(raw)
    if (!listing || !listing.sourceTermsChecked) {
      rejected.push({ id, reason: 'invalid schema or source terms not confirmed', flags: recordFlags })
      continue
    }
    normalized.push(listing)
  }

  await mkdir(outputDir, { recursive: true })
  await writeFile(`${outputDir}/listings.csv`, toCsv(normalized), 'utf8')
  await writeFile(`${outputDir}/listings.json`, JSON.stringify(normalized, null, 2), 'utf8')
  await writeFile(`${outputDir}/rejected.json`, JSON.stringify(rejected, null, 2), 'utf8')
  await writeFile(`${outputDir}/report.json`, JSON.stringify({ input, total: records.length, accepted: normalized.length, rejected: rejected.length, hardFlags: [...hardFlags] }, null, 2), 'utf8')

  if (shouldImport) {
    await importToFirestore(normalized, projectId, serviceAccountPath)
    console.log(`Imported ${normalized.length} listings into Firestore project "${projectId}".`)
  } else {
    console.log(`Normalized ${normalized.length} listings; rejected ${rejected.length}.`)
    console.log(`Dry run only. Review ${outputDir}/report.json before using --import.`)
  }
}

void main().catch((error: unknown) => {
  console.error('Dataset normalization failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
