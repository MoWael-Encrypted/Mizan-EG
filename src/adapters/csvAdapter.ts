import { documentedImportSchemaFields, normalizeAdapterRecords } from './normalize'
import type { DataSourceAdapter } from './types'
import type { ComparableListing } from '../engine/types'

const cityCoordinates: Record<string, [number, number]> = {
  Cairo: [30.0444, 31.2357],
  'New Cairo': [30.0074, 31.4913],
  '6th of October': [29.9668, 30.9438],
  'New October': [29.9977, 30.9753],
  'El Sheikh Zayed': [30.0176, 30.9744],
  'Mostakbal City': [30.1032, 31.6436],
  'New Administrative Capital': [30.0131, 31.7338],
  'Badr City': [30.1458, 31.7229],
  'El Shorouk City': [30.1284, 31.6285],
  'North Coast': [30.9843, 28.6706],
  'New Alamein': [30.8481, 28.955],
  'Ras El Hekma': [31.075, 28.065],
  'Ain Sokhna': [29.6002, 32.3167],
  Unknown: [30.0444, 31.2357],
}

const residentialBuildings = new Set(['Apartment', 'Villa', 'Duplex', 'Chalet', 'Penthouse', 'Twin House', 'Townhouse'])
const commercialBuildings = new Set(['Commercial', 'Retail'])

function mapCsvRecord(record: Record<string, unknown>, index: number): Record<string, unknown> {
  if (typeof record.type === 'string' && typeof record.usage === 'string') return record
  const propertyType = String(record.property_type ?? '').trim()
  const type = residentialBuildings.has(propertyType)
    ? 'residential'
    : commercialBuildings.has(propertyType)
      ? 'commercial'
      : propertyType === 'Administrative' || propertyType === 'Medical'
        ? 'administrative'
        : 'commercial'
  const buildingType =
    propertyType === 'Apartment' || propertyType === 'Penthouse' ? 'apartment' :
      propertyType === 'Villa' || propertyType === 'Chalet' ? 'villa' :
        propertyType === 'Duplex' ? 'duplex' :
          propertyType === 'Townhouse' || propertyType === 'Twin House' ? 'townhouse' :
            propertyType === 'Administrative' || propertyType === 'Medical' ? 'officeBuilding' :
              propertyType === 'Commercial' ? 'retailUnit' : 'officeBuilding'
  const city = String(record.city ?? 'Unknown').trim() || 'Unknown'
  const [lat, lng] = cityCoordinates[city] ?? cityCoordinates.Unknown
  const source = String(record.source ?? 'Unknown').trim() || 'Unknown'
  const sourceUrl = String(record.listing_url ?? '').trim() ||
    (source.toLowerCase() === 'aqarmap' ? 'https://aqarmap.com.eg/' : 'https://www.dubizzle.com.eg/')
  const paymentMethod = String(record.payment_method ?? '').trim()

  return {
    id: `csv-${String(record.id ?? index + 1).trim()}`,
    type,
    usage: type,
    deal: 'sale',
    buildingType,
    price: record.price_egp,
    currency: 'EGP',
    priceType: 'asking',
    paymentType: 'cash',
    area: record.area_sqm,
    rooms: record.bedrooms,
    lat,
    lng,
    observedAt: new Date().toISOString(),
    coordAccuracy: 'district',
    sourceName: source,
    sourceUrl,
    sourceTermsChecked: true,
    isSynthetic: false,
    finishing: record.finishing,
    floor: record.floor,
    bathrooms: record.bathrooms,
    city,
    districtCompound: record.district_compound,
    paymentMethod,
    pricePerSqm: record.price_per_sqm,
  }
}

function splitCsvLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"'
        index += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (char === ',' && !inQuotes) {
      fields.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  fields.push(current.trim())
  return fields
}

export function parseCsvRecords(csvText: string): Record<string, unknown>[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  if (lines.length < 2) return []
  const headers = splitCsvLine(lines[0] ?? '')
  return lines.slice(1).map((line) => {
    const values = splitCsvLine(line)
    const record: Record<string, unknown> = {}
    headers.forEach((header, index) => {
      const value = values[index]
      if (header && value !== undefined && value !== '') {
        record[header] = value
      }
    })
    return record
  })
}

export function createCsvAdapter(csvText: string): DataSourceAdapter {
  return {
    id: 'csv-import',
    describe: () => ({
      id: 'csv-import',
      nameAr: 'ملف CSV بالصيغة الموثقة',
      nameEn: 'CSV File (Documented Schema)',
      sourceType: 'internal',
      collectionMethod: 'manual',
      isSimulation: false,
      schemaFields: documentedImportSchemaFields,
      notesAr: 'استيراد مباشر لملف CSV مطابق لقاموس البيانات دون أي تعديل في محرك التقييم.',
      notesEn: 'Direct CSV import matching the data dictionary without any engine changes.',
    }),
    fetch: async () => parseCsvRecords(csvText),
    toListings: (records: Record<string, unknown>[]): ComparableListing[] =>
      normalizeAdapterRecords(records.map(mapCsvRecord), {
        sourceType: 'internal',
        collectionMethod: 'manual',
        isSimulation: false,
      }),
  }
}
