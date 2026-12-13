import type { ComparableListing, PropertyType, UsageType } from './types'

const monthMs = 30.4375 * 24 * 60 * 60 * 1000
const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000

export type QualityFlag =
  | 'duplicate'
  | 'incomplete'
  | 'no_location'
  | 'approx_location'
  | 'stale'
  | 'implausible'
  | 'implausible_area'
  | 'implausible_rent'
  | 'installment_unknown_terms'
  | 'terms_unchecked'
  | 'personal_data'

export interface QualityEvaluation {
  accepted: boolean
  flags: QualityFlag[]
  dedupKey: string
}

export interface BatchQualitySummary {
  total: number
  acceptedCount: number
  rejectedCount: number
  flagCounts: Partial<Record<QualityFlag, number>>
  evaluations: Array<{
    listing: ComparableListing
    evaluation: QualityEvaluation
  }>
}

export function buildDedupKey(
  input: Pick<ComparableListing, 'deal' | 'type' | 'area' | 'price' | 'lat' | 'lng'>,
): string {
  const roundedLat = Number.isFinite(input.lat) ? input.lat.toFixed(4) : 'na'
  const roundedLng = Number.isFinite(input.lng) ? input.lng.toFixed(4) : 'na'
  const roundedArea = Number.isFinite(input.area) ? Math.round(input.area) : 0
  const roundedPrice = Number.isFinite(input.price) ? Math.round(input.price) : 0
  return `${input.deal}:${input.type}:${roundedLat}:${roundedLng}:${roundedArea}:${roundedPrice}`
}

export function isValidEgyptCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 22 &&
    lat <= 32 &&
    lng >= 24.5 &&
    lng <= 37
  )
}

export function coordinateWeight(coordAccuracy: ComparableListing['coordAccuracy']): number {
  return coordAccuracy === 'district' || coordAccuracy === 'governorate' ? 0.5 : 1
}

export function isDuplicateWithin30Days(current: Date, previous: Date): boolean {
  return Math.abs(current.getTime() - previous.getTime()) <= thirtyDaysMs
}

export function isOutsideThreeIqr(value: number, referenceValues: number[]): boolean {
  if (referenceValues.length < 4) return false
  const sorted = [...referenceValues].sort((a, b) => a - b)
  const percentile = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] ?? 0
  const q1 = percentile(0.25)
  const q3 = percentile(0.75)
  const iqr = q3 - q1
  return value < q1 - 3 * iqr || value > q3 + 3 * iqr
}

