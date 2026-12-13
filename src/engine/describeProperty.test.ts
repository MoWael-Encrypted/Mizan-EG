import { describe, expect, it } from 'vitest'
import { parseDescription, sanitizeDescribedProperty } from './describeProperty'

describe('property description reader', () => {
  it('reads an Egyptian Arabic description with Arabic digits', () => {
    expect(
      parseDescription('شقة ١٥٠ متر في التجمع الخامس، الدور التالت، ٣ غرف، سوبر لوكس، فيها أسانسير وجراج'),
    ).toEqual({
      type: 'residential',
      buildingType: 'apartment',
      area: 150,
      rooms: 3,
      floor: 'mid',
      finishing: 'superLuxury',
      amenities: ['elevator', 'parking'],
      governorate: 'Cairo',
      district: '5th Settlement',
    })
  })

  it('reads an English description', () => {
    expect(
      parseDescription('Office, area 90, in 6th of October, ground floor, semi finished, near metro'),
    ).toMatchObject({
      type: 'administrative',
      buildingType: 'officeBuilding',
      area: 90,
      floor: 'ground',
      finishing: 'semi',
      metroProximity: 'near',
      governorate: 'Giza',
      district: '6th of October',
    })
  })

  it('does not mistake a place name or ground floor for a new building or land', () => {
    const result = parseDescription('شقة في القاهرة الجديدة دور ارضي')
    expect(result.buildingAge).toBeUndefined()
    expect(result.buildingType).toBe('apartment')
    expect(result.floor).toBe('ground')
  })

  it('invents nothing', () => {
    expect(parseDescription('عايز اعرف السعر')).toEqual({})
  })

  it('rejects an unknown district from the AI reader', () => {
    expect(sanitizeDescribedProperty({ district: 'Atlantis', area: 100 })).toEqual({ area: 100 })
  })
})
