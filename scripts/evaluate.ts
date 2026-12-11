import { runLeaveOneOutEvaluation } from '../src/engine/evaluation'
import type { ComparableListing, EngineConfig, PropertyType, UsageType } from '../src/engine/types'

const propertyTypes: readonly PropertyType[] = [
  'residential',
  'commercial',
  'administrative',
  'industrial',
  'hotel',
  'land',
]

const usageByType: Record<PropertyType, UsageType> = {
  residential: 'residential',
  commercial: 'commercial',
  administrative: 'administrative',
  industrial: 'industrial',
  hotel: 'hotel',
  land: 'mixed',
}

const buildingTypesByProperty: Record<PropertyType, readonly string[]> = {
  residential: ['apartment', 'villa', 'townhouse', 'duplex'],
  commercial: ['officeBuilding', 'retailUnit'],
  administrative: ['officeBuilding'],
  industrial: ['warehouse', 'industrialFacility'],
  hotel: ['hotel'],
  land: ['vacantLand'],
}

function randomFor(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return (state - 1) / 2147483646
  }
}

function generateSyntheticDataset(): ComparableListing[] {
  const random = randomFor(20261211)
  const now = new Date()
  const listings: ComparableListing[] = []
  const regions = [
    { id: 'new-cairo-5th-settlement', lat: 30.0074, lng: 31.4913 },
    { id: '6th-of-october', lat: 29.9668, lng: 30.9438 },
  ]

  for (const region of regions) {
    for (let index = 0; index < 360; index += 1) {
      const propertyType = propertyTypes[index % propertyTypes.length]!
      const typeCycle = Math.floor(index / propertyTypes.length)
      const zoneDirection = typeCycle % 2 === 0 ? 'north' : 'south'
      const zoneId = `${region.id}-${zoneDirection}`
      const deal = Math.floor(typeCycle / 2) % 2 === 0 ? 'sale' : 'rent'
      const buildingOptions = buildingTypesByProperty[propertyType]
      const buildingType = (buildingOptions[0] ?? 'apartment') as ComparableListing['buildingType']
      const area = Math.round(95 + (index % 3) * 20 + random() * 15)
      const rooms = propertyType === 'hotel' ? 40 + (index % 3) * 10 : undefined
      const pricePerUnit = 19_000 + Math.round(random() * 4_000)
      const price =
        deal === 'rent'
          ? Math.round((rooms ?? area) * (pricePerUnit / 120))
          : (rooms ?? area) * pricePerUnit
      const observedAt = new Date(now.getTime() - (typeCycle % 10) * 25 * 86_400_000)
      const latOffset = 0.002 + (index % 8) * 0.0004
      const lat = region.lat + (zoneDirection === 'north' ? latOffset : -latOffset)
      const lng = region.lng - 0.004 + (index % 8) * 0.0005

      listings.push({
        id: `${region.id}-${index}`,
        type: propertyType,
        usage: usageByType[propertyType],
        deal,
        buildingType,
        zoneId,
        price,
        priceType: typeCycle % 5 === 0 ? 'asking' : 'transaction',
        paymentType: 'cash',
        ...(deal === 'rent' ? { rentPeriod: 'monthly' as const } : {}),
        area,
        ...(rooms ? { rooms } : {}),
        ...(propertyType === 'industrial' ? { areaBasis: 'land' as const } : {}),
        lat,
        lng,
        observedAt,
        sourceType: typeCycle % 5 === 0 ? 'ad' : 'transaction',
        sourceName: 'Synthetic evaluation sample',
        sourceUrl: 'https://example.invalid/eval',
        collectionMethod: 'synthetic',
        sourceTermsChecked: true,
        isSynthetic: true,
        coordAccuracy: 'street',
        qualityFlags: [],
        attributes: { finishing: 'finished' },
      })
    }
  }
  return listings
}

const config: EngineConfig = {
  askingDiscount: 0.93,
  coefficients: {
    residential: { finishing: { finished: 0, superLuxury: 0.2, semi: -0.15 } },
  },
}

const dataset = generateSyntheticDataset()
const start = performance.now()
const report = runLeaveOneOutEvaluation(dataset, config)
const durationMs = performance.now() - start

console.log('=== Mizan Leave-One-Out Evaluation (ON SYNTHETIC DATA / على بيانات تجريبية) ===')
console.log(`Samples: ${report.sampleCount} | Duration: ${durationMs.toFixed(1)} ms`)
console.log(
  `Overall Coverage: ${(report.overall.coverage * 100).toFixed(1)}% | MdAPE: ${report.overall.mdape !== null ? (report.overall.mdape * 100).toFixed(2) : 'N/A'}% | MAPE: ${report.overall.mape !== null ? (report.overall.mape * 100).toFixed(2) : 'N/A'}% | ±10%: ${report.overall.within10 !== null ? (report.overall.within10 * 100).toFixed(1) : 'N/A'}% | ±20%: ${report.overall.within20 !== null ? (report.overall.within20 * 100).toFixed(1) : 'N/A'}%`,
)
console.table(
  report.byTypeAndDeal.map((bucket) => ({
    type: bucket.propertyType,
    deal: bucket.deal,
    total: bucket.total,
    evaluated: bucket.evaluated,
    coveragePct: `${(bucket.coverage * 100).toFixed(1)}%`,
    mdapePct: bucket.mdape !== null ? `${(bucket.mdape * 100).toFixed(2)}%` : 'N/A',
    mapePct: bucket.mape !== null ? `${(bucket.mape * 100).toFixed(2)}%` : 'N/A',
    within10Pct: bucket.within10 !== null ? `${(bucket.within10 * 100).toFixed(1)}%` : 'N/A',
    within20Pct: bucket.within20 !== null ? `${(bucket.within20 * 100).toFixed(1)}%` : 'N/A',
  })),
)
