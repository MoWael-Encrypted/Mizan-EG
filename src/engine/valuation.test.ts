import { describe, expect, it } from 'vitest'
import {
  calculateDualValuation,
  calculatePresentValue,
  calculateValuation,
} from './valuation'
import type {
  ComparableListing,
  EngineConfig,
  SubjectProperty,
} from './types'

const now = new Date('2026-12-11T00:00:00.000Z')
const config: EngineConfig = {
  askingDiscount: 0.93,
  coefficients: {
    residential: {
      finishing: {
        finished: 0,
        superLuxury: 0.2,
        semi: -0.15,
      },
    },
  },
}
const subject: SubjectProperty = {
  type: 'residential',
  usage: 'residential',
  deal: 'sale',
  buildingType: 'apartment',
  area: 115,
  lat: 30,
  lng: 31,
  attributes: { finishing: 'superLuxury' },
}

function listing(
  id: string,
  price: number,
  area: number,
  finishing: string,
  distanceKm: number,
  ageDays: number,
): ComparableListing {
  return {
    id,
    type: 'residential',
    usage: 'residential',
    deal: 'sale',
    buildingType: 'apartment',
    price,
    priceType: 'transaction',
    area,
    lat: subject.lat + distanceKm / 111,
    lng: subject.lng,
    observedAt: new Date(now.getTime() - ageDays * 24 * 60 * 60 * 1000),
    sourceType: 'transaction',
    sourceName: 'Demo transaction',
    sourceUrl: 'https://example.invalid/demo',
    paymentType: 'cash',
    collectionMethod: 'synthetic',
    sourceTermsChecked: true,
    isSynthetic: true,
    coordAccuracy: 'exact',
    qualityFlags: [],
    attributes: { finishing },
  }
}

const workedExampleComparables = [
  listing('C1', 2_400_000, 120, 'finished', 0.5, 30),
  listing('C2', 2_760_000, 120, 'superLuxury', 1, 60),
  listing('C3', 1_980_000, 110, 'semi', 2, 90),
  listing('C4', 2_140_000, 105, 'finished', 1.5, 120),
  listing('C5', 2_250_000, 125, 'finished', 3, 150),
]

