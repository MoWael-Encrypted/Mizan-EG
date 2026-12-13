import { describe, expect, it } from 'vitest'
import { aggregateBuildingStats, filterPublishableBuildings } from './buildingStats'
import {
  coordinateWeight,
  evaluateBatchQuality,
  evaluateListingQuality,
  isDuplicateWithin30Days,
  isOutsideThreeIqr,
} from './quality'
import type { ComparableListing } from './types'

const now = new Date('2026-12-11T00:00:00.000Z')

function makeListing(overrides: Partial<ComparableListing> = {}): ComparableListing {
  return {
    id: 'l-1',
    type: 'residential',
    usage: 'residential',
    deal: 'sale',
    buildingType: 'apartment',
    zoneId: 'new-cairo-5th-settlement-north',
    buildingKey: 'bldg-01',
    price: 2_400_000,
    priceType: 'transaction',
    paymentType: 'cash',
    area: 120,
    lat: 30.01,
    lng: 31.49,
    observedAt: new Date('2026-11-15T00:00:00.000Z'),
    sourceType: 'transaction',
    sourceName: 'Demo Source',
    sourceUrl: 'https://example.invalid/source',
    collectionMethod: 'synthetic',
    sourceTermsChecked: true,
    isSynthetic: true,
    coordAccuracy: 'exact',
    qualityFlags: [],
    attributes: {},
    ...overrides,
  }
}

describe('data quality rules', () => {
  it('flags unchecked terms, stale records, implausible areas, and duplicates', () => {
    const valid = makeListing({ id: 'a' })
    const duplicate = makeListing({ id: 'b' })
    const unchecked = makeListing({ id: 'c', sourceTermsChecked: false, price: 2_500_000 })
    const stale = makeListing({
      id: 'd',
      price: 2_600_000,
      observedAt: new Date('2024-01-01T00:00:00.000Z'),
    })
    const tiny = makeListing({ id: 'e', price: 2_700_000, area: 12 })

    const summary = evaluateBatchQuality([valid, duplicate, unchecked, stale, tiny], { now })

    expect(summary.total).toBe(5)
    expect(summary.acceptedCount).toBe(1)
    expect(summary.rejectedCount).toBe(4)
    expect(summary.flagCounts.duplicate).toBe(1)
    expect(summary.flagCounts.terms_unchecked).toBe(1)
    expect(summary.flagCounts.stale).toBe(1)
    expect(summary.flagCounts.implausible_area).toBe(1)
  })

  it('keeps approximate coordinates with approx_location flag', () => {
    const evaluation = evaluateListingQuality(
      makeListing({ coordAccuracy: 'district' }),
      { now },
    )
    expect(evaluation.accepted).toBe(true)
    expect(evaluation.flags).toContain('approx_location')
    expect(coordinateWeight('district')).toBe(0.5)
  })

  it('flags incomplete records', () => expect(evaluateListingQuality(makeListing({ area: 0 }), { now }).flags).toContain('incomplete'))
  it('flags missing locations', () => expect(evaluateListingQuality(makeListing({ lat: 40 }), { now }).flags).toContain('no_location'))
  it('flags stale records after twelve months', () => expect(evaluateListingQuality(makeListing({ observedAt: new Date('2024-01-01') }), { now }).flags).toContain('stale'))
  it('flags rent without a period and implausibly low rent', () => {
    expect(evaluateListingQuality(makeListing({ deal: 'rent', rentPeriod: undefined }), { now }).flags).toContain('implausible_rent')
    expect(evaluateListingQuality(makeListing({ deal: 'rent', rentPeriod: 'monthly', price: 500 }), { now }).flags).toContain('implausible_rent')
  })
  it('flags price per square metre outside three IQRs for the zone', () => {
    expect(evaluateListingQuality(makeListing({ price: 4_000_000 }), { now, zonePricePerUnit: [18_000, 19_000, 19_500, 20_000, 20_500, 21_000, 22_000] }).flags).toContain('implausible')
    expect(isOutsideThreeIqr(20_000, [18_000, 19_000, 19_500, 20_000, 20_500, 21_000, 22_000])).toBe(false)
  })
  it('defines the duplicate window as thirty days', () => {
    expect(isDuplicateWithin30Days(new Date('2026-01-31'), new Date('2026-01-01'))).toBe(true)
    expect(isDuplicateWithin30Days(new Date('2026-02-01'), new Date('2026-01-01'))).toBe(false)
  })
})

describe('building stats aggregation', () => {
  it('publishes only buildings with at least three valid records', () => {
    const listings: ComparableListing[] = [
      makeListing({ id: 'b1-1', buildingKey: 'b1', price: 2_400_000 }),
      makeListing({ id: 'b1-2', buildingKey: 'b1', price: 2_500_000 }),
      makeListing({ id: 'b1-3', buildingKey: 'b1', price: 2_600_000 }),
      makeListing({ id: 'b2-1', buildingKey: 'b2', price: 2_400_000 }),
      makeListing({ id: 'b2-2', buildingKey: 'b2', price: 2_500_000 }),
    ]

    const published = aggregateBuildingStats(listings, { now })
    expect(published).toHaveLength(1)
    expect(published[0]?.buildingKey).toBe('b1')
    expect(published[0]?.count).toBe(3)

    expect(
      filterPublishableBuildings([{ count: 2 }, { count: 3 }, { count: 5 }]),
    ).toHaveLength(2)
  })
})