export function evaluateListingQuality(
  listing: Partial<ComparableListing> & {
    type?: PropertyType
    usage?: UsageType
    deal?: 'sale' | 'rent'
    buildingType?: string
    price?: number
    area?: number
    lat?: number
    lng?: number
    observedAt?: Date
    sourceTermsChecked?: boolean
  },
  options: {
    now?: Date
    seenDedupDates?: Map<string, Date>
    installmentDiscountRateAnnual?: number | null
    zonePricePerUnit?: number[]
  } = {},
): QualityEvaluation {
  const now = options.now ?? new Date()
  const flags: QualityFlag[] = []

  if (listing.sourceTermsChecked === false) {
    flags.push('terms_unchecked')
  }

  const hasCoreFields =
    Boolean(listing.type) &&
    Boolean(listing.usage) &&
    Boolean(listing.deal) &&
    Boolean(listing.buildingType) &&
    typeof listing.price === 'number' &&
    Number.isFinite(listing.price) &&
    listing.price > 0 &&
    typeof listing.area === 'number' &&
    Number.isFinite(listing.area) &&
    listing.area > 0

  if (!hasCoreFields) {
    flags.push('incomplete')
  }

  if (
    typeof listing.lat !== 'number' ||
    typeof listing.lng !== 'number' ||
    !isValidEgyptCoordinate(listing.lat, listing.lng)
  ) {
    flags.push('no_location')
  }

  if (listing.coordAccuracy === 'district' || listing.coordAccuracy === 'governorate') {
    flags.push('approx_location')
  }

  if (
    !(listing.observedAt instanceof Date) ||
    Number.isNaN(listing.observedAt.getTime()) ||
    listing.observedAt.getTime() < now.getTime() - 12 * monthMs
  ) {
    flags.push('stale')
  }

  if (typeof listing.area === 'number' && Number.isFinite(listing.area)) {
    const residentialTooSmall = listing.type === 'residential' && listing.area < 20
    const nonLandTooLarge = listing.type !== 'land' && listing.area > 10_000
    if (residentialTooSmall || nonLandTooLarge) {
      flags.push('implausible_area')
    }
  }

  if (listing.deal === 'rent') {
    if (!listing.rentPeriod) {
      flags.push('implausible_rent')
    } else if (typeof listing.price === 'number') {
      const monthlyEquivalent =
        listing.rentPeriod === 'yearly' ? listing.price / 12 : listing.price
      if (monthlyEquivalent < 1000) {
        flags.push('implausible_rent')
      }
    }
  }

  if (
    typeof listing.price === 'number' &&
    typeof listing.area === 'number' &&
    listing.area > 0 &&
    options.zonePricePerUnit &&
    isOutsideThreeIqr(listing.price / listing.area, options.zonePricePerUnit)
  ) {
    flags.push('implausible')
  }

  if (listing.paymentType === 'installment') {
    const hasPv = typeof listing.pvPrice === 'number' && listing.pvPrice > 0
    const hasTerms =
      typeof listing.downPayment === 'number' &&
      listing.downPayment >= 0 &&
      typeof listing.installmentAmount === 'number' &&
      listing.installmentAmount > 0 &&
      typeof listing.installmentCount === 'number' &&
      Number.isInteger(listing.installmentCount) &&
      listing.installmentCount > 0 &&
      Boolean(listing.installmentFrequency) &&
      typeof options.installmentDiscountRateAnnual === 'number' &&
      options.installmentDiscountRateAnnual >= 0

    if (!hasPv && !hasTerms) {
      flags.push('installment_unknown_terms')
    }
  }

  const dedupKey = buildDedupKey({
    deal: listing.deal ?? 'sale',
    type: listing.type ?? 'residential',
    area: listing.area ?? 0,
    price: listing.price ?? 0,
    lat: listing.lat ?? Number.NaN,
    lng: listing.lng ?? Number.NaN,
  })

  if (options.seenDedupDates && listing.observedAt instanceof Date) {
    const previousDate = options.seenDedupDates.get(dedupKey)
    if (
      previousDate &&
      isDuplicateWithin30Days(listing.observedAt, previousDate)
    ) {
      flags.push('duplicate')
    } else if (!previousDate) {
      options.seenDedupDates.set(dedupKey, listing.observedAt)
    }
  }

  const blockingFlags: QualityFlag[] = [
    'terms_unchecked',
    'incomplete',
    'no_location',
    'stale',
    'implausible',
    'implausible_area',
    'implausible_rent',
    'installment_unknown_terms',
    'duplicate',
  ]
  const accepted = !flags.some((flag) => blockingFlags.includes(flag))

  return { accepted, flags, dedupKey }
}

export function evaluateBatchQuality(
  listings: ComparableListing[],
  options: {
    now?: Date
    installmentDiscountRateAnnual?: number | null
  } = {},
): BatchQualitySummary {
  const seenDedupDates = new Map<string, Date>()
  const flagCounts: Partial<Record<QualityFlag, number>> = {}
  const evaluations: BatchQualitySummary['evaluations'] = []
  let acceptedCount = 0

  for (const listing of listings) {
    const evaluation = evaluateListingQuality(listing, {
      now: options.now,
      seenDedupDates,
      installmentDiscountRateAnnual: options.installmentDiscountRateAnnual,
    })
    for (const flag of evaluation.flags) {
      flagCounts[flag] = (flagCounts[flag] ?? 0) + 1
    }
    if (evaluation.accepted) {
      acceptedCount += 1
    }
    evaluations.push({ listing, evaluation })
  }

  return {
    total: listings.length,
    acceptedCount,
    rejectedCount: listings.length - acceptedCount,
    flagCounts,
    evaluations,
  }
}
