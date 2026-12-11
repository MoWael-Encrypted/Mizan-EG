import { describe, expect, it } from 'vitest'
import { createCsvAdapter } from './csvAdapter'
import { evaluateBatchQuality } from '../engine/quality'

const now = new Date('2026-12-11T00:00:00.000Z')

describe('data source adapters', () => {
  it('normalizes CSV files through the same listing pipeline', async () => {
    const csv = [
      'id,type,usage,deal,buildingType,price,currency,priceType,paymentType,area,lat,lng,observedAt,coordAccuracy,sourceName,sourceUrl,sourceTermsChecked,isSynthetic',
      'csv-1,residential,residential,sale,apartment,2600000,EGP,transaction,cash,130,30.01,31.49,2026-11-01T00:00:00.000Z,exact,CSV Test,https://example.invalid/csv,true,true',
    ].join('\n')

    const adapter = createCsvAdapter(csv)
    const raw = await adapter.fetch()
    const listings = adapter.toListings(raw)

    expect(listings).toHaveLength(1)
    expect(listings[0]?.id).toBe('csv-1')
    expect(listings[0]?.price).toBe(2_600_000)
    expect(evaluateBatchQuality(listings, { now }).acceptedCount).toBe(1)
  })
})
