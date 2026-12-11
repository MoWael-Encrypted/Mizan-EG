import type {
  ComparableListing,
  DualValuationCalculation,
  EngineConfig,
  SubjectProperty,
  UsageType,
} from './types'
import { calculateDualValuation } from './valuation'

export interface WhatIfChanges {
  finishing?: string
  usage?: UsageType
  metroProximity?: string
}

export interface WhatIfScenarioResult {
  isScenario: true
  isForecast: false
  originalMarketValue: number | null
  scenarioMarketValue: number | null
  marketDelta: number | null
  marketDeltaPercent: number | null
  originalMonthlyRent: number | null
  scenarioMonthlyRent: number | null
  rentalDelta: number | null
  rentalDeltaPercent: number | null
  scenarioCalculation: DualValuationCalculation
}

export function computeWhatIfScenario(
  subject: SubjectProperty,
  listings: ComparableListing[],
  config: EngineConfig,
  changes: WhatIfChanges,
  options: {
    now?: Date
    excludedMarketIds?: readonly string[]
    excludedRentalIds?: readonly string[]
  } = {},
): WhatIfScenarioResult {
  const now = options.now ?? new Date()
  const original = calculateDualValuation(subject, listings, config, now, {
    excludedMarketIds: options.excludedMarketIds,
    excludedRentalIds: options.excludedRentalIds,
  })

  const scenarioSubject: SubjectProperty = {
    ...subject,
    usage: changes.usage ?? subject.usage,
    attributes: {
      ...subject.attributes,
      ...(changes.finishing ? { finishing: changes.finishing } : {}),
      ...(changes.metroProximity ? { metroProximity: changes.metroProximity } : {}),
    },
  }

  const scenario = calculateDualValuation(scenarioSubject, listings, config, now, {
    excludedMarketIds: options.excludedMarketIds,
    excludedRentalIds: options.excludedRentalIds,
  })

  const origMarket =
    original.marketValue.status === 'success' ? original.marketValue.value : null
  const scenMarket =
    scenario.marketValue.status === 'success' ? scenario.marketValue.value : null
  const marketDelta =
    origMarket !== null && scenMarket !== null ? scenMarket - origMarket : null
  const marketDeltaPercent =
    marketDelta !== null && origMarket && origMarket > 0
      ? (marketDelta / origMarket) * 100
      : null

  const origRent = original.monthlyRentalValue
  const scenRent = scenario.monthlyRentalValue
  const rentalDelta = origRent !== null && scenRent !== null ? scenRent - origRent : null
  const rentalDeltaPercent =
    rentalDelta !== null && origRent && origRent > 0
      ? (rentalDelta / origRent) * 100
      : null

  return {
    isScenario: true,
    isForecast: false,
    originalMarketValue: origMarket,
    scenarioMarketValue: scenMarket,
    marketDelta,
    marketDeltaPercent,
    originalMonthlyRent: origRent,
    scenarioMonthlyRent: scenRent,
    rentalDelta,
    rentalDeltaPercent,
    scenarioCalculation: scenario,
  }
}
