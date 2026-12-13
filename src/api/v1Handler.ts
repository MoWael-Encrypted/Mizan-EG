import { z } from 'zod'
import { calculateDualValuation } from '../engine/valuation'
import {
  buildingTypes,
  propertyTypes,
  usageTypes,
  type ComparableListing,
  type EngineConfig,
  type SubjectProperty,
} from '../engine/types'

export interface ApiKeyRecord {
  keyHash: string
  entity: string
  label: string
  revoked: boolean
  rateLimitPerMinute: number
}

export interface ZonePriceRecord {
  zoneId: string
  usage: string
  buildingType: string
  deal: string
  month: string
  weightedMedianPricePerUnit: number
  method: string
  count: number
  isSynthetic: boolean
}

export type ListingFilter = Pick<SubjectProperty, 'type' | 'usage' | 'buildingType'>

export interface ApiDataStore {
  getApiKeyByHash(keyHash: string): Promise<ApiKeyRecord | null>
  getEngineConfig(): Promise<EngineConfig>
  findZoneIdForPoint(lat: number, lng: number): Promise<string | undefined>
  queryNearbyListings(
    lat: number,
    lng: number,
    radiusMeters: number,
    filter: ListingFilter,
  ): Promise<ComparableListing[]>
  queryZonePrices(filters: {
    usage?: string
    deal?: string
    month?: string
    zoneId?: string
  }): Promise<ZonePriceRecord[]>
}

export interface ApiHttpRequest {
  method: string
  path: string
  headers: Record<string, string | undefined>
  query?: Record<string, string | undefined>
  body?: unknown
}

export interface ApiHttpResponse {
  status: number
  body: Record<string, unknown>
}

export const valuationApiInputSchema = z.object({
  type: z.enum(propertyTypes),
  usage: z.enum(usageTypes),
  buildingType: z.enum(buildingTypes),
  area: z.number().positive(),
  rooms: z.number().int().positive().optional(),
  areaBasis: z.enum(['land', 'built']).optional(),
  lat: z.number().min(22).max(32),
  lng: z.number().min(24.5).max(37),
  attributes: z.record(z.string(), z.string()).default({}),
})

export const batchValuationApiSchema = z.object({
  items: z.array(valuationApiInputSchema).min(1).max(50),
})

export async function hashApiKey(rawKey: string): Promise<string> {
  const bytes = new TextEncoder().encode(rawKey)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

export class SlidingWindowRateLimiter {
  private readonly windows = new Map<string, number[]>()

  check(keyHash: string, limitPerMinute: number, nowMs = Date.now()): boolean {
    const cutoff = nowMs - 60_000
    const timestamps = (this.windows.get(keyHash) ?? []).filter((ts) => ts > cutoff)
    if (timestamps.length >= limitPerMinute) {
      this.windows.set(keyHash, timestamps)
      return false
    }
    timestamps.push(nowMs)
    this.windows.set(keyHash, timestamps)
    return true
  }
}

function extractApiKey(headers: Record<string, string | undefined>): string | null {
  const direct = headers['x-api-key'] ?? headers['X-API-Key']
  if (direct && direct.trim()) return direct.trim()
  const authHeader = headers.authorization ?? headers.Authorization
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim()
  }
  return null
}

function toSubject(input: z.infer<typeof valuationApiInputSchema>, zoneId?: string): SubjectProperty {
  return {
    type: input.type,
    usage: input.usage,
    deal: 'sale',
    buildingType: input.buildingType,
    zoneId,
    area: input.area,
    rooms: input.rooms,
    areaBasis: input.areaBasis,
    lat: input.lat,
    lng: input.lng,
    attributes: input.attributes,
  }
}

export async function handleV1Request(
  request: ApiHttpRequest,
  store: ApiDataStore,
  rateLimiter: SlidingWindowRateLimiter,
  now = new Date(),
): Promise<ApiHttpResponse> {
  const normalizedPath = request.path.replace(/\/+$/, '') || '/'

  if (request.method === 'GET' && normalizedPath === '/v1/health') {
    return { status: 200, body: { ok: true, service: 'mizan-api', version: 'v1' } }
  }

  const rawKey = extractApiKey(request.headers)
  if (!rawKey) {
    return {
      status: 401,
      body: { error: 'API_KEY_REQUIRED', message: 'Provide X-API-Key or Bearer token.' },
    }
  }

  const keyHash = await hashApiKey(rawKey)
  const keyRecord = await store.getApiKeyByHash(keyHash)
  if (!keyRecord || keyRecord.revoked) {
    return {
      status: 403,
      body: { error: 'INVALID_OR_REVOKED_KEY', message: 'API key is invalid or revoked.' },
    }
  }

  if (!rateLimiter.check(keyHash, keyRecord.rateLimitPerMinute, now.getTime())) {
    return {
      status: 429,
      body: { error: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests for this API key.' },
    }
  }

  if (request.method === 'POST' && normalizedPath === '/v1/valuations') {
    const parsed = valuationApiInputSchema.safeParse(request.body)
    if (!parsed.success) {
      return {
        status: 400,
        body: { error: 'INVALID_INPUT', issues: parsed.error.issues },
      }
    }

    const [config, zoneId, listings] = await Promise.all([
      store.getEngineConfig(),
      store.findZoneIdForPoint(parsed.data.lat, parsed.data.lng),
      store.queryNearbyListings(parsed.data.lat, parsed.data.lng, 25_000, parsed.data),
    ])

    const subject = toSubject(parsed.data, zoneId)
    const result = calculateDualValuation(subject, listings, config, now)

    return {
      status: 200,
      body: {
        entity: keyRecord.entity,
        engineVersion: '1.0.0',
        methodologyVersion: '2026.1',
        disclaimer: 'This value is indicative and does not replace the approved valuation.',
        zoneId: zoneId ?? null,
        marketValue: result.marketValue,
        rentalValue: result.rentalValue,
        monthlyRentalValue: result.monthlyRentalValue,
        annualRentalValue: result.annualRentalValue,
        grossYield: result.grossYield,
      },
    }
  }

  if (request.method === 'POST' && normalizedPath === '/v1/valuations/batch') {
    const parsed = batchValuationApiSchema.safeParse(request.body)
    if (!parsed.success) {
      return {
        status: 400,
        body: { error: 'INVALID_INPUT', issues: parsed.error.issues },
      }
    }

    const config = await store.getEngineConfig()
    const results = await Promise.all(
      parsed.data.items.map(async (item) => {
        const [zoneId, listings] = await Promise.all([
          store.findZoneIdForPoint(item.lat, item.lng),
          store.queryNearbyListings(item.lat, item.lng, 25_000, item),
        ])
        const dual = calculateDualValuation(toSubject(item, zoneId), listings, config, now)
        return { zoneId: zoneId ?? null, ...dual }
      }),
    )

    return {
      status: 200,
      body: {
        entity: keyRecord.entity,
        engineVersion: '1.0.0',
        count: results.length,
        results,
      },
    }
  }

  if (request.method === 'GET' && normalizedPath === '/v1/zones/prices') {
    const queryParams = request.query ?? {}
    const prices = await store.queryZonePrices({
      usage: queryParams.usage,
      deal: queryParams.deal,
      month: queryParams.month,
      zoneId: queryParams.zoneId,
    })

    return {
      status: 200,
      body: {
        method: 'weighted_median',
        count: prices.length,
        items: prices,
      },
    }
  }

  return {
    status: 404,
    body: { error: 'NOT_FOUND', message: `Unsupported route ${request.method} ${normalizedPath}` },
  }
}
