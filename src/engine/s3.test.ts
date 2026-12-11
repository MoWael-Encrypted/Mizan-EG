import { describe, expect, it } from 'vitest'
import { computeMarketRadar, computeZoneDataGaps } from './analytics'
import { checkOutliersBatch, evaluateStateAssetsBatch } from './batch'
import { runLeaveOneOutEvaluation } from './evaluation'
import { computePoiDistances } from './poi'
import type { ComparableListing, EngineConfig } from './types'

const now = new Date('2026-12-11T00:00:00.000Z')
const config: EngineConfig = {
  askingDiscount: 0.93,
  coefficients: {},
}

function makeListing(
  id: string,
  deal: 'sale' | 'rent',
  price: number,
  area = 120,
): ComparableListing {
  return {
    id,
    type: 'residential',
    usage: 'residential',
    deal,
    buildingType: 'apartment',
    zoneId: 'zone-1',
    price,
    priceType: 'transaction',
    paymentType: 'cash',
    ...(deal === 'rent' ? { rentPeriod: 'monthly' as const } : {}),
    area,
    lat: 30.01,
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
    attributes: {},
  }
}

describe('Stage S3 batch, analytics, evaluation, and POI helpers', () => {
  const sampleListings = [
    ...Array.from({ length: 8 }, (_, i) => makeListing(`s-${i}`, 'sale', 2_400_000 + i * 20_000)),
    ...Array.from({ length: 8 }, (_, i) => makeListing(`r-${i}`, 'rent', 20_000 + i * 200)),
  ]

  it('flags outliers over 25% and never flags insufficient_data rows', () => {
    const results = checkOutliersBatch(
      [
        {
          rowId: '1',
          label: 'Normal sale',
          type: 'residential',
          usage: 'residential',
          buildingType: 'apartment',
          area: 120,
          lat: 30.01,
          lng: 31.49,
          declaredMarketValue: 2_500_000,
        },
        {
          rowId: '2',
          label: 'Extreme outlier',
          type: 'residential',
          usage: 'residential',
          buildingType: 'apartment',
          area: 120,
          lat: 30.01,
          lng: 31.49,
          declaredMarketValue: 5_000_000,
        },
        {
          rowId: '3',
          label: 'Remote un-covered property',
          type: 'residential',
          usage: 'residential',
          buildingType: 'apartment',
          area: 120,
          lat: 24.0,
          lng: 32.8,
          declaredMarketValue: 1_000_000,
        },
      ],
      sampleListings,
      config,
      { thresholdRatio: 0.25, now },
    )

    expect(results[0]?.status).toBe('ok')
    expect(results[0]?.flagged).toBe(false)
    expect(results[1]?.status).toBe('outlier')
    expect(results[1]?.flagged).toBe(true)
    expect(results[2]?.status).toBe('insufficient_data')
    expect(results[2]?.flagged).toBe(false)
  })

  it('ranks leased state assets by annual rent gap descending', () => {
    const ranked = evaluateStateAssetsBatch(
      [
        {
          rowId: 'a1',
          label: 'Asset A (small gap)',
          type: 'residential',
          usage: 'residential',
          buildingType: 'apartment',
          area: 120,
          lat: 30.01,
          lng: 31.49,
          currentRent: 19_000,
          rentPeriod: 'monthly',
        },
        {
          rowId: 'a2',
          label: 'Asset B (large gap)',
          type: 'residential',
          usage: 'residential',
          buildingType: 'apartment',
          area: 120,
          lat: 30.01,
          lng: 31.49,
          currentRent: 6_000,
          rentPeriod: 'monthly',
        },
      ],
      sampleListings,
      config,
      now,
    )

    expect(ranked[0]?.rowId).toBe('a2')
    expect((ranked[0]?.annualGap ?? 0) > (ranked[1]?.annualGap ?? 0)).toBe(true)
  })

  it('detects market radar swings and ranks zone data gaps', () => {
    const alerts = computeMarketRadar(
      [
        { zoneId: 'z1', usage: 'residential', buildingType: 'apartment', deal: 'sale', month: '2026-10', weightedMedianPricePerUnit: 20_000, count: 10 },
        { zoneId: 'z1', usage: 'residential', buildingType: 'apartment', deal: 'sale', month: '2026-11', weightedMedianPricePerUnit: 23_000, count: 10 },
        { zoneId: 'z2', usage: 'residential', buildingType: 'apartment', deal: 'sale', month: '2026-10', weightedMedianPricePerUnit: 20_000, count: 10 },
        { zoneId: 'z2', usage: 'residential', buildingType: 'apartment', deal: 'sale', month: '2026-11', weightedMedianPricePerUnit: 20_500, count: 10 },
      ],
      10,
    )
    expect(alerts).toHaveLength(1)
    expect(alerts[0]?.zoneId).toBe('z1')
    expect(alerts[0]?.direction).toBe('up')

    const gaps = computeZoneDataGaps(
      [
        { id: 'z1', nameAr: 'منطقة 1', nameEn: 'Zone 1' },
        { id: 'z-empty', nameAr: 'منطقة فارغة', nameEn: 'Empty Zone' },
      ],
      [{ zoneId: 'z1', usage: 'residential', buildingType: 'apartment', deal: 'sale', month: '2026-12', weightedMedianPricePerUnit: 22_000, count: 40 }],
      now,
    )
    expect(gaps[0]?.zoneId).toBe('z-empty')
    expect(gaps[0]?.gapStatus).toBe('no_data')
  })

  it('runs leave-one-out evaluation reporting coverage, MdAPE, MAPE, and synthetic flag', () => {
    const report = runLeaveOneOutEvaluation(sampleListings, config, { now })
    expect(report.isSynthetic).toBe(true)
    expect(report.overall.total).toBe(16)
    expect(report.overall.coverage).toBe(1)
    expect(report.overall.mdape).not.toBeNull()
    expect(report.byTypeAndDeal).toHaveLength(2)
  })

  it('computes OSM proxy POI distances', () => {
    const poi = computePoiDistances(30.012, 31.491)
    expect(poi.source).toBe('osm_proxy')
    expect(poi.transitKm).not.toBeNull()
    expect((poi.transitKm ?? 99) < 10).toBe(true)
  })
})
