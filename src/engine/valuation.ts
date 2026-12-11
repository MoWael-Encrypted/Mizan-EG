import {
  factorKeys,
  type ComparableListing,
  type DualValuationCalculation,
  type EngineConfig,
  type FactorKey,
  type SubjectProperty,
  type ValuationCalculation,
  type ValuationComparable,
  type ValuationReason,
  type ValuationResult,
  type WaterfallStep,
} from './types'

const radiusSteps = [1, 3, 10] as const
const monthMs = 30.4375 * 24 * 60 * 60 * 1000
const yearMs = 365 * 24 * 60 * 60 * 1000

export interface InstallmentTerms {
  downPayment: number
  installmentAmount: number
  installmentCount: number
  installmentFrequency: 'monthly' | 'quarterly'
}

export function calculatePresentValue(
  terms: InstallmentTerms,
  annualRate: number,
): number {
  if (
    !Number.isFinite(annualRate) ||
    annualRate < 0 ||
    !Number.isFinite(terms.downPayment) ||
    terms.downPayment < 0 ||
    !Number.isFinite(terms.installmentAmount) ||
    terms.installmentAmount <= 0 ||
    !Number.isInteger(terms.installmentCount) ||
    terms.installmentCount <= 0
  ) {
    throw new RangeError('Installment terms and annual rate must be valid non-negative values.')
  }
  const periodsPerYear = terms.installmentFrequency === 'monthly' ? 12 : 4
  const periodRate = annualRate / periodsPerYear
  let presentValue = terms.downPayment
  for (let period = 1; period <= terms.installmentCount; period += 1) {
    presentValue += terms.installmentAmount / (1 + periodRate) ** period
  }
  return presentValue
}

function subjectQuantity(subject: SubjectProperty): number {
  return subject.type === 'hotel' ? (subject.rooms ?? 0) : subject.area
}

function listingQuantity(listing: ComparableListing): number {
  return listing.type === 'hotel' ? (listing.rooms ?? 0) : listing.area
}

function comparisonUnit(subject: SubjectProperty): ValuationResult['comparisonUnit'] {
  if (subject.type === 'hotel') return 'room'
  if (subject.type === 'industrial') {
    return subject.areaBasis === 'land' ? 'm2_land' : 'm2_built'
  }
  return 'm2'
}

