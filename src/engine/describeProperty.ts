import { z } from 'zod'
import { egyptGovernorates } from '../data/egyptLocations'
import { buildingTypes, propertyTypes, type BuildingType, type PropertyType } from './types'

const amenities = ['elevator', 'parking', 'garden', 'security'] as const

export const describedPropertySchema = z
  .object({
    type: z.enum(propertyTypes),
    buildingType: z.enum(buildingTypes),
    area: z.number().positive(),
    rooms: z.number().int().positive(),
    floor: z.enum(['ground', 'mid', 'high', 'basement']),
    finishing: z.enum(['unfinished', 'semi', 'finished', 'superLuxury']),
    view: z.enum(['internal', 'street', 'open']),
    buildingAge: z.enum(['new', 'mid', 'old']),
    condition: z.enum(['excellent', 'good', 'fair', 'poor']),
    metroProximity: z.enum(['near', 'far']),
    amenities: z.array(z.enum(amenities)),
    governorate: z.string(),
    district: z.string(),
    street: z.string().min(2).max(60),
  })
  .partial()

export type DescribedProperty = z.infer<typeof describedPropertySchema>

const typeByBuilding: Record<BuildingType, PropertyType> = {
  apartment: 'residential',
  villa: 'residential',
  townhouse: 'residential',
  duplex: 'residential',
  officeBuilding: 'administrative',
  retailUnit: 'commercial',
  warehouse: 'industrial',
  industrialFacility: 'industrial',
  hotel: 'hotel',
  vacantLand: 'land',
}

