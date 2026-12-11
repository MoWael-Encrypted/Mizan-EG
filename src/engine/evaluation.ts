import type {
  ComparableListing,
  DealType,
  EngineConfig,
  PropertyType,
  SubjectProperty,
} from './types'
import { calculatePresentValue, calculateValuation } from './valuation'

export interface EvaluationBucketMetrics {
  propertyType: PropertyType | 'all'
  deal: DealType | 'all'
  total: number
  evaluated: number
  insufficientData: number
  coverage: number
  mdape: number | null
  mape: number | null
  within10: number | null
  within20: number | null
}

export interface LeaveOneOutEvaluationReport {
  isSynthetic: boolean
  overall: EvaluationBucketMetrics
  byTypeAndDeal: EvaluationBucketMetrics[]
  sampleCount: number
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[mid] ?? null
  const a = sorted[mid - 1]
  const b = sorted[mid]
  return a !== undefined && b !== undefined ? (a + b) / 2 : null
}

function actualComparableCashPrice(
  listing: ComparableListing,
  config: EngineConfig,
): number | null {
  let basePrice = listing.price
  if (listing.paymentType === 'installment') {
    if (typeof listing.pvPrice === 'number' && listing.pvPrice > 0) {
      basePrice = listing.pvPrice
    } else if (
      typeof config.installmentDiscountRateAnnual === 'number' &&
      listing.downPayment !== undefined &&
      listing.installmentAmount !== undefined &&
      listing.installmentCount !== undefined &&
      listing.installmentFrequency !== undefined
    ) {
      basePrice = calculatePresentValue(
        {
          downPayment: listing.downPayment,
          installmentAmount: listing.installmentAmount,
          installmentCount: listing.installmentCount,
          installmentFrequency: listing.installmentFrequency,
        },
        config.installmentDiscountRateAnnual,
      )
    } else {
      return null
    }
  } else if (listing.deal === 'rent' && listing.rentPeriod === 'yearly') {
    basePrice = listing.price / 12
  }
  return listing.priceType === 'asking' ? basePrice * config.askingDiscount : basePrice
}

function summarizeBucket(
  propertyType: PropertyType | 'all',
  deal: DealType | 'all',
  total: number,
  errors: number[],
): EvaluationBucketMetrics {
  const evaluated = errors.length
  const insufficientData = total - evaluated
  const coverage = total > 0 ? evaluated / total : 0
  if (evaluated === 0) {
    return {
      propertyType,
      deal,
      total,
      evaluated,
      insufficientData,
      coverage,
      mdape: null,
      mape: null,
      within10: null,
      within20: null,
    }
  }
  const mdape = median(errors)
  const mape = errors.reduce((sum, err) => sum + err, 0) / evaluated
  const within10 = errors.filter((err) => err <= 0.1).length / evaluated
  const within20 = errors.filter((err) => err <= 0.2).length / evaluated
  return {
    propertyType,
    deal,
    total,
    evaluated,
    insufficientData,
    coverage,
    mdape,
    mape,
    within10,
    within20,
  }
}

export function runLeaveOneOutEvaluation(
  listings: ComparableListing[],
  config: EngineConfig,
  options: { now?: Date; maxSamples?: number } = {},
): LeaveOneOutEvaluationReport {
  const now = options.now ?? new Date()
  const maxSamples = options.maxSamples ?? listings.length
  const step =
    listings.length > maxSamples && maxSamples > 0
      ? Math.max(1, Math.floor(listings.length / maxSamples))
      : 1

  const sampled =
    step === 1
      ? listings
      : listings.filter((_, index) => index % step === 0).slice(0, maxSamples)

  const bucketStats = new Map<
    string,
    { propertyType: PropertyType; deal: DealType; total: number; errors: number[] }
  >()
  const allErrors: number[] = []
  let totalChecked = 0
  let isSynthetic = false

  for (const target of sampled) {
    if (target.isSynthetic) isSynthetic = true
    const actualPrice = actualComparableCashPrice(target, config)
    if (actualPrice === null || actualPrice <= 0) continue

    totalChecked += 1
    const key = `${target.type}|${target.deal}`
    const bucket = bucketStats.get(key) ?? {
      propertyType: target.type,
      deal: target.deal,
      total: 0,
      errors: [],
    }
    bucket.total += 1

    const subject: SubjectProperty = {
      type: target.type,
      usage: target.usage,
      deal: target.deal,
      buildingType: target.buildingType,
      zoneId: target.zoneId,
      area: target.area,
      rooms: target.rooms,
      areaBasis: target.areaBasis,
      lat: target.lat,
      lng: target.lng,
      attributes: target.attributes,
    }

    const result = calculateValuation(subject, listings, config, now, {
      excludedIds: [target.id],
    })

    if (result.status === 'success') {
      const ape = Math.abs(result.value - actualPrice) / actualPrice
      bucket.errors.push(ape)
      allErrors.push(ape)
    }

    bucketStats.set(key, bucket)
  }

  const byTypeAndDeal = [...bucketStats.values()]
    .sort((a, b) =>
      a.propertyType === b.propertyType
        ? a.deal.localeCompare(b.deal)
        : a.propertyType.localeCompare(b.propertyType),
    )
    .map((bucket) =>
      summarizeBucket(bucket.propertyType, bucket.deal, bucket.total, bucket.errors),
    )

  return {
    isSynthetic,
    overall: summarizeBucket('all', 'all', totalChecked, allErrors),
    byTypeAndDeal,
    sampleCount: totalChecked,
  }
}
