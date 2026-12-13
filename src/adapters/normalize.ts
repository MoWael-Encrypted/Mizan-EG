import { z } from 'zod'
import { buildDedupKey } from '../engine/quality'
import { convertAreaToM2 } from '../engine/dataDictionary'
import {
  buildingTypes,
  propertyTypes,
  usageTypes,
  type CollectionMethod,
  type ComparableListing,
  type SourceType,
} from '../engine/types'

const rawRecordSchema = z.object({
  id: z.string().min(1),
  type: z.enum(propertyTypes),
  usage: z.enum(usageTypes),
  deal: z.enum(['sale', 'rent']),
  buildingType: z.enum(buildingTypes),
  zoneId: z.string().optional(),
  buildingKey: z.string().optional(),
  price: z.coerce.number().positive(),
  currency: z.literal('EGP').default('EGP'),
  priceType: z.enum(['asking', 'transaction', 'auction', 'official']),
  rentPeriod: z.enum(['monthly', 'yearly']).optional(),
  paymentType: z.enum(['cash', 'installment']).default('cash'),
  area: z.coerce.number().positive(),
  areaUnit: z.enum(['m2', 'feddan', 'qirat']).default('m2'),
  status: z.enum(['available', 'sold', 'rented', 'withdrawn', 'unknown']).default('unknown'),
  rooms: z.coerce.number().int().positive().optional(),
  areaBasis: z.enum(['land', 'built']).optional(),
  lat: z.coerce.number(),
  lng: z.coerce.number(),
  observedAt: z.string().min(1),
  transactionDate: z.string().optional(),
  coordAccuracy: z.enum(['exact', 'street', 'district', 'governorate']).default('street'),
  sourceName: z.string().min(1),
  sourceUrl: z.string().min(1),
  sourceTermsChecked: z.union([z.boolean(), z.string()]).transform((value) =>
    typeof value === 'boolean' ? value : value.toLowerCase() === 'true',
  ),
  isSynthetic: z.union([z.boolean(), z.string()]).optional().transform((value) =>
    value === undefined
      ? true
      : typeof value === 'boolean'
        ? value
        : value.toLowerCase() === 'true',
  ),
  finishing: z.string().optional(),
  view: z.string().optional(),
  floor: z.string().optional(),
  age: z.string().optional(),
  condition: z.string().optional(),
  city: z.string().optional(),
  districtCompound: z.string().optional(),
  bathrooms: z.string().optional(),
  paymentMethod: z.string().optional(),
  pricePerSqm: z.string().optional(),
})

export const documentedImportSchemaFields = [
  'id',
  'type',
  'usage',
  'deal',
  'buildingType',
  'price',
  'currency',
  'priceType',
  'rentPeriod',
  'paymentType',
  'area',
  'lat',
  'lng',
  'observedAt',
  'coordAccuracy',
  'sourceName',
  'sourceUrl',
  'sourceTermsChecked',
  'isSynthetic',
] as const

export function normalizeAdapterRecords(
  records: Record<string, unknown>[],
  defaults: {
    sourceType: SourceType
    collectionMethod: CollectionMethod
    isSimulation: boolean
  },
): ComparableListing[] {
  const listings: ComparableListing[] = []
  for (const raw of records) {
    const parsed = rawRecordSchema.safeParse(raw)
    if (!parsed.success) continue
    const record = parsed.data
    const observedAt = new Date(record.observedAt)
    if (Number.isNaN(observedAt.getTime())) continue
    if (record.deal === 'rent' && !record.rentPeriod) continue

    const attributes: Record<string, string> = {}
    if (record.finishing) attributes.finishing = record.finishing
    if (record.view) attributes.view = record.view
    if (record.floor) attributes.floor = record.floor
    if (record.age) attributes.age = record.age
    if (record.condition) attributes.condition = record.condition
    if (record.city) attributes.city = record.city
    if (record.districtCompound) attributes.districtCompound = record.districtCompound
    if (record.bathrooms) attributes.bathrooms = record.bathrooms
    if (record.paymentMethod) attributes.paymentMethod = record.paymentMethod
    if (record.pricePerSqm) attributes.pricePerSqm = record.pricePerSqm

    listings.push({
      id: record.id,
      type: record.type,
      usage: record.usage,
      deal: record.deal,
      buildingType: record.buildingType,
      zoneId: record.zoneId,
      buildingKey: record.buildingKey,
      price: record.price,
      currency: record.currency,
      priceType: record.priceType,
      rentPeriod: record.rentPeriod,
      paymentType: record.paymentType,
      area: convertAreaToM2(record.area, record.areaUnit),
      areaUnit: 'm2',
      status: record.status,
      rooms: record.rooms,
      areaBasis: record.areaBasis,
      lat: record.lat,
      lng: record.lng,
      observedAt,
      transactionDate: record.transactionDate ? new Date(record.transactionDate) : null,
      sourceType: defaults.sourceType,
      sourceName: record.sourceName,
      sourceUrl: record.sourceUrl,
      collectionMethod: defaults.collectionMethod,
      sourceTermsChecked: record.sourceTermsChecked,
      isSynthetic: defaults.isSimulation ? true : record.isSynthetic,
      coordAccuracy: record.coordAccuracy,
      qualityFlags: [],
      dedupKey: buildDedupKey({ deal: record.deal, type: record.type, area: record.area, price: record.price, lat: record.lat, lng: record.lng }),
      attributes,
      ...(typeof buildDedupKey === 'function' ? {} : {}),
    })
  }
  return listings
}
