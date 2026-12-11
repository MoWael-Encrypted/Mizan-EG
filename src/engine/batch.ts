import {
  buildingTypes,
  propertyTypes,
  usageTypes,
  type BuildingType,
  type ComparableListing,
  type EngineConfig,
  type PropertyType,
  type SubjectProperty,
  type UsageType,
  type ValuationReason,
} from './types'
import { calculateDualValuation } from './valuation'

export interface BatchAssetRow {
  rowId: string
  label: string
  type: PropertyType
  usage: UsageType
  buildingType: BuildingType
  area: number
  rooms?: number
  areaBasis?: 'land' | 'built'
  lat: number
  lng: number
  declaredMarketValue?: number
  currentRent?: number
  rentPeriod?: 'monthly' | 'yearly'
  zoneId?: string
  attributes?: Record<string, string>
}

export interface OutlierCheckItem {
  rowId: string
  label: string
  type: PropertyType
  deal: 'sale' | 'rent'
  declaredValue: number
  estimatedValue: number | null
  differencePercent: number | null
  flagged: boolean
  status: 'ok' | 'outlier' | 'insufficient_data'
  reasons: ValuationReason[]
}

export interface AssetReturnItem {
  rowId: string
  label: string
  type: PropertyType
  area: number
  currentMonthlyRent: number
  indicativeMonthlyRent: number | null
  indicativeAnnualRent: number | null
  monthlyGap: number | null
  annualGap: number | null
  gapPercent: number | null
  status: 'evaluated' | 'insufficient_data'
  reasons: ValuationReason[]
}

export function isValidPropertyType(val: string): val is PropertyType {
  return propertyTypes.some((item) => item === val)
}

export function isValidUsageType(val: string): val is UsageType {
  return usageTypes.some((item) => item === val)
}

export function isValidBuildingType(val: string): val is BuildingType {
  return buildingTypes.some((item) => item === val)
}

function toSubject(row: BatchAssetRow): SubjectProperty {
  return {
    type: row.type,
    usage: row.usage,
    deal: 'sale',
    buildingType: row.buildingType,
    zoneId: row.zoneId,
    area: row.area,
    rooms: row.rooms,
    areaBasis: row.areaBasis,
    lat: row.lat,
    lng: row.lng,
    attributes: row.attributes ?? {},
  }
}

export function checkOutliersBatch(
  rows: BatchAssetRow[],
  listings: ComparableListing[],
  config: EngineConfig,
  options: { thresholdRatio?: number; now?: Date } = {},
): OutlierCheckItem[] {
  const thresholdRatio = options.thresholdRatio ?? 0.25
  const now = options.now ?? new Date()

  return rows.map((row) => {
    const dual = calculateDualValuation(toSubject(row), listings, config, now)

    if (typeof row.declaredMarketValue === 'number' && row.declaredMarketValue > 0) {
      if (dual.marketValue.status === 'insufficient_data') {
        return {
          rowId: row.rowId,
          label: row.label,
          type: row.type,
          deal: 'sale',
          declaredValue: row.declaredMarketValue,
          estimatedValue: null,
          differencePercent: null,
          flagged: false,
          status: 'insufficient_data',
          reasons: dual.marketValue.reasons,
        }
      }
      const estimate = dual.marketValue.value
      const diffRatio = Math.abs(row.declaredMarketValue - estimate) / estimate
      const flagged = diffRatio > thresholdRatio
      return {
        rowId: row.rowId,
        label: row.label,
        type: row.type,
        deal: 'sale',
        declaredValue: row.declaredMarketValue,
        estimatedValue: estimate,
        differencePercent: ((row.declaredMarketValue - estimate) / estimate) * 100,
        flagged,
        status: flagged ? 'outlier' : 'ok',
        reasons: [],
      }
    }

    const monthlyCurrent =
      typeof row.currentRent === 'number' && row.currentRent > 0
        ? row.rentPeriod === 'yearly'
          ? row.currentRent / 12
          : row.currentRent
        : 0

    if (dual.rentalValue.status === 'insufficient_data' || monthlyCurrent <= 0) {
      return {
        rowId: row.rowId,
        label: row.label,
        type: row.type,
        deal: 'rent',
        declaredValue: monthlyCurrent,
        estimatedValue: null,
        differencePercent: null,
        flagged: false,
        status: 'insufficient_data',
        reasons:
          dual.rentalValue.status === 'insufficient_data'
            ? dual.rentalValue.reasons
            : [],
      }
    }

    const estimate = dual.rentalValue.value
    const diffRatio = Math.abs(monthlyCurrent - estimate) / estimate
    const flagged = diffRatio > thresholdRatio
    return {
      rowId: row.rowId,
      label: row.label,
      type: row.type,
      deal: 'rent',
      declaredValue: monthlyCurrent,
      estimatedValue: estimate,
      differencePercent: ((monthlyCurrent - estimate) / estimate) * 100,
      flagged,
      status: flagged ? 'outlier' : 'ok',
      reasons: [],
    }
  })
}

export function evaluateStateAssetsBatch(
  rows: BatchAssetRow[],
  listings: ComparableListing[],
  config: EngineConfig,
  now = new Date(),
): AssetReturnItem[] {
  const results: AssetReturnItem[] = rows.map((row) => {
    const dual = calculateDualValuation(toSubject(row), listings, config, now)
    const currentMonthlyRent =
      typeof row.currentRent === 'number' && row.currentRent > 0
        ? row.rentPeriod === 'yearly'
          ? row.currentRent / 12
          : row.currentRent
        : 0

    if (dual.rentalValue.status === 'insufficient_data') {
      return {
        rowId: row.rowId,
        label: row.label,
        type: row.type,
        area: row.area,
        currentMonthlyRent,
        indicativeMonthlyRent: null,
        indicativeAnnualRent: null,
        monthlyGap: null,
        annualGap: null,
        gapPercent: null,
        status: 'insufficient_data',
        reasons: dual.rentalValue.reasons,
      }
    }

    const indicativeMonthly = dual.rentalValue.value
    const indicativeAnnual = indicativeMonthly * 12
    const monthlyGap = indicativeMonthly - currentMonthlyRent
    const annualGap = monthlyGap * 12
    const gapPercent =
      currentMonthlyRent > 0 ? (monthlyGap / currentMonthlyRent) * 100 : null

    return {
      rowId: row.rowId,
      label: row.label,
      type: row.type,
      area: row.area,
      currentMonthlyRent,
      indicativeMonthlyRent: indicativeMonthly,
      indicativeAnnualRent: indicativeAnnual,
      monthlyGap,
      annualGap,
      gapPercent,
      status: 'evaluated',
      reasons: [],
    }
  })

  return results.sort((a, b) => {
    if (a.status === 'insufficient_data' && b.status !== 'insufficient_data') return 1
    if (a.status !== 'insufficient_data' && b.status === 'insufficient_data') return -1
    return (b.annualGap ?? 0) - (a.annualGap ?? 0)
  })
}
