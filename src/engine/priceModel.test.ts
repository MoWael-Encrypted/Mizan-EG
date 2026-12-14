import { describe, expect, it } from 'vitest'
import exported from '../../models/price-model.json'
import { isCovered, modelFeatures, predictLog, predictPrice, type PriceModelInput } from './priceModel'

const apartment: PriceModelInput = {
  deal: 'sale', type: 'residential', buildingType: 'apartment', area: 150, lat: 30.0074, lng: 31.4913,
}

describe('price model', () => {
  it('gives the same numbers in the app as in training', () => {
    expect(exported.checks.length).toBeGreaterThan(0)
    for (const check of exported.checks) {
      expect(predictLog(exported, check.features)).toBeCloseTo(check.prediction, 6)
    }
  })

  it('fills every feature the model was trained on', () => {
    expect(modelFeatures(exported, apartment)).toHaveLength(exported.features.length)
    expect(predictPrice(exported, apartment)).toBeGreaterThan(0)
  })

  it('only speaks where it has training data', () => {
    expect(isCovered(exported.coverage, apartment)).toBe(true)
    // Aswan, a hotel, and an apartment far larger than any it has seen.
    expect(isCovered(exported.coverage, { ...apartment, lat: 24.09, lng: 32.9 })).toBe(false)
    expect(isCovered(exported.coverage, { ...apartment, type: 'hotel', buildingType: 'hotel' })).toBe(false)
    expect(isCovered(exported.coverage, { ...apartment, area: 50_000 })).toBe(false)
  })
})
