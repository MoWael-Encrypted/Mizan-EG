import { describe, expect, it } from 'vitest'
import {
  SlidingWindowRateLimiter,
  handleV1Request,
  hashApiKey,
  type ApiDataStore,
} from './v1Handler'
import type { ComparableListing } from '../engine/types'

const now = new Date('2026-12-11T00:00:00.000Z')

function sampleListing(id: string, deal: 'sale' | 'rent', price: number): ComparableListing {
  return {
    id,
    type: 'residential',
    usage: 'residential',
    deal,
    buildingType: 'apartment',
    zoneId: 'new-cairo-5th-settlement-north',
    price,
    priceType: 'transaction',
    paymentType: 'cash',
    ...(deal === 'rent' ? { rentPeriod: 'monthly' as const } : {}),
    area: 120,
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

async function createMockStore(rateLimitPerMinute = 5): Promise<{
  store: ApiDataStore
  validKey: string
  revokedKey: string
}> {
  const validKey = 'mzn_live_valid_key_123'
  const revokedKey = 'mzn_live_revoked_key_456'
  const validHash = await hashApiKey(validKey)
  const revokedHash = await hashApiKey(revokedKey)

  const listings = [
    ...Array.from({ length: 6 }, (_, i) => sampleListing(`s-${i}`, 'sale', 2_400_000)),
    ...Array.from({ length: 6 }, (_, i) => sampleListing(`r-${i}`, 'rent', 18_000)),
  ]

  const store: ApiDataStore = {
    async getApiKeyByHash(keyHash) {
      if (keyHash === validHash) {
        return {
          keyHash,
          entity: 'Egyptian Tax Authority',
          label: 'Test key',
          revoked: false,
          rateLimitPerMinute,
        }
      }
      if (keyHash === revokedHash) {
        return {
          keyHash,
          entity: 'Egyptian Tax Authority',
          label: 'Revoked key',
          revoked: true,
          rateLimitPerMinute,
        }
      }
      return null
    },
    async getEngineConfig() {
      return { askingDiscount: 0.93, coefficients: {} }
    },
    async findZoneIdForPoint() {
      return 'new-cairo-5th-settlement-north'
    },
    async queryNearbyListings() {
      return listings
    },
    async queryZonePrices() {
      return [
        {
          zoneId: 'new-cairo-5th-settlement-north',
          usage: 'residential',
          buildingType: 'apartment',
          deal: 'sale',
          month: '2026-11',
          weightedMedianPricePerUnit: 20_000,
          method: 'weighted_median',
          count: 15,
          isSynthetic: true,
        },
      ]
    },
  }

  return { store, validKey, revokedKey }
}

describe('External API /v1 handler', () => {
  it('requires a valid non-revoked API key and enforces rate limits', async () => {
    const { store, validKey, revokedKey } = await createMockStore(2)
    const limiter = new SlidingWindowRateLimiter()

    const missing = await handleV1Request(
      { method: 'GET', path: '/v1/zones/prices', headers: {} },
      store,
      limiter,
      now,
    )
    expect(missing.status).toBe(401)

    const revoked = await handleV1Request(
      { method: 'GET', path: '/v1/zones/prices', headers: { 'x-api-key': revokedKey } },
      store,
      limiter,
      now,
    )
    expect(revoked.status).toBe(403)

    const ok1 = await handleV1Request(
      { method: 'GET', path: '/v1/zones/prices', headers: { 'x-api-key': validKey } },
      store,
      limiter,
      now,
    )
    const ok2 = await handleV1Request(
      { method: 'GET', path: '/v1/zones/prices', headers: { 'x-api-key': validKey } },
      store,
      limiter,
      now,
    )
    const limited = await handleV1Request(
      { method: 'GET', path: '/v1/zones/prices', headers: { 'x-api-key': validKey } },
      store,
      limiter,
      now,
    )
    expect(ok1.status).toBe(200)
    expect(ok2.status).toBe(200)
    expect(limited.status).toBe(429)
  })

  it('POST /v1/valuations validates input with Zod and returns both market and rental estimates', async () => {
    const { store, validKey } = await createMockStore(10)
    const limiter = new SlidingWindowRateLimiter()

    const bad = await handleV1Request(
      {
        method: 'POST',
        path: '/v1/valuations',
        headers: { 'x-api-key': validKey },
        body: { type: 'residential', area: -5 },
      },
      store,
      limiter,
      now,
    )
    expect(bad.status).toBe(400)

    const good = await handleV1Request(
      {
        method: 'POST',
        path: '/v1/valuations',
        headers: { 'x-api-key': validKey },
        body: {
          type: 'residential',
          usage: 'residential',
          buildingType: 'apartment',
          area: 120,
          lat: 30.01,
          lng: 31.49,
        },
      },
      store,
      limiter,
      now,
    )
    expect(good.status).toBe(200)
    expect((good.body.marketValue as { status: string }).status).toBe('success')
    expect((good.body.rentalValue as { status: string }).status).toBe('success')
    expect(good.body.annualRentalValue).toBeCloseTo(18_000 * 12, 0)
  })
})