function haversineDistanceKm(
  first: Pick<SubjectProperty, 'lat' | 'lng'>,
  second: Pick<ComparableListing, 'lat' | 'lng'>,
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const latitudeDelta = radians(second.lat - first.lat)
  const longitudeDelta = radians(second.lng - first.lng)
  const firstLatitude = radians(first.lat)
  const secondLatitude = radians(second.lat)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDelta / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

function getFactors(
  attributes: SubjectProperty['attributes'],
  propertyType: SubjectProperty['type'],
  config: EngineConfig,
): Partial<Record<FactorKey, number>> {
  const factors: Partial<Record<FactorKey, number>> = {}
  for (const key of factorKeys) {
    const attributeValue = attributes[key]
    if (!attributeValue) continue
    const factor = config.coefficients[propertyType]?.[key]?.[attributeValue]
    if (typeof factor === 'number' && Number.isFinite(factor)) {
      if (factor <= -1) throw new RangeError(`Coefficient for ${key} must be greater than -1.`)
      factors[key] = factor
    }
  }
  return factors
}

function factorProduct(factors: Partial<Record<FactorKey, number>>): number {
  return Object.values(factors).reduce((product, factor) => product * (1 + (factor ?? 0)), 1)
}

function comparablePricePerUnit(
  listing: ComparableListing,
  config: EngineConfig,
): number | null {
  let dealPrice: number
  if (listing.paymentType === 'installment') {
    const presentValue = listingPresentValue(listing, config)
    if (presentValue === null) return null
    dealPrice = presentValue
  } else {
    dealPrice =
    listing.deal === 'rent' && listing.rentPeriod === 'yearly'
      ? listing.price / 12
      : listing.price
  }
  const adjustedPrice =
    listing.priceType === 'asking' ? dealPrice * config.askingDiscount : dealPrice
  const quantity = listingQuantity(listing)
  return quantity > 0 ? adjustedPrice / quantity : null
}

function listingPresentValue(
  listing: ComparableListing,
  config: EngineConfig,
): number | null {
  if (typeof listing.pvPrice === 'number' && listing.pvPrice > 0) {
    return listing.pvPrice
  }
  if (
    config.installmentDiscountRateAnnual === null ||
    config.installmentDiscountRateAnnual === undefined ||
    listing.downPayment === undefined ||
    listing.installmentAmount === undefined ||
    listing.installmentCount === undefined ||
    listing.installmentFrequency === undefined
  ) {
    return null
  }
  return calculatePresentValue(
    {
      downPayment: listing.downPayment,
      installmentAmount: listing.installmentAmount,
      installmentCount: listing.installmentCount,
      installmentFrequency: listing.installmentFrequency,
    },
    config.installmentDiscountRateAnnual,
  )
}

function nearestRank(values: number[], quantile: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.max(0, Math.ceil(sorted.length * quantile) - 1)
  return sorted[index] ?? 0
}

function removeOutliers(
  comparables: ValuationComparable[],
): { included: ValuationComparable[]; excludedIds: string[] } {
  if (comparables.length < 5) {
    return { included: comparables, excludedIds: [] }
  }

  const loggedPrices = comparables.map((item) =>
    Math.log(item.normalizedPricePerUnit),
  )
  const firstQuartile = nearestRank(loggedPrices, 0.25)
  const thirdQuartile = nearestRank(loggedPrices, 0.75)
  const interquartileRange = thirdQuartile - firstQuartile
  if (interquartileRange === 0) {
    return { included: comparables, excludedIds: [] }
  }

  const lowerBound = firstQuartile - 1.5 * interquartileRange
  const upperBound = thirdQuartile + 1.5 * interquartileRange
  const included = comparables.filter((item) => {
    const loggedPrice = Math.log(item.normalizedPricePerUnit)
    return loggedPrice >= lowerBound && loggedPrice <= upperBound
  })

  return included.length < 5
    ? { included: comparables, excludedIds: [] }
    : {
        included,
        excludedIds: comparables
          .filter((item) => !included.includes(item))
          .map((item) => item.id),
      }
}

function weightedQuantile(
  comparables: ValuationComparable[],
  quantile: number,
): number {
  const sorted = [...comparables].sort(
    (first, second) =>
      first.normalizedPricePerUnit -
      second.normalizedPricePerUnit,
  )
  const totalWeight = sorted.reduce((total, item) => total + item.weight, 0)
  const threshold = totalWeight * quantile
  let accumulatedWeight = 0
  for (const item of sorted) {
    accumulatedWeight += item.weight
    if (accumulatedWeight >= threshold) {
      return item.normalizedPricePerUnit
    }
  }
  return sorted.at(-1)?.normalizedPricePerUnit ?? 0
}

function boundedScore(value: number): number {
  return Math.round(Math.max(0, Math.min(100, value)))
}

function calculateModelConfidence(
  comparables: ValuationComparable[],
): number {
  const countScore = Math.min(comparables.length / 15, 1)
  const recencyScore =
    comparables.reduce(
      (total, item) => total + Math.max(0, 1 - item.ageDays / 365),
      0,
    ) / comparables.length
  const proximityScore =
    comparables.reduce(
      (total, item) => total + Math.max(0, 1 - item.distanceKm / 10),
      0,
    ) / comparables.length
  const weightQuality =
    comparables.reduce((total, item) => total + item.weight, 0) /
    comparables.length

  return boundedScore(
    countScore * 35 +
      recencyScore * 25 +
      proximityScore * 25 +
      weightQuality * 15,
  )
}

function calculateDataReliability(
  comparables: ValuationComparable[],
  config: EngineConfig,
  searchLevel: SearchScope,
  now: Date,
): number {
  const transactionShare =
    comparables.filter(
      (item) => item.sourceType === 'transaction' || item.sourceType === 'auction',
    ).length / comparables.length
  const completeShare =
    comparables.filter(
      (item) =>
        item.price > 0 &&
        item.area > 0 &&
        item.sourceName.length > 0 &&
        item.sourceUrl.length > 0,
    ).length / comparables.length
  const coordinateScores: Record<ComparableListing['coordAccuracy'], number> = {
    exact: 1,
    street: 0.85,
    district: 0.5,
    governorate: 0.2,
  }
  const coordinateAccuracy =
    comparables.reduce(
      (total, item) => total + coordinateScores[item.coordAccuracy],
      0,
    ) / comparables.length
  const zoneStatsFreshness = config.zoneStatsUpdatedAt
    ? Math.max(0, 1 - (now.getTime() - config.zoneStatsUpdatedAt.getTime()) / yearMs)
    : 0
  const unflaggedShare =
    comparables.filter((item) => item.qualityFlags.length === 0).length /
    comparables.length
  const fallbackMultiplier =
    searchLevel === 'zone' ? 0.85 : searchLevel === 'similar_zones' ? 0.7 : 1

  return boundedScore(
    (transactionShare * 30 +
      completeShare * 25 +
      coordinateAccuracy * 20 +
      zoneStatsFreshness * 15 +
      unflaggedShare * 10) *
      fallbackMultiplier,
  )
}

function createWaterfall(
  basePricePerUnit: number,
  subject: SubjectProperty,
  config: EngineConfig,
): WaterfallStep[] {
  const factors = getFactors(subject.attributes, subject.type, config)
  const steps: WaterfallStep[] = []
  let currentValue = basePricePerUnit * subjectQuantity(subject)
  steps.push({ factor: 'base', before: 0, change: currentValue, after: currentValue })

  for (const key of factorKeys) {
    const factor = factors[key] ?? 0
    if (factor === 0) continue
    const before = currentValue
    currentValue *= 1 + factor
    steps.push({ factor: key, before, change: currentValue - before, after: currentValue })
  }

  const finalStep = steps.at(-1)
  if (finalStep) {
    finalStep.change += currentValue - steps.reduce((total, step) => total + step.change, 0)
    finalStep.after = currentValue
  }
  return steps
}

type SearchScope = 'radius' | 'zone' | 'similar_zones'

function isRejectedListing(listing: ComparableListing, now: Date): boolean {
  return (
    !listing.sourceTermsChecked ||
    listing.qualityFlags.some((flag) =>
      ['duplicate', 'stale', 'incomplete', 'no_location', 'implausible', 'installment_unknown_terms'].includes(flag),
    ) ||
    listing.observedAt.getTime() < now.getTime() - 12 * monthMs
  )
}

function attributeSimilarity(
  subject: SubjectProperty,
  listing: ComparableListing,
): number {
  const scoredKeys = ['view', 'floor', 'finishing', 'condition', 'age']
  const knownKeys = scoredKeys.filter(
    (key) => subject.attributes[key] && listing.attributes[key],
  )
  if (knownKeys.length === 0) return 1
  const matches = knownKeys.filter(
    (key) => subject.attributes[key] === listing.attributes[key],
  ).length
  return 0.5 + 0.5 * (matches / knownKeys.length)
}

function selectAtScope(
  subject: SubjectProperty,
  listings: ComparableListing[],
  scope: SearchScope,
  radiusKm: number,
  now: Date,
  config: EngineConfig,
): ValuationComparable[] {
  const subjectUnits = subjectQuantity(subject)
  if (subjectUnits <= 0) return []

  return listings.flatMap((listing) => {
    if (
      listing.type !== subject.type ||
      listing.usage !== subject.usage ||
      listing.deal !== subject.deal ||
      listing.buildingType !== subject.buildingType ||
      (subject.type === 'industrial' && listing.areaBasis !== subject.areaBasis) ||
      isRejectedListing(listing, now) ||
      listing.price <= 0 ||
      listingQuantity(listing) <= 0 ||
      listingQuantity(listing) < subjectUnits * 0.7 ||
      listingQuantity(listing) > subjectUnits * 1.3 ||
      (listing.deal === 'rent' && !listing.rentPeriod)
    ) {
      return []
    }

    const distanceKm = haversineDistanceKm(subject, listing)
    if (scope === 'radius' && distanceKm > radiusKm) return []
    if (scope === 'zone' && (!subject.zoneId || listing.zoneId !== subject.zoneId)) return []
    if (
      scope === 'similar_zones' &&
      (!subject.zoneId ||
        !listing.zoneId ||
        listing.zoneId === subject.zoneId ||
        distanceKm > 25)
    ) {
      return []
    }

    const ageDays = Math.max(
      0,
      (now.getTime() - listing.observedAt.getTime()) / (24 * 60 * 60 * 1000),
    )
    const pricePerUnit = comparablePricePerUnit(listing, config)
    if (pricePerUnit === null || pricePerUnit <= 0) return []
    const normalizedPricePerUnit =
      pricePerUnit / factorProduct(getFactors(listing.attributes, listing.type, config))
    const quantitySimilarity =
      Math.min(subjectUnits, listingQuantity(listing)) /
      Math.max(subjectUnits, listingQuantity(listing))
    const sourceWeight: Record<ComparableListing['sourceType'], number> = {
      transaction: 1,
      auction: 1,
      official: 0.9,
      ad: 0.6,
      internal: 0.6,
    }
    const locationWeight =
      listing.coordAccuracy === 'district' || listing.coordAccuracy === 'governorate'
        ? 0.5
        : 1
    const fallbackWeight =
      scope === 'similar_zones' ? 0.5 : 1
    const weight =
      Math.exp(-distanceKm / 2) *
      Math.exp(-ageDays / 180) *
      quantitySimilarity *
      attributeSimilarity(subject, listing) *
      sourceWeight[listing.sourceType] *
      locationWeight *
      fallbackWeight

    if (!Number.isFinite(normalizedPricePerUnit) || weight <= 0) return []
    const fallbackFlag =
      scope === 'zone'
        ? 'zone_fallback'
        : scope === 'similar_zones'
          ? 'similar_zone_fallback'
          : null
    const qualityFlags = [...listing.qualityFlags]
    if (listing.paymentType === 'installment') {
      qualityFlags.push('installment_adjusted')
    }
    if (fallbackFlag) qualityFlags.push(fallbackFlag)
    return [{
      ...listing,
      qualityFlags,
      ...(listing.paymentType === 'installment'
        ? {
            totalContractPrice: listing.totalContractPrice ?? listing.price,
            pvPrice: listingPresentValue(listing, config) ?? undefined,
          }
        : {}),
      distanceKm,
      ageDays,
      pricePerUnit,
      normalizedPricePerUnit,
      weight,
      searchLevel: scope,
    }]
  })
}

function createSuccessResult(
  subject: SubjectProperty,
  comparables: ValuationComparable[],
  excludedOutliers: string[],
  radiusKm: 1 | 3 | 10,
  searchLevel: SearchScope,
  config: EngineConfig,
  now: Date,
): ValuationResult {
  const basePricePerUnit = weightedQuantile(comparables, 0.5)
  const subjectFactor = factorProduct(getFactors(subject.attributes, subject.type, config))
  const units = subjectQuantity(subject)
  const value = basePricePerUnit * subjectFactor * units
  const latestObservedAt = comparables.reduce(
    (latest, item) => (item.observedAt > latest ? item.observedAt : latest),
    comparables[0]?.observedAt ?? now,
  )

  return {
    status: 'success',
    value,
    low: weightedQuantile(comparables, 0.25) * subjectFactor * units,
    high: weightedQuantile(comparables, 0.75) * subjectFactor * units,
    pricePerUnit: value / units,
    basePricePerUnit,
    comparisonUnit: comparisonUnit(subject),
    modelConfidence: calculateModelConfidence(comparables),
    dataReliability: calculateDataReliability(comparables, config, searchLevel, now),
    radiusKm,
    searchLevel,
    comparables,
    excludedOutliers,
    waterfall: createWaterfall(basePricePerUnit, subject, config),
    latestObservedAt,
    sourceCount: new Set(comparables.map((item) => item.sourceName)).size,
  }
}

function createInsufficientResult(
  subject: SubjectProperty,
  listings: ComparableListing[],
  comparableCount: number,
  radiusKm: 1 | 3 | 10,
  searchLevel: SearchScope,
  now: Date,
): ValuationCalculation {
  const matchingType = listings.filter(
    (item) =>
      item.type === subject.type &&
      item.usage === subject.usage &&
      item.deal === subject.deal &&
      item.buildingType === subject.buildingType,
  )
  const reasons: ValuationReason[] = []
  if (!Number.isFinite(subject.lat) || !Number.isFinite(subject.lng)) {
    reasons.push({
      code: 'NO_LOCATION',
      messageAr: 'يلزم تحديد موقع صالح للعقار.',
      messageEn: 'A valid property location is required.',
    })
  }
  if (matchingType.length === 0) {
    reasons.push({
      code: 'TYPE_NOT_COVERED',
      messageAr: 'لا توجد بيانات تغطي هذا النوع من العقارات والاستخدام.',
      messageEn: 'No data covers this property type and usage.',
    })
  }
  const staleRecords = matchingType.filter(
    (item) =>
      item.qualityFlags.includes('stale') ||
      item.observedAt.getTime() < now.getTime() - 12 * monthMs,
  )
  if (staleRecords.length > 0) {
    const newestAgeDays = Math.min(
      ...staleRecords.map((item) =>
        Math.max(0, (now.getTime() - item.observedAt.getTime()) / 86_400_000),
      ),
    )
    reasons.push({
      code: 'STALE_DATA',
      messageAr: `أحدث سجل قديم منذ ${Math.round(newestAgeDays)} يوماً.`,
      messageEn: `The newest stale record is ${Math.round(newestAgeDays)} days old.`,
    })
  }
  reasons.push({
    code: 'FEW_COMPARABLES',
    messageAr: `تم العثور على ${comparableCount} مقارنات ضمن نطاق ${radiusKm} كم.`,
    messageEn: `${comparableCount} comparables were found within ${radiusKm} km.`,
  })
  return { status: 'insufficient_data', comparableCount, radiusKm, searchLevel, reasons }
}

export interface ValuationOptions {
  excludedIds?: readonly string[]
}

export function calculateValuation(
  subject: SubjectProperty,
  listings: ComparableListing[],
  config: EngineConfig,
  now = new Date(),
  options: ValuationOptions = {},
): ValuationCalculation {
  if (
    subjectQuantity(subject) <= 0 ||
    !Number.isFinite(subjectQuantity(subject)) ||
    config.askingDiscount <= 0 ||
    config.askingDiscount > 1
  ) {
    throw new RangeError('Comparison quantity must be positive and askingDiscount must be in (0, 1].')
  }
  if (!Number.isFinite(subject.lat) || !Number.isFinite(subject.lng)) {
    return createInsufficientResult(subject, listings, 0, 10, 'radius', now)
  }

  const excludedSet = options.excludedIds ? new Set(options.excludedIds) : null
  const activeListings = excludedSet
    ? listings.filter((listing) => !excludedSet.has(listing.id))
    : listings

  let selected: ValuationComparable[] = []
  let selectedRadius: 1 | 3 | 10 = 10
  let searchLevel: SearchScope = 'radius'
  for (const radius of radiusSteps) {
    selected = selectAtScope(subject, activeListings, 'radius', radius, now, config)
    selectedRadius = radius
    if (selected.length >= 8) break
  }

  if (selected.length < 8 && subject.zoneId) {
    const zoneComparables = selectAtScope(subject, activeListings, 'zone', 10, now, config)
    selected = zoneComparables
    searchLevel = 'zone'
    if (zoneComparables.length < 8) {
      const similarComparables = selectAtScope(
        subject,
        activeListings,
        'similar_zones',
        25,
        now,
        config,
      )
      selected = [...zoneComparables, ...similarComparables]
      searchLevel = 'similar_zones'
    }
  }

  const { included, excludedIds } = removeOutliers(selected)
  if (included.length < 5) {
    return createInsufficientResult(
      subject,
      activeListings,
      included.length,
      selectedRadius,
      searchLevel,
      now,
    )
  }
  return createSuccessResult(
    subject,
    included,
    excludedIds,
    selectedRadius,
    searchLevel,
    config,
    now,
  )
}

export function calculateDualValuation(
  subject: SubjectProperty,
  listings: ComparableListing[],
  config: EngineConfig,
  now = new Date(),
  options: {
    excludedMarketIds?: readonly string[]
    excludedRentalIds?: readonly string[]
  } = {},
): DualValuationCalculation {
  const marketValue = calculateValuation(
    { ...subject, deal: 'sale' },
    listings,
    config,
    now,
    { excludedIds: options.excludedMarketIds },
  )
  const rentalValue = calculateValuation(
    { ...subject, deal: 'rent' },
    listings,
    config,
    now,
    { excludedIds: options.excludedRentalIds },
  )
  const monthlyRentalValue =
    rentalValue.status === 'success' ? rentalValue.value : null
  const annualRentalValue =
    monthlyRentalValue === null ? null : monthlyRentalValue * 12
  const grossYield =
    marketValue.status === 'success' && annualRentalValue !== null
      ? annualRentalValue / marketValue.value
      : null
  return {
    marketValue,
    rentalValue,
    monthlyRentalValue,
    annualRentalValue,
    grossYield,
  }
}
