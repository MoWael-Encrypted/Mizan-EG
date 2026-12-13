import { z } from 'zod'
import {
  buildingTypes,
  propertyTypes,
  usageTypes,
  type ComparableListing,
} from './types'

export const listingStatusValues = ['available', 'sold', 'rented', 'withdrawn', 'unknown'] as const
export const areaUnitValues = ['m2', 'feddan', 'qirat'] as const

export type AreaUnit = (typeof areaUnitValues)[number]

export const comparableListingSchema = z
  .object({
    type: z.enum(propertyTypes),
    usage: z.enum(usageTypes),
    deal: z.enum(['sale', 'rent']),
    price: z.number().positive(),
    priceType: z.enum(['asking', 'transaction', 'auction', 'official']),
    currency: z.literal('EGP'),
    rentPeriod: z.enum(['monthly', 'yearly']).optional(),
    areaUnit: z.enum(areaUnitValues),
    area: z.number().positive(),
    status: z.enum(listingStatusValues),
    observedAt: z.date(),
    transactionDate: z.date().optional().nullable(),
    lat: z.number().min(22).max(32),
    lng: z.number().min(24.5).max(37),
    coordAccuracy: z.enum(['exact', 'street', 'district', 'governorate']),
    sourceType: z.enum(['transaction', 'auction', 'official', 'ad', 'internal']),
    sourceName: z.string().min(1),
    sourceUrl: z.string().url(),
    dedupKey: z.string().min(1),
    qualityFlags: z.array(z.string()),
    collectionMethod: z.enum(['manual', 'automated', 'licensed', 'field', 'synthetic']),
    sourceTermsChecked: z.boolean(),
    buildingType: z.enum(buildingTypes),
    isSynthetic: z.boolean(),
  })
  .superRefine((value, context) => {
    if (value.deal === 'rent' && !value.rentPeriod) {
      context.addIssue({ code: 'custom', path: ['rentPeriod'], message: 'Rent listings require rentPeriod.' })
    }
    if (!value.sourceTermsChecked) {
      context.addIssue({ code: 'custom', path: ['sourceTermsChecked'], message: 'Unchecked source terms cannot enter production.' })
    }
  })

export function convertAreaToM2(area: number, areaUnit: AreaUnit): number {
  const factors: Record<AreaUnit, number> = {
    m2: 1,
    // Conventional Egyptian land units; team to confirm local convention.
    feddan: 4_200,
    qirat: 175,
  }
  return area * factors[areaUnit]
}

export function hasPersonalData(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const prohibited = /(^|_)(advertiser|contact|name|phone|mobile|email|whatsapp)(_|$)/i
  return Object.entries(value as Record<string, unknown>).some(([key, entry]) => {
    if (prohibited.test(key)) return true
    return typeof entry === 'object' && hasPersonalData(entry)
  })
}

export function productionComparableOrNull(listing: ComparableListing): ComparableListing | null {
  if (!listing.sourceTermsChecked) return null
  return listing
}
