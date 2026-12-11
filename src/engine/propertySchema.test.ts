import { describe, expect, it } from 'vitest'
import { propertyFormSchema, type PropertyFormValues } from './propertySchema'

const validProperty: PropertyFormValues = {
  governorate: 'Cairo',
  district: '5th Settlement',
  street: 'Demo street',
  lat: 30,
  lng: 31,
  area: 115,
  type: 'residential',
  buildingType: 'apartment',
  usage: 'residential',
  floor: 'mid',
  finishing: 'finished',
  view: 'street',
  buildingAge: 'mid',
  condition: 'good',
  metroProximity: 'far',
  amenities: [],
  attributes: {},
}

describe('propertyFormSchema', () => {
  it('rejects non-positive areas and coordinates outside Egypt', () => {
    expect(propertyFormSchema.safeParse({ ...validProperty, area: 0 }).success).toBe(false)
    expect(propertyFormSchema.safeParse({ ...validProperty, lat: 0, lng: 0 }).success).toBe(false)
  })

  it('requires hotel room counts and industrial area basis', () => {
    const hotel = propertyFormSchema.safeParse({
      ...validProperty,
      type: 'hotel',
      buildingType: 'hotel',
    })
    const industrial = propertyFormSchema.safeParse({
      ...validProperty,
      type: 'industrial',
      buildingType: 'warehouse',
    })

    expect(hotel.success).toBe(false)
    expect(industrial.success).toBe(false)
  })

  it('rejects building types that do not match the property profile', () => {
    const result = propertyFormSchema.safeParse({
      ...validProperty,
      buildingType: 'warehouse',
    })
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error.issues.some((issue) => issue.path.includes('buildingType'))).toBe(true)
  })

  it('requires standardized governorate and matching district names', () => {
    expect(propertyFormSchema.safeParse(validProperty).success).toBe(true)
    expect(
      propertyFormSchema.safeParse({ ...validProperty, governorate: 'UnknownGov' }).success,
    ).toBe(false)
    expect(
      propertyFormSchema.safeParse({ ...validProperty, district: '6th of October' }).success,
    ).toBe(false)
  })
})
