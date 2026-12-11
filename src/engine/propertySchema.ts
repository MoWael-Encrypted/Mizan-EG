import { z } from 'zod'
import { isValidDistrictForGovernorate, isValidGovernorate } from '../data/egyptLocations'
import { buildingTypes, propertyTypes, usageTypes } from './types'

const enumWithArray = <T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values)

export const propertyFormSchema = z.object({
  governorate: z.string().trim().min(1),
  district: z.string().trim().min(1),
  street: z.string().trim().min(1),
  lat: z.number().min(22).max(32),
  lng: z.number().min(24.5).max(37),
  area: z.number().positive(),
  type: enumWithArray(propertyTypes),
  buildingType: enumWithArray(buildingTypes),
  areaBasis: z.enum(['land', 'built']).optional(),
  rooms: z.number().int().positive().optional(),
  usage: enumWithArray(usageTypes),
  floor: z.enum(['ground', 'mid', 'high', 'basement']),
  finishing: z.enum(['unfinished', 'semi', 'finished', 'superLuxury']),
  view: z.enum(['internal', 'street', 'open']),
  buildingAge: z.enum(['new', 'mid', 'old']),
  condition: z.enum(['excellent', 'good', 'fair', 'poor']),
  metroProximity: z.enum(['near', 'far']),
  amenities: z.array(z.enum(['elevator', 'parking', 'garden', 'security'])),
  attributes: z.record(z.string(), z.string()).optional(),
}).superRefine((property, context) => {
  const allowedBuildingTypes = {
    residential: ['apartment', 'villa', 'townhouse', 'duplex'],
    commercial: ['officeBuilding', 'retailUnit'],
    administrative: ['officeBuilding'],
    industrial: ['warehouse', 'industrialFacility'],
    hotel: ['hotel'],
    land: ['vacantLand'],
  } satisfies Record<(typeof propertyTypes)[number], string[]>
  if (!isValidGovernorate(property.governorate)) {
    context.addIssue({
      code: 'custom',
      path: ['governorate'],
      message: 'invalidGovernorate',
    })
  } else if (!isValidDistrictForGovernorate(property.governorate, property.district)) {
    context.addIssue({
      code: 'custom',
      path: ['district'],
      message: 'invalidDistrict',
    })
  }
  if (!allowedBuildingTypes[property.type].includes(property.buildingType)) {
    context.addIssue({
      code: 'custom',
      path: ['buildingType'],
      message: 'buildingTypeMismatch',
    })
  }
  if (property.type === 'hotel' && !property.rooms) {
    context.addIssue({
      code: 'custom',
      path: ['rooms'],
      message: 'hotelRoomsRequired',
    })
  }
  if (property.type === 'industrial' && !property.areaBasis) {
    context.addIssue({
      code: 'custom',
      path: ['areaBasis'],
      message: 'industrialAreaBasisRequired',
    })
  }
})

export type PropertyFormValues = z.infer<typeof propertyFormSchema>
