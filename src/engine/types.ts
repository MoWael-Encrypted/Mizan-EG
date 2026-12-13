export const propertyTypes = [
  'residential',
  'commercial',
  'administrative',
  'industrial',
  'hotel',
  'land',
] as const

export const usageTypes = [
  'residential',
  'commercial',
  'administrative',
  'industrial',
  'hotel',
  'agricultural',
  'mixed',
] as const

export const buildingTypes = [
  'apartment',
  'villa',
  'townhouse',
  'duplex',
  'officeBuilding',
  'retailUnit',
  'warehouse',
  'industrialFacility',
  'hotel',
  'vacantLand',
] as const

export const factorKeys = [
  'finishing',
  'floor',
  'view',
  'age',
  'condition',
  'metroProximity',
  'bedrooms',
  'lift',
  'frontage',
  'parking',
  'streetType',
  'ceilingHeight',
  'powerCapacity',
  'loadingAccess',
  'industrialZone',
  'stars',
  'facilities',
  'permittedUse',
  'shape',
  'corner',
  'utilities',
] as const

export type PropertyType = (typeof propertyTypes)[number]
export type UsageType = (typeof usageTypes)[number]
export type DealType = 'sale' | 'rent'
export type BuildingType =
  | 'apartment'
  | 'villa'
  | 'townhouse'
  | 'duplex'
  | 'officeBuilding'
  | 'retailUnit'
  | 'warehouse'
  | 'industrialFacility'
  | 'hotel'
  | 'vacantLand'
export type PriceType = 'asking' | 'transaction' | 'auction' | 'official'
export type SourceType = 'transaction' | 'auction' | 'official' | 'ad' | 'internal'
export type CollectionMethod = 'manual' | 'automated' | 'licensed' | 'field' | 'synthetic'
export type PaymentType = 'cash' | 'installment'
export type CoordinateAccuracy = 'exact' | 'street' | 'district' | 'governorate'
export type ListingStatus = 'available' | 'sold' | 'rented' | 'withdrawn' | 'unknown'
export type FactorKey = (typeof factorKeys)[number]
export type PropertyAttributes = Record<string, string>

export interface SubjectProperty {
  type: PropertyType
  usage: UsageType
  deal: DealType
  buildingType: BuildingType
  zoneId?: string
  entity?: string
  area: number
  rooms?: number
  areaBasis?: 'land' | 'built'
  lat: number
  lng: number
  attributes: PropertyAttributes
}

export interface ComparableListing {
  id: string
  type: PropertyType
  usage: UsageType
  deal: DealType
  buildingType: BuildingType
  zoneId?: string
  buildingKey?: string
  price: number
  currency?: 'EGP'
  priceType: PriceType
  rentPeriod?: 'monthly' | 'yearly'
  paymentType: PaymentType
  downPayment?: number
  installmentAmount?: number
  installmentCount?: number
  installmentFrequency?: 'monthly' | 'quarterly'
  totalContractPrice?: number
  pvPrice?: number
  area: number
  areaUnit?: 'm2' | 'feddan' | 'qirat'
  status?: ListingStatus
  rooms?: number
  areaBasis?: 'land' | 'built'
  lat: number
  lng: number
  observedAt: Date
  transactionDate?: Date | null
  sourceType: SourceType
  sourceName: string
  sourceUrl: string
  dedupKey?: string
  collectionMethod: CollectionMethod
  sourceTermsChecked: boolean
  isSynthetic: boolean
  coordAccuracy: CoordinateAccuracy
  qualityFlags: string[]
  attributes: PropertyAttributes
}

export type Coefficients = Partial<
  Record<PropertyType, Partial<Record<FactorKey, Record<string, number>>>>
>

export interface EngineConfig {
  askingDiscount: number
  coefficients: Coefficients
  installmentDiscountRateAnnual?: number | null
  poiEnrichmentEnabled?: boolean
  zoneStatsUpdatedAt?: Date
  listingsPerQuery?: number
}

export interface ValuationComparable extends ComparableListing {
  distanceKm: number
  ageDays: number
  pricePerUnit: number
  normalizedPricePerUnit: number
  weight: number
  searchLevel: 'radius' | 'zone' | 'similar_zones'
}

export interface WaterfallStep {
  factor: FactorKey | 'base'
  before: number
  change: number
  after: number
}

export interface ValuationResult {
  status: 'success'
  value: number
  low: number
  high: number
  pricePerUnit: number
  basePricePerUnit: number
  comparisonUnit: 'm2' | 'room' | 'm2_land' | 'm2_built'
  modelConfidence: number
  dataReliability: number
  radiusKm: 1 | 3 | 10
  searchLevel: 'radius' | 'zone' | 'similar_zones'
  comparables: ValuationComparable[]
  excludedOutliers: string[]
  waterfall: WaterfallStep[]
  latestObservedAt: Date
  sourceCount: number
}

export interface InsufficientDataResult {
  status: 'insufficient_data'
  comparableCount: number
  radiusKm: 1 | 3 | 10
  searchLevel: 'radius' | 'zone' | 'similar_zones'
  reasons: ValuationReason[]
}

export type ValuationCalculation = ValuationResult | InsufficientDataResult

export type ValuationReasonCode =
  | 'FEW_COMPARABLES'
  | 'STALE_DATA'
  | 'NO_LOCATION'
  | 'TYPE_NOT_COVERED'

export interface ValuationReason {
  code: ValuationReasonCode
  messageAr: string
  messageEn: string
}

export interface DualValuationCalculation {
  marketValue: ValuationCalculation
  rentalValue: ValuationCalculation
  monthlyRentalValue: number | null
  annualRentalValue: number | null
  grossYield: number | null
}