// Folds the spelling variants people actually type, so one keyword matches them all.
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[،,.؛!?()-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Whole-word match that allows the Arabic prefixes "و", "ب" and "ال".
function wordPattern(words: string[]): RegExp {
  const list = words.map(normalize).join('|')
  return new RegExp(`(?:^| )(?:و)?(?:ب)?(?:ال)?(?:${list})(?= |$)`)
}

function firstMatch<T>(text: string, rules: [T, string[]][]): T | undefined {
  return rules.find(([, words]) => wordPattern(words).test(text))?.[0]
}

const extraPlaceNames: Record<string, string[]> = {
  '5th Settlement': ['التجمع الخامس', 'التجمع', 'القاهرة الجديدة', 'new cairo', 'fifth settlement'],
  '6th of October': ['6 اكتوبر', 'اكتوبر', 'october'],
}

const places = egyptGovernorates
  .flatMap((governorate) =>
    governorate.districts.flatMap((district) =>
      [
        district.nameAr.split(' - ')[0] ?? district.nameAr,
        district.nameEn.split(' - ')[0] ?? district.nameEn,
        ...(extraPlaceNames[district.value] ?? []),
      ].map((name) => ({
        name: normalize(name),
        governorate: governorate.value,
        district: district.value,
      })),
    ),
  )
  // Longest first, so "زهراء المعادي" wins over "المعادي".
  .sort((a, b) => b.name.length - a.name.length)

const countWords: [number, string[]][] = [
  [1, ['غرفه واحده', 'اوضه واحده']],
  [2, ['غرفتين', 'اوضتين', 'two bedrooms']],
  [3, ['تلات غرف', 'ثلاث غرف', 'تلات اوض', 'three bedrooms']],
  [4, ['اربع غرف', 'اربع اوض', 'four bedrooms']],
]

const floorWords: [number, string[]][] = [
  [1, ['الدور الاول', 'دور اول', 'first floor']],
  [2, ['الدور التاني', 'الدور الثاني', 'دور تاني', 'second floor']],
  [3, ['الدور التالت', 'الدور الثالث', 'دور تالت', 'third floor']],
  [4, ['الدور الرابع', 'دور رابع', 'fourth floor']],
  [5, ['الدور الخامس', 'دور خامس', 'fifth floor']],
  [6, ['الدور السادس', 'دور سادس', 'sixth floor']],
]

function readFloor(text: string): DescribedProperty['floor'] {
  const named = firstMatch<DescribedProperty['floor']>(text, [
    ['basement', ['بدروم', 'basement']],
    ['ground', ['دور ارضي', 'الدور الارضي', 'ارضي', 'ground floor']],
    ['high', ['دور عالي', 'الدور الاخير', 'high floor', 'top floor']],
  ])
  if (named) return named
  const digits = text.match(/(?:دور|floor) (\d{1,2})|(\d{1,2})(?:st|nd|rd|th) floor/)
  const level = digits ? Number(digits[1] ?? digits[2]) : firstMatch(text, floorWords)
  if (level === undefined) return undefined
  return level === 0 ? 'ground' : level >= 6 ? 'high' : 'mid'
}

// Fills in only what the description states. Nothing is guessed.
export function parseDescription(original: string): DescribedProperty {
  let text = normalize(original)
  const result: DescribedProperty = {}

  const place = places.find((entry) => wordPattern([entry.name]).test(text))
  if (place) {
    result.governorate = place.governorate
    result.district = place.district
    // "القاهرة الجديدة" must not later read as a new building.
    for (const entry of places) text = text.replace(wordPattern([entry.name]), ' ')
  }

  const building = firstMatch<BuildingType>(text, [
    ['villa', ['فيلا', 'villa']],
    ['townhouse', ['تاون هاوس', 'townhouse']],
    ['duplex', ['دوبلكس', 'duplex']],
    ['apartment', ['شقه', 'apartment', 'flat']],
    ['officeBuilding', ['مكتب', 'اداري', 'office']],
    ['retailUnit', ['محل', 'تجاري', 'shop', 'retail']],
    ['warehouse', ['مخزن', 'warehouse']],
    ['industrialFacility', ['مصنع', 'factory']],
    ['hotel', ['فندق', 'hotel']],
    ['vacantLand', ['ارض', 'قطعه ارض', 'land', 'plot']],
  ])
  if (building) {
    result.buildingType = building
    result.type = typeByBuilding[building]
  }

  const area =
    text.match(/(\d{2,6}) ?(?:متر|م2|م²|m2|m²|sqm|square met)/) ??
    text.match(/(?:مساحه|مساحتها|area) (\d{2,6})/)
  if (area) result.area = Number(area[1])

  const counted = text.match(/(\d{1,3}) ?(?:غرف|غرفه|اوض|اوضه|bedrooms?|beds?|rooms?)(?= |$)/)
  const rooms = counted ? Number(counted[1]) : firstMatch(text, countWords)
  if (rooms) result.rooms = rooms

  result.floor = readFloor(text)
  result.finishing = firstMatch(text, [
    ['superLuxury', ['سوبر لوكس', 'super lux', 'super luxury']],
    ['semi', ['نص تشطيب', 'نصف تشطيب', 'semi finished', 'semi']],
    ['unfinished', ['طوب احمر', 'بدون تشطيب', 'علي المحاره', 'unfinished']],
    ['finished', ['متشطبه', 'متشطب', 'تشطيب كامل', 'لوكس', 'finished']],
  ])
  result.view = firstMatch(text, [
    ['open', ['فيو مفتوح', 'علي جنينه', 'open view', 'garden view']],
    ['internal', ['منور', 'داخلي', 'internal view']],
    ['street', ['علي الشارع', 'واجهه', 'شارع رئيسي', 'street view', 'main street']],
  ])
  result.condition = firstMatch(text, [
    ['excellent', ['حاله ممتازه', 'ممتازه', 'excellent']],
    ['good', ['حاله جيده', 'good condition']],
    ['fair', ['حاله متوسطه', 'fair condition']],
    ['poor', ['محتاجه صيانه', 'محتاج صيانه', 'needs repair', 'poor condition']],
  ])
  result.buildingAge = firstMatch(text, [
    ['new', ['جديده', 'جديد', 'اول سكن', 'new building', 'brand new']],
    ['old', ['قديمه', 'قديم', 'old building']],
  ])
  result.metroProximity = firstMatch(text, [
    ['near', ['قريب من المترو', 'قريبه من المترو', 'جنب المترو', 'near metro', 'near the metro']],
  ])

  const amenityWords: Record<(typeof amenities)[number], string[]> = {
    elevator: ['اسانسير', 'مصعد', 'elevator', 'lift'],
    parking: ['جراج', 'جاراج', 'parking', 'garage'],
    garden: ['حديقه خاصه', 'بجنينه', 'private garden', 'with garden', 'garden'],
    security: ['امن', 'حراسه', 'security'],
  }
  // A "garden view" is not a private garden.
  const withoutGardenView = text.replace(wordPattern(['garden view']), ' ')
  const found = amenities.filter((amenity) =>
    wordPattern(amenityWords[amenity]).test(amenity === 'garden' ? withoutGardenView : text),
  )
  if (found.length > 0) result.amenities = found

  const street =
    original.match(/(?:شارع|ش\.)\s+([^،,.\n]{2,30})/)?.[1] ??
    original
      .match(/([A-Za-z0-9 ]{2,30}?) (?:street|st\.)/i)?.[1]
      ?.replace(/^.*\b(?:on|in|at) /i, '')
  if (street && !/^(رئيسي|main)/i.test(street.trim())) result.street = street.trim()

  return sanitizeDescribedProperty(result)
}

// Drops empty values and anything the form would reject, from either reader.
export function sanitizeDescribedProperty(input: DescribedProperty): DescribedProperty {
  const result = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as DescribedProperty

  if (result.buildingType) result.type = typeByBuilding[result.buildingType]

  if (result.district) {
    const governorate = egyptGovernorates.find((entry) =>
      entry.districts.some((district) => district.value === result.district),
    )
    if (governorate) result.governorate = governorate.value
    else delete result.district
  }
  if (result.governorate && !egyptGovernorates.some((entry) => entry.value === result.governorate)) {
    delete result.governorate
  }
  return result
}
