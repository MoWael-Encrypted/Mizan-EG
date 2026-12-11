import { describe, expect, it } from 'vitest'
import { computeMarketQueryAnswer, parseMarketQuestionFallback } from './marketQuery'
import { computeWhatIfScenario } from './whatIf'
import type { ComparableListing, EngineConfig, SubjectProperty } from './types'

const now = new Date('2026-12-11T00:00:00.000Z')
const config: EngineConfig = {
  askingDiscount: 0.93,
  coefficients: {
    residential: {
      finishing: { semi: -0.15, finished: 0, superLuxury: 0.2 },
      metroProximity: { near: 0.08, far: 0 },
    },
  },
}

const subject: SubjectProperty = {
  type: 'residential',
  usage: 'residential',
  deal: 'sale',
  buildingType: 'apartment',
  area: 100,
  lat: 30.01,
  lng: 31.49,
  attributes: { finishing: 'finished', metroProximity: 'far' },
}

const listings: ComparableListing[] = Array.from({ length: 6 }, (_, i) => ({
  id: `l-${i}`,
  type: 'residential',
  usage: 'residential',
  deal: 'sale',
  buildingType: 'apartment',
  price: 2_000_000,
  priceType: 'transaction',
  paymentType: 'cash',
  area: 100,
  lat: 30.01 + i * 0.0005,
  lng: 31.49,
  observedAt: new Date('2026-11-15T00:00:00.000Z'),
  sourceType: 'transaction',
  sourceName: 'Demo',
  sourceUrl: 'https://example.invalid/demo',
  collectionMethod: 'synthetic',
  sourceTermsChecked: true,
  isSynthetic: true,
  coordAccuracy: 'exact',
  qualityFlags: [],
  attributes: { finishing: 'finished', metroProximity: 'far' },
}))

describe('Stage S4 market query and what-if helpers', () => {
  it('parses Arabic and English market queries into typed filters and computes deterministic answers', () => {
    const filterAr = parseMarketQuestionFallback('متوسط سعر الإيجار التجاري في التجمع الخامس')
    expect(filterAr.deal).toBe('rent')
    expect(filterAr.usage).toBe('commercial')
    expect(filterAr.zoneHint).toBe('5th-settlement')

    const answer = computeMarketQueryAnswer(
      { usage: 'residential', deal: 'sale', zoneHint: '5th-settlement', metric: 'median_price' },
      [
        { zoneId: 'new-cairo-5th-settlement-north', usage: 'residential', buildingType: 'apartment', deal: 'sale', month: '2026-10', weightedMedianPricePerUnit: 20_000, count: 10 },
        { zoneId: 'new-cairo-5th-settlement-north', usage: 'residential', buildingType: 'apartment', deal: 'sale', month: '2026-11', weightedMedianPricePerUnit: 22_000, count: 10 },
      ],
    )
    expect(answer.weightedAveragePrice).toBe(22_000)
    expect(answer.matchedRecords).toBe(20)
    expect(answer.trend12MonthPercent).toBeCloseTo(10, 2)
  })

  it('computes what-if finishing and metro proximity scenario deltas labelled as scenario, not forecast', () => {
    const scenario = computeWhatIfScenario(
      subject,
      listings,
      config,
      { finishing: 'superLuxury', metroProximity: 'near' },
      { now },
    )
    expect(scenario.isScenario).toBe(true)
    expect(scenario.isForecast).toBe(false)
    expect(scenario.originalMarketValue).toBeCloseTo(2_000_000, 0)
    expect(scenario.scenarioMarketValue).toBeCloseTo(2_000_000 * 1.2 * 1.08, 0)
    expect((scenario.marketDelta ?? 0) > 0).toBe(true)
  })
})
