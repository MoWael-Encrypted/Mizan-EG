import type { BuildingType, ComparableListing, DealType, UsageType } from './types'
import { evaluateListingQuality } from './quality'

export const MIN_BUILDING_STAT_RECORDS = 3

export interface BuildingStatRecord {
  id: string
  buildingKey: string
  zoneId: string
  usage: UsageType
  buildingType: BuildingType
  deal: DealType
  month: string
  weightedMedianPricePerUnit: number
  method: 'weighted_median'
  count: number
  lat: number
  lng: number
  isSynthetic: boolean
}

export interface ZoneStatRecord {
  id: string
  zoneId: string
  usage: UsageType
  buildingType: BuildingType
  deal: DealType
  month: string
  weightedMedianPricePerUnit: number
  method: 'weighted_median'
  count: number
  isSynthetic: boolean
}

function weightedMedian(records: Array<{ value: number; weight: number }>): number {
  const sorted = [...records].sort((first, second) => first.value - second.value)
  const totalWeight = sorted.reduce((total, record) => total + record.weight, 0)
  if (totalWeight <= 0) return sorted[0]?.value ?? 0
  let accumulated = 0
  for (const record of sorted) {
    accumulated += record.weight
    if (accumulated >= totalWeight / 2) return record.value
  }
  return sorted.at(-1)?.value ?? 0
}

export function filterPublishableBuildings<T extends { count: number }>(
  records: T[],
  minValidRecords = MIN_BUILDING_STAT_RECORDS,
): T[] {
  return records.filter((record) => record.count >= minValidRecords)
}

export function aggregateBuildingStats(
  listings: ComparableListing[],
  options: {
    now?: Date
    askingDiscount?: number
    minValidRecords?: number
  } = {},
): BuildingStatRecord[] {
  const now = options.now ?? new Date()
  const askingDiscount = options.askingDiscount ?? 0.93
  const minValidRecords = options.minValidRecords ?? MIN_BUILDING_STAT_RECORDS
  const seenDedupDates = new Map<string, Date>()

  const buckets = new Map<
    string,
    {
      buildingKey: string
      zoneId: string
      usage: UsageType
      buildingType: BuildingType
      deal: DealType
      month: string
      records: Array<{ value: number; weight: number }>
      latSum: number
      lngSum: number
      isSynthetic: boolean
    }
  >()

  for (const listing of listings) {
    if (!listing.buildingKey || !listing.zoneId) continue
    const quality = evaluateListingQuality(listing, { now, seenDedupDates })
    if (!quality.accepted) continue

    const units = listing.type === 'hotel' ? (listing.rooms ?? 0) : listing.area
    if (units <= 0) continue

    const rawPrice =
      listing.deal === 'rent' && listing.rentPeriod === 'yearly'
        ? listing.price / 12
        : listing.paymentType === 'installment'
          ? (listing.pvPrice ?? 0)
          : listing.price
    if (rawPrice <= 0) continue

    const effectivePrice = listing.priceType === 'asking' ? rawPrice * askingDiscount : rawPrice
    const pricePerUnit = effectivePrice / units
    const ageDays = Math.max(0, (now.getTime() - listing.observedAt.getTime()) / 86_400_000)
    const sourceWeight =
      listing.sourceType === 'transaction' || listing.sourceType === 'auction'
        ? 1
        : listing.sourceType === 'official'
          ? 0.9
          : 0.6
    const weight = Math.exp(-ageDays / 180) * sourceWeight

    const month = `${listing.observedAt.getFullYear()}-${String(listing.observedAt.getMonth() + 1).padStart(2, '0')}`
    const id = `${listing.buildingKey}_${listing.usage}_${listing.deal}_${month}`
    const existing = buckets.get(id) ?? {
      buildingKey: listing.buildingKey,
      zoneId: listing.zoneId,
      usage: listing.usage,
      buildingType: listing.buildingType,
      deal: listing.deal,
      month,
      records: [],
      latSum: 0,
      lngSum: 0,
      isSynthetic: listing.isSynthetic,
    }
    existing.records.push({ value: pricePerUnit, weight })
    existing.latSum += listing.lat
    existing.lngSum += listing.lng
    existing.isSynthetic = existing.isSynthetic || listing.isSynthetic
    buckets.set(id, existing)
  }

  const results: BuildingStatRecord[] = []
  for (const [id, bucket] of buckets) {
    const count = bucket.records.length
    if (count < minValidRecords) continue
    results.push({
      id,
      buildingKey: bucket.buildingKey,
      zoneId: bucket.zoneId,
      usage: bucket.usage,
      buildingType: bucket.buildingType,
      deal: bucket.deal,
      month: bucket.month,
      weightedMedianPricePerUnit: weightedMedian(bucket.records),
      method: 'weighted_median',
      count,
      lat: bucket.latSum / count,
      lng: bucket.lngSum / count,
      isSynthetic: bucket.isSynthetic,
    })
  }

  return results
}

export function aggregateZoneStats(
  listings: ComparableListing[],
  options: { now?: Date; askingDiscount?: number } = {},
): ZoneStatRecord[] {
  const now = options.now ?? new Date()
  const askingDiscount = options.askingDiscount ?? 0.93
  const seenDedupDates = new Map<string, Date>()
  const buckets = new Map<string, {
    zoneId: string
    usage: UsageType
    buildingType: BuildingType
    deal: DealType
    month: string
    records: Array<{ value: number; weight: number }>
    isSynthetic: boolean
  }>()

  for (const listing of listings) {
    if (!listing.zoneId) continue
    const quality = evaluateListingQuality(listing, { now, seenDedupDates })
    if (!quality.accepted) continue
    const units = listing.type === 'hotel' ? (listing.rooms ?? 0) : listing.area
    if (units <= 0) continue
    const rawPrice =
      listing.deal === 'rent' && listing.rentPeriod === 'yearly'
        ? listing.price / 12
        : listing.paymentType === 'installment'
          ? (listing.pvPrice ?? 0)
          : listing.price
    if (rawPrice <= 0) continue
    const effectivePrice = listing.priceType === 'asking' ? rawPrice * askingDiscount : rawPrice
    const ageDays = Math.max(0, (now.getTime() - listing.observedAt.getTime()) / 86_400_000)
    const sourceWeight = listing.sourceType === 'transaction' || listing.sourceType === 'auction'
      ? 1
      : listing.sourceType === 'official' ? 0.9 : 0.6
    const month = `${listing.observedAt.getFullYear()}-${String(listing.observedAt.getMonth() + 1).padStart(2, '0')}`
    const id = `${listing.zoneId}_${listing.usage}_${listing.buildingType}_${listing.deal}_${month}`
    const existing = buckets.get(id) ?? {
      zoneId: listing.zoneId,
      usage: listing.usage,
      buildingType: listing.buildingType,
      deal: listing.deal,
      month,
      records: [],
      isSynthetic: listing.isSynthetic,
    }
    existing.records.push({
      value: effectivePrice / units,
      weight: Math.exp(-ageDays / 180) * sourceWeight,
    })
    existing.isSynthetic = existing.isSynthetic || listing.isSynthetic
    buckets.set(id, existing)
  }

  return [...buckets.entries()].map(([id, bucket]) => ({
    id,
    zoneId: bucket.zoneId,
    usage: bucket.usage,
    buildingType: bucket.buildingType,
    deal: bucket.deal,
    month: bucket.month,
    weightedMedianPricePerUnit: weightedMedian(bucket.records),
    method: 'weighted_median',
    count: bucket.records.length,
    isSynthetic: bucket.isSynthetic,
  }))
}
