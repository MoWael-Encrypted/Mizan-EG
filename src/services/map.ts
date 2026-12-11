import { collection, getDocs, limit, query, where } from 'firebase/firestore'
import { z } from 'zod'
import { filterPublishableBuildings } from '../engine/buildingStats'
import { buildingTypes, usageTypes, type BuildingType, type DealType, type UsageType } from '../engine/types'
import { db } from '../lib/firebase'

export interface MapZonePolygon {
  id: string
  nameAr: string
  nameEn: string
  criteria: Record<string, string>
  rings: number[][][]
  isSynthetic: boolean
}

export interface ZoneStatItem {
  id: string
  zoneId: string
  usage: UsageType
  buildingType: BuildingType
  deal: DealType
  month: string
  weightedMedianPricePerUnit: number
  method: string
  count: number
  isSynthetic: boolean
}

export interface BuildingMarkerItem {
  id: string
  buildingKey: string
  zoneId: string
  usage: UsageType
  buildingType: BuildingType
  deal: DealType
  month: string
  weightedMedianPricePerUnit: number
  method: string
  count: number
  lat: number
  lng: number
  isSynthetic: boolean
}

const zoneDocSchema = z.object({
  nameAr: z.string(),
  nameEn: z.string(),
  criteria: z.record(z.string(), z.string()).default({}),
  geojson: z.string(),
  isSynthetic: z.boolean().default(false),
})

const zoneStatDocSchema = z.object({
  zoneId: z.string(),
  usage: z.enum(usageTypes),
  buildingType: z.enum(buildingTypes),
  deal: z.enum(['sale', 'rent']),
  month: z.string(),
  weightedMedianPricePerUnit: z.number().positive(),
  method: z.string().default('weighted_median'),
  count: z.number().int().nonnegative(),
  isSynthetic: z.boolean().default(false),
})

const buildingStatDocSchema = z.object({
  buildingKey: z.string(),
  zoneId: z.string(),
  usage: z.enum(usageTypes),
  buildingType: z.enum(buildingTypes),
  deal: z.enum(['sale', 'rent']),
  month: z.string(),
  weightedMedianPricePerUnit: z.number().positive(),
  method: z.string().default('weighted_median'),
  count: z.number().int().nonnegative(),
  lat: z.number().min(22).max(32),
  lng: z.number().min(24.5).max(37),
  isSynthetic: z.boolean().default(false),
})

export async function loadMapZones(): Promise<MapZonePolygon[]> {
  const snapshot = await getDocs(query(collection(db, 'zones'), limit(100)))
  const zones: MapZonePolygon[] = []
  for (const zoneDoc of snapshot.docs) {
    const parsed = zoneDocSchema.safeParse(zoneDoc.data())
    if (!parsed.success) continue
    try {
      const geojson = JSON.parse(parsed.data.geojson) as {
        geometry?: { type?: string; coordinates?: number[][][] }
      }
      if (geojson.geometry?.type !== 'Polygon' || !geojson.geometry.coordinates) continue
      zones.push({
        id: zoneDoc.id,
        nameAr: parsed.data.nameAr,
        nameEn: parsed.data.nameEn,
        criteria: parsed.data.criteria,
        rings: geojson.geometry.coordinates,
        isSynthetic: parsed.data.isSynthetic,
      })
    } catch {
      continue
    }
  }
  return zones
}

export async function loadZoneStatsForFilter(
  usage: UsageType,
  deal: DealType,
): Promise<ZoneStatItem[]> {
  const snapshot = await getDocs(
    query(
      collection(db, 'zoneStats'),
      where('usage', '==', usage),
      where('deal', '==', deal),
      limit(400),
    ),
  )
  const items: ZoneStatItem[] = []
  for (const statDoc of snapshot.docs) {
    const parsed = zoneStatDocSchema.safeParse(statDoc.data())
    if (!parsed.success) continue
    items.push({ id: statDoc.id, ...parsed.data })
  }
  return items
}

export async function loadBuildingStatsForMap(
  usage: UsageType,
  deal: DealType,
  month: string,
): Promise<BuildingMarkerItem[]> {
  const snapshot = await getDocs(
    query(
      collection(db, 'buildingStats'),
      where('usage', '==', usage),
      where('deal', '==', deal),
      where('month', '==', month),
      limit(200),
    ),
  )
  const raw: BuildingMarkerItem[] = []
  for (const statDoc of snapshot.docs) {
    const parsed = buildingStatDocSchema.safeParse(statDoc.data())
    if (!parsed.success) continue
    raw.push({ id: statDoc.id, ...parsed.data })
  }
  return filterPublishableBuildings(raw, 3)
}
