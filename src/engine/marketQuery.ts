import { z } from 'zod'
import { computeZoneMarketTrends, type ZoneStatRecord } from './analytics'
import { buildingTypes, usageTypes } from './types'

export const marketQueryFilterSchema = z.object({
  usage: z.enum(usageTypes).optional(),
  deal: z.enum(['sale', 'rent']).optional(),
  buildingType: z.enum(buildingTypes).optional(),
  zoneHint: z.enum(['5th-settlement', '6th-of-october', 'all']).default('all'),
  metric: z.enum(['median_price', 'trend', 'count']).default('median_price'),
})

export type MarketQueryFilter = z.infer<typeof marketQueryFilterSchema>

export interface MarketQueryResult {
  filter: MarketQueryFilter
  matchedRecords: number
  latestMonth: string | null
  weightedAveragePrice: number | null
  trend12MonthPercent: number | null
  zoneBreakdown: Array<{
    zoneId: string
    price: number
    count: number
    trendPercent: number | null
  }>
}

export function parseMarketQuestionFallback(question: string): MarketQueryFilter {
  const lower = question.toLowerCase()

  const deal: 'sale' | 'rent' =
    lower.includes('rent') ||
    lower.includes('ايجار') ||
    lower.includes('إيجار') ||
    lower.includes('مؤجر')
      ? 'rent'
      : 'sale'

  let usage: MarketQueryFilter['usage'] = 'residential'
  if (lower.includes('commercial') || lower.includes('تجار')) usage = 'commercial'
  else if (lower.includes('admin') || lower.includes('إدار') || lower.includes('ادار') || lower.includes('office')) usage = 'administrative'
  else if (lower.includes('industr') || lower.includes('صناع') || lower.includes('مخزن')) usage = 'industrial'
  else if (lower.includes('hotel') || lower.includes('فندق')) usage = 'hotel'
  else if (lower.includes('land') || lower.includes('أرض') || lower.includes('ارض')) usage = 'mixed'

  let zoneHint: MarketQueryFilter['zoneHint'] = 'all'
  if (
    lower.includes('5th') ||
    lower.includes('new cairo') ||
    lower.includes('التجمع') ||
    lower.includes('القاهرة الجديدة')
  ) {
    zoneHint = '5th-settlement'
  } else if (lower.includes('october') || lower.includes('أكتوبر') || lower.includes('اكتوبر')) {
    zoneHint = '6th-of-october'
  }

  let metric: MarketQueryFilter['metric'] = 'median_price'
  if (lower.includes('trend') || lower.includes('تغير') || lower.includes('نمو') || lower.includes('ارتفع')) {
    metric = 'trend'
  } else if (lower.includes('count') || lower.includes('كم عدد') || lower.includes('how many')) {
    metric = 'count'
  }

  return { usage, deal, zoneHint, metric }
}

export function computeMarketQueryAnswer(
  filter: MarketQueryFilter,
  zoneStats: ZoneStatRecord[],
): MarketQueryResult {
  const filtered = zoneStats.filter((item) => {
    if (filter.usage && item.usage !== filter.usage) return false
    if (filter.deal && item.deal !== filter.deal) return false
    if (filter.buildingType && item.buildingType !== filter.buildingType) return false
    if (filter.zoneHint === '5th-settlement' && !item.zoneId.includes('5th-settlement')) return false
    if (filter.zoneHint === '6th-of-october' && !item.zoneId.includes('6th-of-october')) return false
    return true
  })

  if (filtered.length === 0) {
    return {
      filter,
      matchedRecords: 0,
      latestMonth: null,
      weightedAveragePrice: null,
      trend12MonthPercent: null,
      zoneBreakdown: [],
    }
  }

  const months = [...new Set(filtered.map((item) => item.month))].sort()
  const latestMonth = months.at(-1) ?? null
  const latestRows = filtered.filter((item) => item.month === latestMonth)
  const latestCount = latestRows.reduce((sum, item) => sum + item.count, 0)
  const weightedAveragePrice =
    latestCount > 0
      ? latestRows.reduce((sum, item) => sum + item.weightedMedianPricePerUnit * item.count, 0) /
        latestCount
      : null

  const trends = computeZoneMarketTrends(filtered)
  const validTrends = trends.filter((item) => item.trend12MonthPercent !== null)
  const trend12MonthPercent =
    validTrends.length > 0
      ? validTrends.reduce((sum, item) => sum + (item.trend12MonthPercent ?? 0), 0) /
        validTrends.length
      : null

  const zoneBreakdown = trends.map((item) => ({
    zoneId: item.zoneId,
    price: item.latestPrice,
    count: item.recordCount,
    trendPercent: item.trend12MonthPercent,
  }))

  return {
    filter,
    matchedRecords: filtered.reduce((sum, item) => sum + item.count, 0),
    latestMonth,
    weightedAveragePrice,
    trend12MonthPercent,
    zoneBreakdown,
  }
}
