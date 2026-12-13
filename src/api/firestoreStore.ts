import type { Firestore, Query, QueryDocumentSnapshot } from 'firebase-admin/firestore'
import { geohashQueryBounds } from 'geofire-common'
import type { ComparableListing, EngineConfig } from '../engine/types'
import type { ApiDataStore, ApiKeyRecord, ListingFilter, ZonePriceRecord } from './v1Handler'

const listingPageSize = 500

function pointInRing(lat: number, lng: number, ring: number[][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i] ?? []
    const [xj, yj] = ring[j] ?? []
    if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

export function createFirestoreApiStore(db: Firestore): ApiDataStore {
  return {
    async getApiKeyByHash(keyHash: string): Promise<ApiKeyRecord | null> {
      const snap = await db.collection('apiKeys').doc(keyHash).get()
      if (!snap.exists) return null
      const data = snap.data()
      if (!data) return null
      return {
        keyHash,
        entity: typeof data.entity === 'string' ? data.entity : 'Unknown',
        label: typeof data.label === 'string' ? data.label : '',
        revoked: Boolean(data.revokedAt),
        rateLimitPerMinute:
          typeof data.rateLimitPerMinute === 'number' && data.rateLimitPerMinute > 0
            ? data.rateLimitPerMinute
            : 60,
      }
    },

    async getEngineConfig(): Promise<EngineConfig> {
      const snap = await db.collection('config').doc('coefficients').get()
      const data = snap.data() ?? {}
      return {
        askingDiscount: typeof data.askingDiscount === 'number' ? data.askingDiscount : 0.93,
        installmentDiscountRateAnnual:
          typeof data.installmentDiscountRateAnnual === 'number'
            ? data.installmentDiscountRateAnnual
            : null,
        zoneStatsUpdatedAt: data.zoneStatsUpdatedAt?.toDate?.() ?? undefined,
        coefficients: (data.coefficients ?? {}) as EngineConfig['coefficients'],
      }
    },

    async findZoneIdForPoint(lat: number, lng: number): Promise<string | undefined> {
      const snap = await db.collection('zones').get()
      for (const zoneDoc of snap.docs) {
        const rawGeo = zoneDoc.data().geojson
        if (typeof rawGeo !== 'string') continue
        try {
          const parsed = JSON.parse(rawGeo) as { geometry?: { coordinates?: number[][][] } }
          const ring = parsed.geometry?.coordinates?.[0]
          if (ring && pointInRing(lat, lng, ring)) return zoneDoc.id
        } catch {
          continue
        }
      }
      return undefined
    },

    async queryNearbyListings(
      lat: number,
      lng: number,
      radiusMeters: number,
      filter: ListingFilter,
    ): Promise<ComparableListing[]> {
      const bounds = geohashQueryBounds([lat, lng], radiusMeters)
      const found = new Map<string, ComparableListing>()
      for (const [start, end] of bounds) {
        const matching = db
          .collection('listings')
          .where('type', '==', filter.type)
          .where('usage', '==', filter.usage)
          .where('buildingType', '==', filter.buildingType)
          .where('geohash', '>=', start)
          .where('geohash', '<=', end)
          .orderBy('geohash')
          .limit(listingPageSize)
        const documents: QueryDocumentSnapshot[] = []
        let page = await matching.get()
        documents.push(...page.docs)
        while (page.docs.length === listingPageSize) {
          page = await matching.startAfter(page.docs[page.docs.length - 1]).get()
          documents.push(...page.docs)
        }
        for (const docSnap of documents) {
          const data = docSnap.data()
          if (!data.observedAt || typeof data.price !== 'number' || typeof data.area !== 'number') {
            continue
          }
          found.set(docSnap.id, {
            id: docSnap.id,
            type: data.type,
            usage: data.usage,
            deal: data.deal,
            buildingType: data.buildingType,
            zoneId: data.zoneId,
            buildingKey: data.buildingKey,
            price: data.price,
            currency: data.currency ?? 'EGP',
            priceType: data.priceType,
            rentPeriod: data.rentPeriod,
            paymentType: data.paymentType ?? 'cash',
            area: data.area,
            areaUnit: data.areaUnit ?? 'm2',
            status: data.status ?? 'unknown',
            rooms: data.rooms,
            areaBasis: data.areaBasis,
            lat: data.lat,
            lng: data.lng,
            observedAt: data.observedAt.toDate(),
            transactionDate: data.transactionDate?.toDate?.() ?? null,
            sourceType: data.sourceType,
            sourceName: data.sourceName,
            sourceUrl: data.sourceUrl,
            dedupKey: data.dedupKey,
            collectionMethod: data.collectionMethod,
            sourceTermsChecked: Boolean(data.sourceTermsChecked),
            isSynthetic: Boolean(data.isSynthetic),
            coordAccuracy: data.coordAccuracy ?? 'street',
            qualityFlags: Array.isArray(data.qualityFlags) ? data.qualityFlags : [],
            attributes: data.attributes ?? {},
          })
        }
      }
      return [...found.values()]
    },

    async queryZonePrices(filters): Promise<ZonePriceRecord[]> {
      let ref: Query = db.collection('zoneStats')
      if (filters.usage) ref = ref.where('usage', '==', filters.usage)
      if (filters.deal) ref = ref.where('deal', '==', filters.deal)
      if (filters.month) ref = ref.where('month', '==', filters.month)
      if (filters.zoneId) ref = ref.where('zoneId', '==', filters.zoneId)
      const snap = await ref.limit(200).get()
      return snap.docs.map((docSnap) => {
        const data = docSnap.data()
        return {
          zoneId: String(data.zoneId ?? ''),
          usage: String(data.usage ?? ''),
          buildingType: String(data.buildingType ?? ''),
          deal: String(data.deal ?? ''),
          month: String(data.month ?? ''),
          weightedMedianPricePerUnit: Number(data.weightedMedianPricePerUnit ?? 0),
          method: String(data.method ?? 'weighted_median'),
          count: Number(data.count ?? 0),
          isSynthetic: Boolean(data.isSynthetic),
        }
      })
    },
  }
}
