import * as XLSX from 'xlsx'
import {
  isValidBuildingType,
  isValidPropertyType,
  isValidUsageType,
  type BatchAssetRow,
} from '../engine/batch'

function pickString(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = row[key]
    if (typeof val === 'string' && val.trim().length > 0) return val.trim()
    if (typeof val === 'number' && Number.isFinite(val)) return String(val)
  }
  return ''
}

function pickNumber(row: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const val = row[key]
    if (typeof val === 'number' && Number.isFinite(val)) return val
    if (typeof val === 'string' && val.trim().length > 0) {
      const parsed = Number(val.trim().replace(/,/g, ''))
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

export async function parseSpreadsheetRows(file: File): Promise<BatchAssetRow[]> {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array' })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) return []
  const sheet = workbook.Sheets[firstSheetName]
  if (!sheet) return []

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
  const parsed: BatchAssetRow[] = []

  rawRows.forEach((raw, index) => {
    const typeRaw = pickString(raw, ['type', 'propertyType']) || 'residential'
    const usageRaw = pickString(raw, ['usage']) || typeRaw
    const buildingRaw = pickString(raw, ['buildingType']) || 'apartment'
    const area = pickNumber(raw, ['area', 'areaM2'])
    const lat = pickNumber(raw, ['lat', 'latitude'])
    const lng = pickNumber(raw, ['lng', 'longitude'])

    if (
      !isValidPropertyType(typeRaw) ||
      !isValidUsageType(usageRaw) ||
      !isValidBuildingType(buildingRaw) ||
      area === undefined ||
      area <= 0 ||
      lat === undefined ||
      lng === undefined
    ) {
      return
    }

    const rentPeriodRaw = pickString(raw, ['rentPeriod'])
    const areaBasisRaw = pickString(raw, ['areaBasis'])

    parsed.push({
      rowId: pickString(raw, ['rowId', 'id', 'assetId']) || `row-${index + 1}`,
      label: pickString(raw, ['label', 'name', 'title']) || `Asset #${index + 1}`,
      type: typeRaw,
      usage: usageRaw,
      buildingType: buildingRaw,
      area,
      rooms: pickNumber(raw, ['rooms']),
      areaBasis: areaBasisRaw === 'land' || areaBasisRaw === 'built' ? areaBasisRaw : undefined,
      lat,
      lng,
      declaredMarketValue: pickNumber(raw, ['declaredMarketValue', 'declaredValue', 'price']),
      currentRent: pickNumber(raw, ['currentRent', 'rent']),
      rentPeriod:
        rentPeriodRaw === 'yearly' || rentPeriodRaw === 'monthly'
          ? rentPeriodRaw
          : 'monthly',
    })
  })

  return parsed
}

export const sampleOutlierCsv = [
  'rowId,label,type,usage,buildingType,area,lat,lng,declaredMarketValue',
  'CHK-01,New Cairo Apt (Normal),residential,residential,apartment,150,30.012,31.491,3600000',
  'CHK-02,New Cairo Apt (High Outlier),residential,residential,apartment,150,30.012,31.491,8500000',
  'CHK-03,6th October Villa,residential,residential,villa,280,29.972,30.944,4100000',
  'CHK-04,Uncovered Remote Site,residential,residential,apartment,120,24.088,32.899,1500000',
].join('\n')

export const sampleStateAssetsCsv = [
  'rowId,label,type,usage,buildingType,area,lat,lng,currentRent,rentPeriod',
  'AST-01,5th Settlement Retail Unit,commercial,commercial,retailUnit,120,30.012,31.491,11000,monthly',
  'AST-02,6th October Office Floor,administrative,administrative,officeBuilding,180,29.972,30.944,14000,monthly',
  'AST-03,New Cairo Apartment Lease,residential,residential,apartment,140,30.011,31.490,9500,monthly',
  'AST-04,Uncovered Delta Warehouse,industrial,industrial,warehouse,400,30.786,31.000,15000,monthly',
].join('\n')