describe('calculateValuation', () => {
  it('matches the PRD worked example and produces an additive waterfall', () => {
    const result = calculateValuation(subject, workedExampleComparables, config, now)

    expect(result.status).toBe('success')
    if (result.status !== 'success') return

    expect(result.value).toBeCloseTo(2_760_000, 0)
    expect(result.low).toBeCloseTo(2_645_000, 0)
    expect(result.high).toBeCloseTo(2_760_000, 0)
    expect(result.basePricePerUnit).toBe(20_000)
    expect(
      result.waterfall.reduce((total, step) => total + step.change, 0),
    ).toBe(result.value)
    expect(result.modelConfidence).toBeGreaterThanOrEqual(0)
    expect(result.modelConfidence).toBeLessThanOrEqual(100)
  })

  it('returns no value with fewer than five valid comparables', () => {
    const result = calculateValuation(
      subject,
      workedExampleComparables.slice(0, 4),
      config,
      now,
    )

    expect(result).toEqual({
      status: 'insufficient_data',
      comparableCount: 4,
      radiusKm: 10,
      searchLevel: 'radius',
      reasons: expect.arrayContaining([
        expect.objectContaining({ code: 'FEW_COMPARABLES' }),
      ]),
    })
    expect('value' in result).toBe(false)
  })

  it('applies the asking discount and normalizes yearly rent to monthly', () => {
    const rentSubject: SubjectProperty = {
      ...subject,
      deal: 'rent',
      area: 100,
      attributes: {},
    }
    const annualAskingListings = Array.from({ length: 5 }, (_, index) => ({
      ...listing(`R${index}`, 120_000, 100, 'finished', 0.1, 15),
      deal: 'rent' as const,
      priceType: 'asking' as const,
      rentPeriod: 'yearly' as const,
    }))

    const result = calculateValuation(rentSubject, annualAskingListings, config, now)

    expect(result.status).toBe('success')
    if (result.status !== 'success') return
    expect(result.value).toBeCloseTo(9300, 6)
    expect(result.pricePerUnit).toBeCloseTo(93, 6)
  })

  it('calculates installment present value using end-of-period payments', () => {
    const terms = {
      downPayment: 0,
      installmentAmount: 100_000,
      installmentCount: 12,
      installmentFrequency: 'monthly' as const,
    }

    expect(calculatePresentValue(terms, 0.24)).toBeCloseTo(1_057_534, 0)
    expect(calculatePresentValue({ ...terms, downPayment: 200_000 }, 0.24)).toBeCloseTo(
      1_257_534,
      0,
    )
  })

  it('returns both estimates when one side has insufficient data', () => {
    const result = calculateDualValuation(subject, workedExampleComparables, config, now)

    expect(result.marketValue.status).toBe('success')
    expect(result.rentalValue.status).toBe('insufficient_data')
    expect(result.monthlyRentalValue).toBeNull()
    expect(result.annualRentalValue).toBeNull()
    expect(result.grossYield).toBeNull()
  })

  it('uses the homogeneous zone before searching similar zones', () => {
    const zoneSubject = { ...subject, zoneId: 'zone-a' }
    const sameZone = Array.from({ length: 8 }, (_, index) => ({
      ...listing(`zone-${index}`, 2_300_000, 115, 'finished', 12 + index, 20),
      zoneId: 'zone-a',
    }))
    const zoneResult = calculateValuation(zoneSubject, sameZone, config, now)

    expect(zoneResult.status).toBe('success')
    if (zoneResult.status !== 'success') return
    expect(zoneResult.searchLevel).toBe('zone')

    const similarZoneListings = [
      ...sameZone.slice(0, 3),
      ...Array.from({ length: 2 }, (_, index) => ({
        ...listing(`similar-${index}`, 2_300_000, 115, 'finished', 12 + index, 20),
        zoneId: 'zone-b',
      })),
    ]
    const similarResult = calculateValuation(zoneSubject, similarZoneListings, config, now)

    expect(similarResult.status).toBe('success')
    if (similarResult.status !== 'success') return
    expect(similarResult.searchLevel).toBe('similar_zones')
    expect(similarResult.comparables.filter((item) => item.zoneId === 'zone-b')).toHaveLength(2)
    expect(similarResult.comparables.filter((item) => item.zoneId === 'zone-b')[0]?.weight)
      .toBeLessThan(similarResult.comparables[0]?.weight ?? 1)
  })

  it('uses rooms rather than floor area for hotel comparisons', () => {
    const hotelSubject: SubjectProperty = {
      ...subject,
      type: 'hotel',
      usage: 'hotel',
      buildingType: 'hotel',
      area: 500,
      rooms: 50,
      attributes: {},
    }
    const hotelListings = Array.from({ length: 5 }, (_, index) => ({
      ...listing(`hotel-${index}`, 5_000_000, 500, 'finished', 0.2, 20),
      type: 'hotel' as const,
      usage: 'hotel' as const,
      buildingType: 'hotel' as const,
      rooms: 50,
    }))

    const result = calculateValuation(hotelSubject, hotelListings, config, now)

    expect(result.status).toBe('success')
    if (result.status !== 'success') return
    expect(result.comparisonUnit).toBe('room')
    expect(result.pricePerUnit).toBe(100_000)
  })

  it('expands search radius until eight comparable listings are available', () => {
    const records = [
      ...Array.from({ length: 3 }, (_, index) =>
        listing(`near-${index}`, 2_300_000, 115, 'finished', 0.4, 20),
      ),
      ...Array.from({ length: 3 }, (_, index) =>
        listing(`mid-${index}`, 2_300_000, 115, 'finished', 2, 20),
      ),
      ...Array.from({ length: 2 }, (_, index) =>
        listing(`far-${index}`, 2_300_000, 115, 'finished', 5, 20),
      ),
    ]

    const result = calculateValuation(subject, records, config, now)

    expect(result.status).toBe('success')
    if (result.status !== 'success') return
    expect(result.radiusKm).toBe(10)
    expect(result.comparables).toHaveLength(8)
  })

  it('removes implausible normalized prices with the log-IQR rule', () => {
    const prices = [18_000, 19_000, 19_500, 20_000, 20_500, 21_000, 22_000, 2_000_000]
    const records = prices.map((ppm2, index) =>
      listing(
        index === prices.length - 1 ? 'outlier' : `normal-${index}`,
        ppm2 * subject.area,
        subject.area,
        'finished',
        0.2,
        20,
      ),
    )

    const result = calculateValuation(subject, records, config, now)

    expect(result.status).toBe('success')
    if (result.status !== 'success') return
    expect(result.excludedOutliers).toEqual(['outlier'])
    expect(result.comparables).toHaveLength(7)
  })

  it('recalculates when committee excludes and restores comparables', () => {
    const withExclusions = calculateValuation(
      subject,
      [
        ...workedExampleComparables,
        listing('C6', 3_000_000, 115, 'finished', 0.3, 15),
      ],
      config,
      now,
      { excludedIds: ['C6'] },
    )
    const baseline = calculateValuation(subject, workedExampleComparables, config, now)

    expect(withExclusions.status).toBe('success')
    expect(baseline.status).toBe('success')
    if (withExclusions.status !== 'success' || baseline.status !== 'success') return
    expect(withExclusions.value).toBeCloseTo(baseline.value, 0)

    const tooFew = calculateValuation(subject, workedExampleComparables, config, now, {
      excludedIds: ['C1'],
    })
    expect(tooFew.status).toBe('insufficient_data')
  })
})
