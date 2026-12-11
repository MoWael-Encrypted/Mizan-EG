import { collection, getDocs, limit, query } from 'firebase/firestore'
import { db } from '../lib/firebase'

export interface MarketListingRecord {
  id: string
  type: string
  buildingType: string
  price: number
  area: number
  rooms?: number
  lat: number
  lng: number
  observedAt: Date | null
  sourceName: string
  sourceUrl: string
  coordAccuracy: string
  isSynthetic: boolean
  attributes: Record<string, string>
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export async function loadMarketListings(max = 200): Promise<MarketListingRecord[]> {
  const snapshot = await getDocs(query(collection(db, 'listings'), limit(max)))
  return snapshot.docs
    .map((document) => {
      const data = document.data()
      const price = asNumber(data.price)
      const area = asNumber(data.area)
      const lat = asNumber(data.lat)
      const lng = asNumber(data.lng)
      if (
        !price ||
        !area ||
        lat === undefined ||
        lng === undefined ||
        typeof data.sourceName !== 'string'
      ) {
        return null
      }
      return {
        id: document.id,
        type: typeof data.type === 'string' ? data.type : 'unknown',
        buildingType: typeof data.buildingType === 'string' ? data.buildingType : 'unknown',
        price,
        area,
        ...(typeof data.rooms === 'number' ? { rooms: data.rooms } : {}),
        lat,
        lng,
        observedAt: data.observedAt?.toDate?.() ?? null,
        sourceName: data.sourceName,
        sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : '',
        coordAccuracy: typeof data.coordAccuracy === 'string' ? data.coordAccuracy : 'unknown',
        isSynthetic: Boolean(data.isSynthetic),
        attributes:
          data.attributes && typeof data.attributes === 'object'
            ? (data.attributes as Record<string, string>)
            : {},
      } satisfies MarketListingRecord
    })
    .filter((listing): listing is MarketListingRecord => listing !== null)
    .sort((first, second) => {
      const firstTime = first.observedAt?.getTime() ?? 0
      const secondTime = second.observedAt?.getTime() ?? 0
      return secondTime - firstTime
    })
}
