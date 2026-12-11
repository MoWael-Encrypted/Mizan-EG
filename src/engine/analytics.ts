import type { DealType, UsageType } from './types'

export interface ZoneStatRecord {
  zoneId: string
  usage: UsageType
  buildingType: string
  deal: DealType
  month: string
  weightedMedianPricePerUnit: number
  count: number
}

export interface ZoneDescriptor {
  id: string
  nameAr: string
  nameEn: string
}

export interface RadarAlert {
  id: string
  zoneId: string
  usage: UsageType
  deal: DealType
  previousMonth: string
  latestMonth: string
  previousPrice: number
  latestPrice: number
  changePercent: number
  direction: 'up' | 'down'
}

export interface ZoneGapAssessment {
  zoneId: string
  nameAr: string
  nameEn: string
  totalRecords: number
  latestMonth: string | null
  monthsSinceUpdate: number | null
  coveredUsages: UsageType[]
  gapStatus: 'covered' | 'low_records' | 'stale' | 'no_data'
  priorityScore: number
}

export interface ZoneMarketTrend {
  zoneId: string
  usage: UsageType
  deal: DealType
  latestMonth: string
  latestPrice: number
  trend12MonthPercent: number | null
  recordCount: number
}

function monthDiff(olderMonth: string, newerMonth: string): number {
  const [y1, m1] = olderMonth.split('-').map(Number)
  const [y2, m2] = newerMonth.split('-').map(Number)
  if (!y1 || !m1 || !y2 || !m2) return 0
  return (y2 - y1) * 12 + (m2 - m1)
}

function aggregateByZoneUsageDealMonth(
  zoneStats: ZoneStatRecord[],
): Map<string, { zoneId: string; usage: UsageType; deal: DealType; month: string; price: number; count: number }> {
  const buckets = new Map<
    string,
    { zoneId: string; usage: UsageType; deal: DealType; month: string; weightedSum: number; count: number }
  >()
  for (const stat of zoneStats) {
    const key = `${stat.zoneId}|${stat.usage}|${stat.deal}|${stat.month}`
    const current = buckets.get(key) ?? {
      zoneId: stat.zoneId,
      usage: stat.usage,
      deal: stat.deal,
      month: stat.month,
      weightedSum: 0,
      count: 0,
    }
    current.weightedSum += stat.weightedMedianPricePerUnit * stat.count
    current.count += stat.count
    buckets.set(key, current)
  }

  const out = new Map<
    string,
    { zoneId: string; usage: UsageType; deal: DealType; month: string; price: number; count: number }
  >()
  for (const [key, item] of buckets) {
    if (item.count <= 0) continue
    out.set(key, {
      zoneId: item.zoneId,
      usage: item.usage,
      deal: item.deal,
      month: item.month,
      price: item.weightedSum / item.count,
      count: item.count,
    })
  }
  return out
}

export function computeMarketRadar(
  zoneStats: ZoneStatRecord[],
  thresholdPercent = 10,
): RadarAlert[] {
  const aggregated = aggregateByZoneUsageDealMonth(zoneStats)
  const series = new Map<string, Array<{ month: string; price: number }>>()

  for (const entry of aggregated.values()) {
    const seriesKey = `${entry.zoneId}|${entry.usage}|${entry.deal}`
    const list = series.get(seriesKey) ?? []
    list.push({ month: entry.month, price: entry.price })
    series.set(seriesKey, list)
  }

  const alerts: RadarAlert[] = []
  for (const [seriesKey, points] of series) {
    const sorted = [...points].sort((a, b) => a.month.localeCompare(b.month))
    if (sorted.length < 2) continue
    const prev = sorted.at(-2)
    const latest = sorted.at(-1)
    if (!prev || !latest || prev.price <= 0) continue
    const changePercent = ((latest.price - prev.price) / prev.price) * 100
    if (Math.abs(changePercent) >= thresholdPercent) {
      const [zoneId, usage, deal] = seriesKey.split('|') as [string, UsageType, DealType]
      alerts.push({
        id: seriesKey,
        zoneId,
        usage,
        deal,
        previousMonth: prev.month,
        latestMonth: latest.month,
        previousPrice: prev.price,
        latestPrice: latest.price,
        changePercent,
        direction: changePercent >= 0 ? 'up' : 'down',
      })
    }
  }

  return alerts.sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
}

export function computeZoneMarketTrends(zoneStats: ZoneStatRecord[]): ZoneMarketTrend[] {
  const aggregated = aggregateByZoneUsageDealMonth(zoneStats)
  const series = new Map<
    string,
    {
      zoneId: string
      usage: UsageType
      deal: DealType
      points: Array<{ month: string; price: number; count: number }>
    }
  >()

  for (const entry of aggregated.values()) {
    const key = `${entry.zoneId}|${entry.usage}|${entry.deal}`
    const current = series.get(key) ?? {
      zoneId: entry.zoneId,
      usage: entry.usage,
      deal: entry.deal,
      points: [],
    }
    current.points.push({ month: entry.month, price: entry.price, count: entry.count })
    series.set(key, current)
  }

  const trends: ZoneMarketTrend[] = []
  for (const item of series.values()) {
    const sorted = [...item.points].sort((a, b) => a.month.localeCompare(b.month))
    const latest = sorted.at(-1)
    const first = sorted[0]
    if (!latest) continue
    const trend12MonthPercent =
      sorted.length >= 2 && first && first.price > 0
        ? ((latest.price - first.price) / first.price) * 100
        : null
    trends.push({
      zoneId: item.zoneId,
      usage: item.usage,
      deal: item.deal,
      latestMonth: latest.month,
      latestPrice: latest.price,
      trend12MonthPercent,
      recordCount: sorted.reduce((sum, point) => sum + point.count, 0),
    })
  }
  return trends
}

export function computeZoneDataGaps(
  zones: ZoneDescriptor[],
  zoneStats: ZoneStatRecord[],
  now = new Date(),
  minRecordsThreshold = 30,
): ZoneGapAssessment[] {
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  return zones
    .map((zone) => {
      const matching = zoneStats.filter((item) => item.zoneId === zone.id)
      const totalRecords = matching.reduce((sum, item) => sum + item.count, 0)
      const months = matching.map((item) => item.month).sort()
      const latestMonth = months.at(-1) ?? null
      const monthsSinceUpdate = latestMonth ? Math.max(0, monthDiff(latestMonth, currentMonth)) : null
      const coveredUsages = [...new Set(matching.map((item) => item.usage))]

      let gapStatus: ZoneGapAssessment['gapStatus'] = 'covered'
      let priorityScore = 10

      if (totalRecords === 0) {
        gapStatus = 'no_data'
        priorityScore = 100
      } else if (monthsSinceUpdate !== null && monthsSinceUpdate >= 3) {
        gapStatus = 'stale'
        priorityScore = Math.min(95, 55 + monthsSinceUpdate * 8)
      } else if (totalRecords < minRecordsThreshold) {
        gapStatus = 'low_records'
        priorityScore = Math.min(90, 45 + Math.round(((minRecordsThreshold - totalRecords) / minRecordsThreshold) * 45))
      } else {
        priorityScore = Math.max(5, 30 - Math.min(25, Math.floor(totalRecords / 20)))
      }

      return {
        zoneId: zone.id,
        nameAr: zone.nameAr,
        nameEn: zone.nameEn,
        totalRecords,
        latestMonth,
        monthsSinceUpdate,
        coveredUsages,
        gapStatus,
        priorityScore,
      }
    })
    .sort((a, b) => b.priorityScore - a.priorityScore)
}
