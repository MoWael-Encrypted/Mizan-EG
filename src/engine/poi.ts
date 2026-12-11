export type PoiCategory = 'city_centre' | 'transit' | 'school' | 'hospital' | 'highway'

export interface PoiPoint {
  id: string
  category: PoiCategory
  nameAr: string
  nameEn: string
  lat: number
  lng: number
}

export interface PoiDistanceSummary {
  cityCentreKm: number | null
  transitKm: number | null
  schoolKm: number | null
  hospitalKm: number | null
  highwayKm: number | null
  source: 'osm_proxy'
}

export const defaultEgyptPois: readonly PoiPoint[] = [
  { id: 'poi-cairo-centre', category: 'city_centre', nameAr: 'وسط القاهرة', nameEn: 'Downtown Cairo', lat: 30.0444, lng: 31.2357 },
  { id: 'poi-5th-transit', category: 'transit', nameAr: 'محطة مونوريل التجمع الخامس', nameEn: '5th Settlement Monorail', lat: 30.0175, lng: 31.4622 },
  { id: 'poi-5th-school', category: 'school', nameAr: 'مجمع مدارس القاهرة الجديدة', nameEn: 'New Cairo Schools Cluster', lat: 30.0089, lng: 31.4882 },
  { id: 'poi-5th-hospital', category: 'hospital', nameAr: 'مستشفى القاهرة الجديدة', nameEn: 'New Cairo Hospital', lat: 30.0112, lng: 31.4951 },
  { id: 'poi-5th-highway', category: 'highway', nameAr: 'الطريق الدائري / محور التسعين', nameEn: 'Ring Road / 90th Axis', lat: 30.0052, lng: 31.4744 },
  { id: 'poi-oct-transit', category: 'transit', nameAr: 'محطة مونوريل 6 أكتوبر', nameEn: '6th October Monorail', lat: 29.9721, lng: 30.9465 },
  { id: 'poi-oct-school', category: 'school', nameAr: 'الحي التعليمي 6 أكتوبر', nameEn: '6th October Education Hub', lat: 29.9695, lng: 30.9388 },
  { id: 'poi-oct-hospital', category: 'hospital', nameAr: 'مستشفى دار الفؤاد أكتوبر', nameEn: 'Dar Al Fouad Hospital October', lat: 29.9781, lng: 30.9554 },
  { id: 'poi-oct-highway', category: 'highway', nameAr: 'محور 26 يوليو', nameEn: '26th of July Corridor', lat: 29.9855, lng: 30.9612 },
]

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function nearestCategoryKm(
  lat: number,
  lng: number,
  category: PoiCategory,
  pois: readonly PoiPoint[],
): number | null {
  const matching = pois.filter((poi) => poi.category === category)
  if (matching.length === 0) return null
  return Math.min(...matching.map((poi) => distanceKm(lat, lng, poi.lat, poi.lng)))
}

export function computePoiDistances(
  lat: number,
  lng: number,
  pois: readonly PoiPoint[] = defaultEgyptPois,
): PoiDistanceSummary {
  return {
    cityCentreKm: nearestCategoryKm(lat, lng, 'city_centre', pois),
    transitKm: nearestCategoryKm(lat, lng, 'transit', pois),
    schoolKm: nearestCategoryKm(lat, lng, 'school', pois),
    hospitalKm: nearestCategoryKm(lat, lng, 'hospital', pois),
    highwayKm: nearestCategoryKm(lat, lng, 'highway', pois),
    source: 'osm_proxy',
  }
}
