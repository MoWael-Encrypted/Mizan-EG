import { useCallback, useEffect, useMemo, useState } from 'react'
import { Timestamp, doc, getDoc } from 'firebase/firestore'
import { useTranslation } from 'react-i18next'
import { NavLink, useParams } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from '../auth/context'
import {
  buildingTypes,
  factorKeys,
  propertyTypes,
  usageTypes,
  type ComparableListing,
  type DualValuationCalculation,
  type EngineConfig,
  type SubjectProperty,
} from '../engine/types'
import { calculateDualValuation } from '../engine/valuation'
import { computeWhatIfScenario } from '../engine/whatIf'
import { db, isUsingEmulators } from '../lib/firebase'
import {
  approveValuation,
  loadAuditTrail,
  rejectValuation,
  saveCommitteeExclusions,
  submitValuationForReview,
  type AuditEntry,
  type ValuationStatus,
} from '../services/committee'
import { loadEngineConfig, serializeResult, toSubject } from '../services/valuation'
import { propertyFormSchema } from '../engine/propertySchema'
import { ComparableMap } from './ComparableMap'
import { ModelEstimate } from './ModelEstimate'
import { QrCodeImage } from './QrCodeImage'
import { WaterfallChart } from './WaterfallChart'

const sourceTypeSchema = z.enum(['transaction', 'auction', 'official', 'ad', 'internal'])
const waterfallFactorSchema = z.enum([...factorKeys, 'base'])
const searchLevelSchema = z.enum(['radius', 'zone', 'similar_zones'])
const comparisonUnitSchema = z.enum(['m2', 'room', 'm2_land', 'm2_built'])
const reasonSchema = z.object({
  code: z.enum(['FEW_COMPARABLES', 'STALE_DATA', 'NO_LOCATION', 'TYPE_NOT_COVERED']),
  messageAr: z.string(),
  messageEn: z.string(),
})
const comparableSchema = z.object({
  id: z.string(),
  pricePerUnit: z.number(),
  distanceKm: z.number(),
  sourceName: z.string(),
  sourceType: sourceTypeSchema,
  observedAt: z.string(),
  lat: z.number().min(22).max(32),
  lng: z.number().min(24.5).max(37),
  paymentType: z.enum(['cash', 'installment']),
  totalContractPrice: z.number().optional(),
  pvPrice: z.number().optional(),
  isSynthetic: z.boolean(),
  type: z.enum(propertyTypes).optional(),
  usage: z.enum(usageTypes).optional(),
  deal: z.enum(['sale', 'rent']).optional(),
  buildingType: z.enum(buildingTypes).optional(),
  zoneId: z.string().optional(),
  buildingKey: z.string().optional(),
  price: z.number().optional(),
  priceType: z.enum(['asking', 'transaction', 'auction', 'official']).optional(),
  rentPeriod: z.enum(['monthly', 'yearly']).optional(),
  area: z.number().optional(),
  rooms: z.number().optional(),
  areaBasis: z.enum(['land', 'built']).optional(),
  coordAccuracy: z.enum(['exact', 'street', 'district', 'governorate']).optional(),
  sourceUrl: z.string().optional(),
  collectionMethod: z.enum(['manual', 'automated', 'licensed', 'field', 'synthetic']).optional(),
  sourceTermsChecked: z.boolean().optional(),
  qualityFlags: z.array(z.string()).optional(),
  attributes: z.record(z.string(), z.string()).optional(),
})
const waterfallSchema = z.object({
  factor: waterfallFactorSchema,
  before: z.number(),
  change: z.number(),
  after: z.number(),
})
const calculationSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('success'),
    value: z.number(),
    low: z.number(),
    high: z.number(),
    pricePerUnit: z.number(),
    basePricePerUnit: z.number(),
    comparisonUnit: comparisonUnitSchema,
    modelConfidence: z.number(),
    dataReliability: z.number(),
    radiusKm: z.union([z.literal(1), z.literal(3), z.literal(10)]),
    searchLevel: searchLevelSchema,
    comparables: z.array(comparableSchema),
    excludedOutliers: z.array(z.string()),
    waterfall: z.array(waterfallSchema),
    latestObservedAt: z.string(),
    sourceCount: z.number(),
  }),
  z.object({
    status: z.literal('insufficient_data'),
    comparableCount: z.number(),
    radiusKm: z.union([z.literal(1), z.literal(3), z.literal(10)]),
    searchLevel: searchLevelSchema,
    reasons: z.array(reasonSchema),
  }),
])
const resultSchema = z.object({
  marketValue: calculationSchema,
  rentalValue: calculationSchema,
  monthlyRentalValue: z.number().nullable(),
  annualRentalValue: z.number().nullable(),
  grossYield: z.number().nullable(),
})
const inputSchema = z.object({
  lat: z.number().min(22).max(32),
  lng: z.number().min(24.5).max(37),
  type: z.string(),
  zoneId: z.string().nullable().optional(),
  governorate: z.string().optional(),
  district: z.string().optional(),
  street: z.string().optional(),
  area: z.number().optional(),
  buildingType: z.string().optional(),
  usage: z.string().optional(),
})

type StoredComparable = z.infer<typeof comparableSchema>
type StoredCalculation = z.infer<typeof calculationSchema>
type StoredValuationResult = z.infer<typeof resultSchema>

const factorLabelKeys: Partial<Record<(typeof factorKeys)[number], string>> = {
  finishing: 'property.finishing',
  floor: 'property.floor',
  view: 'property.view',
  age: 'property.buildingAge',
  condition: 'property.condition',
  metroProximity: 'property.metroProximity',
  bedrooms: 'property.attribute.bedrooms',
  lift: 'property.attribute.lift',
  frontage: 'property.attribute.frontage',
  parking: 'property.attribute.parking',
  streetType: 'property.attribute.streetType',
  ceilingHeight: 'property.attribute.ceilingHeight',
  powerCapacity: 'property.attribute.powerCapacity',
  loadingAccess: 'property.attribute.loadingAccess',
  industrialZone: 'property.attribute.industrialZone',
  stars: 'property.attribute.stars',
  facilities: 'property.attribute.facilities',
  permittedUse: 'property.attribute.permittedUse',
  shape: 'property.attribute.shape',
  corner: 'property.attribute.corner',
  utilities: 'property.attribute.utilities',
}

function toComparableListing(item: StoredComparable): ComparableListing | null {
  if (
    !item.type ||
    !item.usage ||
    !item.deal ||
    !item.buildingType ||
    typeof item.price !== 'number' ||
    !item.priceType ||
    typeof item.area !== 'number'
  ) {
    return null
  }
  const observedAt = new Date(item.observedAt)
  if (Number.isNaN(observedAt.getTime())) return null

  return {
    id: item.id,
    type: item.type,
    usage: item.usage,
    deal: item.deal,
    buildingType: item.buildingType,
    zoneId: item.zoneId,
    buildingKey: item.buildingKey,
    price: item.price,
    priceType: item.priceType,
    rentPeriod: item.rentPeriod,
    paymentType: item.paymentType,
    totalContractPrice: item.totalContractPrice,
    pvPrice: item.pvPrice,
    area: item.area,
    rooms: item.rooms,
    areaBasis: item.areaBasis,
    lat: item.lat,
    lng: item.lng,
    observedAt,
    sourceType: item.sourceType,
    sourceName: item.sourceName,
    sourceUrl: item.sourceUrl ?? 'https://example.invalid/comparable',
    collectionMethod: item.collectionMethod ?? 'synthetic',
    sourceTermsChecked: item.sourceTermsChecked ?? true,
    isSynthetic: item.isSynthetic,
    coordAccuracy: item.coordAccuracy ?? 'street',
    qualityFlags: (item.qualityFlags ?? []).filter(
      (flag) => flag !== 'zone_fallback' && flag !== 'similar_zone_fallback',
    ),
    attributes: item.attributes ?? {},
  }
}

function formatCurrency(value: number, language: string): string {
  return new Intl.NumberFormat(language === 'en' ? 'en-EG' : 'ar-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  }).format(value)
}

function formatNumber(value: number, language: string): string {
  return new Intl.NumberFormat(language === 'en' ? 'en-EG' : 'ar-EG', {
    maximumFractionDigits: 2,
  }).format(value)
}

function scoreLevel(score: number): 'high' | 'medium' | 'low' {
  if (score >= 75) return 'high'
  if (score >= 50) return 'medium'
  return 'low'
}

function unitLabelKey(unit: z.infer<typeof comparisonUnitSchema>): string {
  switch (unit) {
    case 'room':
      return 'valuation.pricePerRoom'
    case 'm2_land':
      return 'valuation.pricePerLandSquareMeter'
    case 'm2_built':
      return 'valuation.pricePerBuiltSquareMeter'
    default:
      return 'valuation.pricePerSquareMeter'
  }
}

function EstimatePanel({
  calculation,
  titleKey,
  subject,
  monthlyRent,
  annualRent,
  candidateComparables,
  excludedIds,
  canEditComparables,
  onToggleComparable,
}: {
  calculation: StoredCalculation
  titleKey: string
  subject: [number, number]
  monthlyRent?: number | null
  annualRent?: number | null
  candidateComparables: StoredComparable[]
  excludedIds: string[]
  canEditComparables: boolean
  onToggleComparable: (comparableId: string) => void
}) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const excludedSet = new Set(excludedIds)
  const excludedRows = candidateComparables.filter((item) => excludedSet.has(item.id))

  if (calculation.status === 'insufficient_data') {
    return (
      <article className="result-panel">
        <p className="eyebrow">{t(titleKey)}</p>
        <h2>{t('valuation.insufficient')}</h2>
        <p className="muted-copy">{t('valuation.insufficientDetails')}</p>
        <p className="result-meta">
          {t('valuation.comparablesUsed')}: {formatNumber(calculation.comparableCount, language)}
          {' · '}
          {t('valuation.searchRadius')}: {formatNumber(calculation.radiusKm, language)} {language === 'en' ? 'km' : 'كم'}
        </p>
        {calculation.reasons.map((reason) => (
          <p className="alert alert-warning" key={reason.code}>
            {language === 'en' ? reason.messageEn : reason.messageAr}
          </p>
        ))}

        {excludedRows.length > 0 && canEditComparables && (
          <div className="committee-excluded-box">
            <h3>{t('committee.excludedByCommittee')}</h3>
            <div className="table-scroll">
              <table>
                <tbody>
                  {excludedRows.map((item) => (
                    <tr key={item.id}>
                      <td>{item.sourceName}</td>
                      <td>{formatCurrency(item.pricePerUnit, language)}</td>
                      <td>
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          onClick={() => onToggleComparable(item.id)}
                        >
                          {t('committee.restoreComparable')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <p className="trust-note content-notice">{t('onboarding.disclaimer')}</p>
      </article>
    )
  }

  const confidence = scoreLevel(calculation.modelConfidence)
  const reliability = scoreLevel(calculation.dataReliability)
  const unitKey = unitLabelKey(calculation.comparisonUnit)
  const prices = calculation.comparables.map((item) => item.pricePerUnit)
  const average = prices.reduce((total, price) => total + price, 0) / prices.length
  const sourceNames = [...new Set(calculation.comparables.map((item) => item.sourceName))]
  const fallbackMessage =
    calculation.searchLevel === 'radius'
      ? null
      : calculation.searchLevel === 'zone'
        ? 'valuation.zoneFallbackNotice'
        : 'valuation.similarZonesFallbackNotice'

  const allTableRows = [
    ...calculation.comparables.map((item) => ({ item, isExcluded: false })),
    ...excludedRows.map((item) => ({ item, isExcluded: true })),
  ]

  return (
    <article className="result-panel estimate-panel">
      <p className="eyebrow">{t(titleKey)}</p>
      <div className="result-summary-grid">
        <article className="result-value-card">
          <p>{t('valuation.value')}</p>
          <strong>{formatCurrency(calculation.value, language)}</strong>
          <span>{t(unitKey)}: {formatCurrency(calculation.pricePerUnit, language)}</span>
        </article>
        <article className="result-stat-card">
          <span>{t('valuation.range')}</span>
          <strong>{formatCurrency(calculation.low, language)}</strong>
          <span>{t('valuation.high')}: {formatCurrency(calculation.high, language)}</span>
        </article>
        <article className="result-stat-card">
          <span>{t('valuation.modelConfidence')}</span>
          <strong>{formatNumber(calculation.modelConfidence, language)}%</strong>
          <span className={`score-pill score-pill--${confidence}`}>{t(`confidence.${confidence}`)}</span>
        </article>
        <article className="result-stat-card">
          <span>{t('valuation.dataReliability')}</span>
          <strong>{formatNumber(calculation.dataReliability, language)}%</strong>
          <span className={`score-pill score-pill--${reliability}`}>{t(`reliability.${reliability}`)}</span>
        </article>
      </div>

      {titleKey === 'valuation.rentalValue' &&
        typeof monthlyRent === 'number' &&
        typeof annualRent === 'number' && (
          <dl className="result-facts">
            <div><dt>{t('valuation.monthlyRent')}</dt><dd>{formatCurrency(monthlyRent, language)}</dd></div>
            <div><dt>{t('valuation.annualRent')}</dt><dd>{formatCurrency(annualRent, language)}</dd></div>
          </dl>
        )}
      {reliability === 'low' && (
        <p className="alert alert-warning">{t('valuation.reliabilityWarning')}</p>
      )}
      {fallbackMessage && <p className="alert alert-warning">{t(fallbackMessage)}</p>}

      <div className="result-detail-grid">
        <section className="result-panel">
          <p className="eyebrow">{t('valuation.summary')}</p>
          <h3>{t('valuation.waterfall')}</h3>
          <WaterfallChart steps={calculation.waterfall} />
          <div className="waterfall-list">
            {calculation.waterfall.map((step, index) => {
              const label = step.factor === 'base'
                ? t('valuation.base')
                : t(factorLabelKeys[step.factor] ?? `property.attribute.${step.factor}`)
              return (
                <div className="waterfall-row" key={`${step.factor}-${index}`}>
                  <span className="waterfall-dot" aria-hidden="true" />
                  <div className="waterfall-copy">
                    <strong>{label}</strong>
                    <span>{index === 0 ? t('valuation.base') : formatCurrency(step.change, language)}</span>
                  </div>
                  <strong className="waterfall-after">{formatCurrency(step.after, language)}</strong>
                </div>
              )
            })}
            {calculation.waterfall.length === 1 && <p className="muted-copy">{t('valuation.noFactor')}</p>}
          </div>
        </section>

        <section className="result-panel">
          <p className="eyebrow">{t('valuation.comparables')}</p>
          <h3>{t('valuation.comparablesUsed')}: {formatNumber(calculation.comparables.length, language)}</h3>
          {calculation.excludedOutliers.length > 0 && (
            <p className="muted-copy">
              {t('valuation.outliersExcluded')}: {formatNumber(calculation.excludedOutliers.length, language)}
            </p>
          )}
          {excludedRows.length > 0 && (
            <p className="muted-copy">
              {t('committee.excludedByCommitteeCount', { count: excludedRows.length })}
            </p>
          )}
          <div className="comparable-stats">
            <div><span>{t('valuation.average')}</span><strong>{formatCurrency(average, language)}</strong></div>
            <div><span>{t('valuation.minimum')}</span><strong>{formatCurrency(Math.min(...prices), language)}</strong></div>
            <div><span>{t('valuation.maximum')}</span><strong>{formatCurrency(Math.max(...prices), language)}</strong></div>
          </div>
          <dl className="result-facts">
            <div><dt>{t('valuation.searchRadius')}</dt><dd>{formatNumber(calculation.radiusKm, language)} {language === 'en' ? 'km' : 'كم'}</dd></div>
            <div><dt>{t('valuation.sources')}</dt><dd>{formatNumber(calculation.sourceCount, language)}</dd></div>
            <div><dt>{t('valuation.lastUpdate')}</dt><dd>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(calculation.latestObservedAt))}</dd></div>
          </dl>
          <ul className="source-list">
            {sourceNames.map((source) => <li key={source}>{source}</li>)}
          </ul>
        </section>

        <section className="result-panel result-map-panel no-print">
          <p className="eyebrow">{t('valuation.comparables')}</p>
          <h3>{t('valuation.comparablesMap')}</h3>
          <ComparableMap subject={subject} comparables={calculation.comparables} />
        </section>
      </div>

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('valuation.source')}</th>
              <th scope="col">{t(unitKey)}</th>
              <th scope="col">{t('valuation.distance')}</th>
              <th scope="col">{t('valuation.observedAt')}</th>
              <th scope="col">{t('valuation.installmentPrice')}</th>
              {canEditComparables && <th scope="col" className="no-print">{t('committee.action')}</th>}
            </tr>
          </thead>
          <tbody>
            {allTableRows.map(({ item: comparable, isExcluded }) => (
              <tr key={comparable.id} className={isExcluded ? 'row-excluded' : undefined}>
                <td>
                  {comparable.sourceName}
                  {comparable.isSynthetic ? ` · ${t('dashboard.dataLabel')}` : ''}
                  {isExcluded ? ` · ${t('committee.excludedTag')}` : ''}
                </td>
                <td>{formatCurrency(comparable.pricePerUnit, language)}</td>
                <td>{formatNumber(comparable.distanceKm, language)} {language === 'en' ? 'km' : 'كم'}</td>
                <td>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(comparable.observedAt))}</td>
                <td>
                  {comparable.paymentType === 'installment' && comparable.totalContractPrice && comparable.pvPrice
                    ? `${formatCurrency(comparable.totalContractPrice, language)} / ${formatCurrency(comparable.pvPrice, language)}`
                    : t('common.notApplicable')}
                </td>
                {canEditComparables && (
                  <td className="no-print">
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      onClick={() => onToggleComparable(comparable.id)}
                    >
                      {isExcluded ? t('committee.restoreComparable') : t('committee.excludeComparable')}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  )
}

function LoadingResult() {
  const { t } = useTranslation()
  return (
    <div className="centered-page" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>{t('property.fetching')}</p>
    </div>
  )
}

export function ValuationPage() {
  const { t, i18n } = useTranslation()
  const { session } = useAuth()
  const { id } = useParams()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [storedResult, setStoredResult] = useState<StoredValuationResult | null>(null)
  const [subjectLocation, setSubjectLocation] = useState<[number, number] | null>(null)
  const [propertyId, setPropertyId] = useState<string>('')
  const [propertySummary, setPropertySummary] = useState<z.infer<typeof inputSchema> | null>(null)
  const [subjectForEngine, setSubjectForEngine] = useState<SubjectProperty | null>(null)
  const [engineConfig, setEngineConfig] = useState<EngineConfig | null>(null)
  const [candidateMarket, setCandidateMarket] = useState<StoredComparable[]>([])
  const [candidateRental, setCandidateRental] = useState<StoredComparable[]>([])
  const [excludedMarketIds, setExcludedMarketIds] = useState<string[]>([])
  const [excludedRentalIds, setExcludedRentalIds] = useState<string[]>([])
  const [status, setStatus] = useState<ValuationStatus>('draft')
  const [createdBy, setCreatedBy] = useState<string>('')
  const [createdAt, setCreatedAt] = useState<Date | null>(null)
  const [approvedAt, setApprovedAt] = useState<Date | null>(null)
  const [verificationToken, setVerificationToken] = useState<string>('')
  const [engineVersion, setEngineVersion] = useState<string>('1.0.0')
  const [methodologyVersion, setMethodologyVersion] = useState<string>('2026.1')
  const [coefficientStatus, setCoefficientStatus] = useState<string>('default')
  const [overrideInfo, setOverrideInfo] = useState<{
    marketValue?: number | null
    rentalValue?: number | null
    reason: string
    byName?: string
  } | null>(null)
  const [rejectedReason, setRejectedReason] = useState<string>('')
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([])
  const [overrideMarketInput, setOverrideMarketInput] = useState('')
  const [overrideRentalInput, setOverrideRentalInput] = useState('')
  const [committeeReason, setCommitteeReason] = useState('')
  const [whatIfFinishing, setWhatIfFinishing] = useState<string>('')
  const [whatIfUsage, setWhatIfUsage] = useState<string>('')
  const [whatIfMetro, setWhatIfMetro] = useState<string>('')
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const loadData = useCallback(async () => {
    if (!id) {
      setNotFound(true)
      setLoading(false)
      return
    }
    try {
      const snapshot = await getDoc(doc(db, 'valuations', id))
      if (!snapshot.exists()) {
        setNotFound(true)
        return
      }
      const valuation = snapshot.data()
      const parsedResult = resultSchema.safeParse(valuation.result)
      const parsedInput = inputSchema.safeParse(valuation.input)
      if (!parsedResult.success || !parsedInput.success) {
        setNotFound(true)
        return
      }

      setStoredResult(parsedResult.data)
      setSubjectLocation([parsedInput.data.lat, parsedInput.data.lng])
      setPropertySummary(parsedInput.data)
      setPropertyId(typeof valuation.propertyId === 'string' ? valuation.propertyId : '')
      setCreatedBy(typeof valuation.createdBy === 'string' ? valuation.createdBy : '')
      setStatus(
        (['draft', 'in_review', 'approved', 'rejected'].includes(String(valuation.status))
          ? valuation.status
          : 'draft') as ValuationStatus,
      )
      setCreatedAt(
        valuation.createdAt instanceof Timestamp ? valuation.createdAt.toDate() : null,
      )
      setApprovedAt(
        valuation.approvedAt instanceof Timestamp ? valuation.approvedAt.toDate() : null,
      )
      setVerificationToken(
        typeof valuation.verificationToken === 'string' ? valuation.verificationToken : '',
      )
      setEngineVersion(
        typeof valuation.engineVersion === 'string' ? valuation.engineVersion : '1.0.0',
      )
      setMethodologyVersion(
        typeof valuation.methodologyVersion === 'string'
          ? valuation.methodologyVersion
          : '2026.1',
      )
      setCoefficientStatus(
        typeof valuation.coefficientStatus === 'string' ? valuation.coefficientStatus : 'default',
      )
      setRejectedReason(
        typeof valuation.rejectedReason === 'string' ? valuation.rejectedReason : '',
      )
      if (typeof valuation.override === 'object' && valuation.override !== null) {
        const ov = valuation.override as Record<string, unknown>
        setOverrideInfo({
          marketValue: typeof ov.marketValue === 'number' ? ov.marketValue : null,
          rentalValue: typeof ov.rentalValue === 'number' ? ov.rentalValue : null,
          reason: typeof ov.reason === 'string' ? ov.reason : '',
          byName: typeof ov.byName === 'string' ? ov.byName : undefined,
        })
      } else {
        setOverrideInfo(null)
      }

      const marketCandidates = Array.isArray(valuation.candidateMarketComparables)
        ? z.array(comparableSchema).catch([]).parse(valuation.candidateMarketComparables)
        : parsedResult.data.marketValue.status === 'success'
          ? parsedResult.data.marketValue.comparables
          : []
      const rentalCandidates = Array.isArray(valuation.candidateRentalComparables)
        ? z.array(comparableSchema).catch([]).parse(valuation.candidateRentalComparables)
        : parsedResult.data.rentalValue.status === 'success'
          ? parsedResult.data.rentalValue.comparables
          : []
      setCandidateMarket(marketCandidates)
      setCandidateRental(rentalCandidates)

      setExcludedMarketIds(
        Array.isArray(valuation.excludedMarketComparableIds)
          ? valuation.excludedMarketComparableIds.filter((x): x is string => typeof x === 'string')
          : [],
      )
      setExcludedRentalIds(
        Array.isArray(valuation.excludedRentalComparableIds)
          ? valuation.excludedRentalComparableIds.filter((x): x is string => typeof x === 'string')
          : [],
      )

      const fullInput = propertyFormSchema.safeParse(valuation.input)
      if (fullInput.success) {
        const subject = toSubject(fullInput.data)
        if (typeof parsedInput.data.zoneId === 'string') {
          subject.zoneId = parsedInput.data.zoneId
        }
        setSubjectForEngine(subject)
      }

      if (typeof valuation.configSnapshot === 'object' && valuation.configSnapshot !== null) {
        const snap = valuation.configSnapshot as Record<string, unknown>
        setEngineConfig({
          askingDiscount: typeof snap.askingDiscount === 'number' ? snap.askingDiscount : 0.93,
          installmentDiscountRateAnnual:
            typeof snap.installmentDiscountRateAnnual === 'number'
              ? snap.installmentDiscountRateAnnual
              : null,
          zoneStatsUpdatedAt:
            typeof snap.zoneStatsUpdatedAt === 'string'
              ? new Date(snap.zoneStatsUpdatedAt)
              : undefined,
          coefficients: (snap.coefficients ?? {}) as EngineConfig['coefficients'],
        })
      } else {
        try {
          const loadedConfig = await loadEngineConfig()
          setEngineConfig(loadedConfig)
        } catch {
          setEngineConfig(null)
        }
      }

      try {
        const trail = await loadAuditTrail(id)
        setAuditEntries(trail)
      } catch {
        setAuditEntries([])
      }
    } catch {
      setNotFound(true)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const liveCalculation = useMemo<DualValuationCalculation | null>(() => {
    if (!subjectForEngine || !engineConfig) return null
    const marketListings = candidateMarket
      .map(toComparableListing)
      .filter((item): item is ComparableListing => item !== null)
    const rentalListings = candidateRental
      .map(toComparableListing)
      .filter((item): item is ComparableListing => item !== null)
    if (marketListings.length === 0 && rentalListings.length === 0) return null

    return calculateDualValuation(
      subjectForEngine,
      [...marketListings, ...rentalListings],
      engineConfig,
      new Date(),
      { excludedMarketIds, excludedRentalIds },
    )
  }, [
    subjectForEngine,
    engineConfig,
    candidateMarket,
    candidateRental,
    excludedMarketIds,
    excludedRentalIds,
  ])

  const whatIfScenario = useMemo(() => {
    if (!subjectForEngine || !engineConfig) return null
    const marketListings = candidateMarket
      .map(toComparableListing)
      .filter((item): item is ComparableListing => item !== null)
    const rentalListings = candidateRental
      .map(toComparableListing)
      .filter((item): item is ComparableListing => item !== null)
    if (marketListings.length === 0 && rentalListings.length === 0) return null
    return computeWhatIfScenario(
      subjectForEngine,
      [...marketListings, ...rentalListings],
      engineConfig,
      {
        finishing: whatIfFinishing || undefined,
        usage: (whatIfUsage || undefined) as SubjectProperty['usage'] | undefined,
        metroProximity: whatIfMetro || undefined,
      },
      { excludedMarketIds, excludedRentalIds },
    )
  }, [
    subjectForEngine,
    engineConfig,
    candidateMarket,
    candidateRental,
    whatIfFinishing,
    whatIfUsage,
    whatIfMetro,
    excludedMarketIds,
    excludedRentalIds,
  ])

  const displayResult = useMemo<StoredValuationResult | null>(() => {
    if (!storedResult) return null
    if (!liveCalculation) return storedResult
    const serialized = serializeResult(liveCalculation)
    const parsed = resultSchema.safeParse(serialized)
    return parsed.success ? parsed.data : storedResult
  }, [storedResult, liveCalculation])

  const canOfficerSubmit =
    session?.role === 'officer' &&
    session.user.uid === createdBy &&
    status === 'draft'
  const canExpertReview =
    session?.role === 'expert' &&
    status !== 'approved' &&
    Boolean(liveCalculation)

  function toggleMarketComparable(comparableId: string) {
    setExcludedMarketIds((prev) =>
      prev.includes(comparableId)
        ? prev.filter((item) => item !== comparableId)
        : [...prev, comparableId],
    )
  }

  function toggleRentalComparable(comparableId: string) {
    setExcludedRentalIds((prev) =>
      prev.includes(comparableId)
        ? prev.filter((item) => item !== comparableId)
        : [...prev, comparableId],
    )
  }

  async function handleSubmitForReview() {
    if (!id || !session) return
    setBusy(true)
    setActionError(null)
    setActionMessage(null)
    try {
      await submitValuationForReview(id, session.user.uid, session.name)
      setActionMessage(t('committee.submittedForReview'))
      await loadData()
    } catch {
      setActionError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveExclusions() {
    if (!id || !session || !liveCalculation || !storedResult) return
    setBusy(true)
    setActionError(null)
    setActionMessage(null)
    try {
      const beforeMarket =
        storedResult.marketValue.status === 'success' ? storedResult.marketValue.value : null
      await saveCommitteeExclusions(id, session.user.uid, session.name, {
        excludedMarketIds,
        excludedRentalIds,
        result: liveCalculation,
        beforeMarketValue: beforeMarket,
        beforeRentalValue: storedResult.monthlyRentalValue,
      })
      setActionMessage(t('committee.exclusionsSaved'))
      await loadData()
    } catch {
      setActionError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function handleApprove() {
    if (!id || !session || !liveCalculation) return
    const marketNum = overrideMarketInput.trim() ? Number(overrideMarketInput) : null
    const rentalNum = overrideRentalInput.trim() ? Number(overrideRentalInput) : null
    const hasOverride =
      (marketNum !== null && Number.isFinite(marketNum) && marketNum > 0) ||
      (rentalNum !== null && Number.isFinite(rentalNum) && rentalNum > 0)

    if (
      (overrideMarketInput.trim() && (!marketNum || marketNum <= 0)) ||
      (overrideRentalInput.trim() && (!rentalNum || rentalNum <= 0))
    ) {
      setActionError(t('committee.invalidOverrideAmount'))
      return
    }
    if (hasOverride && committeeReason.trim().length < 3) {
      setActionError(t('committee.reasonRequired'))
      return
    }

    setBusy(true)
    setActionError(null)
    setActionMessage(null)
    try {
      await approveValuation(id, session.user.uid, session.name, {
        excludedMarketIds,
        excludedRentalIds,
        result: liveCalculation,
        overrideMarketValue: marketNum,
        overrideRentalValue: rentalNum,
        overrideReason: committeeReason,
        beforeStatus: status,
      })
      setActionMessage(t('committee.approvedSuccess'))
      await loadData()
    } catch {
      setActionError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function handleReject() {
    if (!id || !session) return
    if (committeeReason.trim().length < 3) {
      setActionError(t('committee.reasonRequired'))
      return
    }
    setBusy(true)
    setActionError(null)
    setActionMessage(null)
    try {
      await rejectValuation(id, session.user.uid, session.name, committeeReason, status)
      setActionMessage(t('committee.rejectedSuccess'))
      await loadData()
    } catch {
      setActionError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <LoadingResult />
  if (notFound || !displayResult || !subjectLocation) {
    return (
      <section className="content-card">
        <p className="alert alert-error">{t('valuation.notFound')}</p>
        <NavLink className="button button-primary result-back" to="/">
          {t('valuation.backToDashboard')}
        </NavLink>
      </section>
    )
  }

  const verificationUrl = verificationToken
    ? `${window.location.origin}/verify/${verificationToken}`
    : ''

  return (
    <section className="result-page">
      {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}

      <div className="result-heading">
        <div>
          <p className="eyebrow">{t('brand.name')}</p>
          <h1>{t('valuation.title')}</h1>
          <div className="status-inline-row">
            <span className="muted-copy">{t(`propertyType.${propertySummary?.type ?? 'residential'}`)}</span>
            <span className={`status-badge status-badge--${status}`}>
              {t(`status.${status}`)}
            </span>
          </div>
        </div>
        <div className="action-row no-print">
          {propertyId && (
            <NavLink className="button button-secondary" to={`/properties/${propertyId}`}>
              {t('propertyRecord.viewProperty')}
            </NavLink>
          )}
          <button
            type="button"
            className="button button-secondary"
            onClick={() => window.print()}
          >
            {t('report.print')}
          </button>
          <NavLink className="button button-secondary" to="/">
            {t('valuation.backToDashboard')}
          </NavLink>
        </div>
      </div>

      <div className="result-notice">
        <span className="trust-icon" aria-hidden="true">✓</span>
        <span>{t('onboarding.disclaimer')}</span>
      </div>

      {actionError && <p className="alert alert-error no-print" role="alert">{actionError}</p>}
      {actionMessage && <p className="alert alert-success no-print" role="status">{actionMessage}</p>}

      {canOfficerSubmit && (
        <section className="content-card committee-banner no-print">
          <div>
            <h2>{t('committee.submitTitle')}</h2>
            <p className="muted-copy">{t('committee.submitDescription')}</p>
          </div>
          <button
            type="button"
            className="button button-primary"
            onClick={() => void handleSubmitForReview()}
            disabled={busy}
          >
            {t('committee.submitButton')}
          </button>
        </section>
      )}

      {status === 'approved' && (
        <section className="content-card approved-summary-card">
          <div className="approved-summary-copy">
            <span className="status-badge status-badge--approved">{t('status.approved')}</span>
            <h2>{t('committee.approvedHeading')}</h2>
            <p className="muted-copy">{t('committee.immutableNotice')}</p>
            {overrideInfo && (
              <div className="alert alert-warning">
                <strong>{t('committee.overrideApplied')}:</strong> {overrideInfo.reason}
                {typeof overrideInfo.marketValue === 'number' && (
                  <span> · {t('valuation.marketValue')}: {formatCurrency(overrideInfo.marketValue, language)}</span>
                )}
                {typeof overrideInfo.rentalValue === 'number' && (
                  <span> · {t('valuation.monthlyRent')}: {formatCurrency(overrideInfo.rentalValue, language)}</span>
                )}
              </div>
            )}
            {verificationToken && (
              <p className="muted-copy">
                {t('report.verificationLink')}:{' '}
                <NavLink to={`/verify/${verificationToken}`} dir="ltr">
                  /verify/{verificationToken}
                </NavLink>
              </p>
            )}
          </div>
          {verificationUrl && (
            <div className="qr-box">
              <QrCodeImage value={verificationUrl} alt={t('report.qrAlt')} />
              <span className="muted-copy">{t('report.scanQr')}</span>
            </div>
          )}
        </section>
      )}

      {status === 'rejected' && rejectedReason && (
        <p className="alert alert-error">
          <strong>{t('status.rejected')}:</strong> {rejectedReason}
        </p>
      )}

      <section className="content-card report-metadata-card">
        <h2>{t('report.metadataTitle')}</h2>
        <dl className="result-facts">
          <div>
            <dt>{t('report.valuationDate')}</dt>
            <dd>
              {createdAt
                ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(createdAt)
                : '—'}
            </dd>
          </div>
          {approvedAt && (
            <div>
              <dt>{t('report.approvedDate')}</dt>
              <dd>
                {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(approvedAt)}
              </dd>
            </div>
          )}
          <div>
            <dt>{t('report.basisOfValue')}</dt>
            <dd>{t('report.basisValueText')}</dd>
          </div>
          <div>
            <dt>{t('report.versions')}</dt>
            <dd dir="ltr">
              Engine {engineVersion} · Methodology {methodologyVersion}
            </dd>
          </div>
          <div>
            <dt>{t('report.assumptions')}</dt>
            <dd>
              {t('report.assumptionsSummary', {
                discount: Math.round((engineConfig?.askingDiscount ?? 0.93) * 100),
                coeffStatus: coefficientStatus === 'default' ? t('report.defaultCoefficients') : coefficientStatus,
              })}
            </dd>
          </div>
        </dl>
      </section>

      {displayResult.grossYield !== null && (
        <p className="result-panel">
          {t('valuation.grossYield')}: {new Intl.NumberFormat(locale, {
            style: 'percent',
            maximumFractionDigits: 2,
          }).format(displayResult.grossYield)}
          {' · '}
          {t('valuation.indicativeOnly')}
        </p>
      )}

      {subjectForEngine && engineConfig && (
        <ModelEstimate
          subject={subjectForEngine}
          askingDiscount={engineConfig.askingDiscount}
          marketValue={displayResult.marketValue.status === 'success' ? displayResult.marketValue.value : null}
          monthlyRent={displayResult.monthlyRentalValue}
        />
      )}

      <EstimatePanel
        calculation={displayResult.marketValue}
        titleKey="valuation.marketValue"
        subject={subjectLocation}
        candidateComparables={candidateMarket}
        excludedIds={excludedMarketIds}
        canEditComparables={canExpertReview}
        onToggleComparable={toggleMarketComparable}
      />
      <EstimatePanel
        calculation={displayResult.rentalValue}
        titleKey="valuation.rentalValue"
        subject={subjectLocation}
        monthlyRent={displayResult.monthlyRentalValue}
        annualRent={displayResult.annualRentalValue}
        candidateComparables={candidateRental}
        excludedIds={excludedRentalIds}
        canEditComparables={canExpertReview}
        onToggleComparable={toggleRentalComparable}
      />

      {canExpertReview && (
        <section className="content-card committee-panel no-print">
          <p className="eyebrow">{t('nav.review')}</p>
          <h2>{t('committee.controlsTitle')}</h2>
          <p className="muted-copy">{t('committee.liveRecalcHint')}</p>

          <div className="form-grid">
            <label className="field">
              <span>{t('committee.overrideMarket')}</span>
              <input
                type="number"
                min="0"
                step="1000"
                value={overrideMarketInput}
                onChange={(event) => setOverrideMarketInput(event.target.value)}
                placeholder={t('committee.optionalPlaceholder')}
              />
            </label>
            <label className="field">
              <span>{t('committee.overrideRental')}</span>
              <input
                type="number"
                min="0"
                step="100"
                value={overrideRentalInput}
                onChange={(event) => setOverrideRentalInput(event.target.value)}
                placeholder={t('committee.optionalPlaceholder')}
              />
            </label>
          </div>

          <label className="field">
            <span>{t('committee.reasonLabel')}</span>
            <textarea
              rows={3}
              value={committeeReason}
              onChange={(event) => setCommitteeReason(event.target.value)}
              placeholder={t('committee.reasonPlaceholder')}
            />
          </label>

          <div className="action-row">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void handleSaveExclusions()}
              disabled={busy}
            >
              {t('committee.saveExclusions')}
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => void handleApprove()}
              disabled={busy}
            >
              {t('committee.approveButton')}
            </button>
            <button
              type="button"
              className="button button-danger"
              onClick={() => void handleReject()}
              disabled={busy}
            >
              {t('committee.rejectButton')}
            </button>
          </div>
        </section>
      )}

      {whatIfScenario && (
        <section className="content-card no-print">
          <div className="result-heading">
            <div>
              <span className="data-badge">{t('whatIf.badge')}</span>
              <h2>{t('whatIf.title')}</h2>
              <p className="muted-copy">{t('whatIf.description')}</p>
            </div>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>{t('property.finishing')}</span>
              <select
                value={whatIfFinishing || subjectForEngine?.attributes.finishing || 'finished'}
                onChange={(event) => setWhatIfFinishing(event.target.value)}
              >
                <option value="unfinished">{t('property.unfinished')}</option>
                <option value="semi">{t('property.semi')}</option>
                <option value="finished">{t('property.finished')}</option>
                <option value="superLuxury">{t('property.superLuxury')}</option>
              </select>
            </label>
            <label className="field">
              <span>{t('property.usage')}</span>
              <select
                value={whatIfUsage || subjectForEngine?.usage || 'residential'}
                onChange={(event) => setWhatIfUsage(event.target.value)}
              >
                {usageTypes.map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`usage.${opt}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('property.metroProximity')}</span>
              <select
                value={whatIfMetro || subjectForEngine?.attributes.metroProximity || 'far'}
                onChange={(event) => setWhatIfMetro(event.target.value)}
              >
                <option value="far">{t('property.far')}</option>
                <option value="near">{t('property.near')}</option>
              </select>
            </label>
          </div>
          <div className="comparable-stats">
            <div>
              <span>{t('whatIf.scenarioMarket')}</span>
              <strong>
                {whatIfScenario.scenarioMarketValue !== null
                  ? formatCurrency(whatIfScenario.scenarioMarketValue, language)
                  : t('valuation.insufficient')}
              </strong>
            </div>
            <div>
              <span>{t('whatIf.delta')}</span>
              <strong dir="ltr">
                {whatIfScenario.marketDelta !== null
                  ? `${whatIfScenario.marketDelta >= 0 ? '+' : ''}${formatCurrency(whatIfScenario.marketDelta, language)}`
                  : '—'}
              </strong>
            </div>
            <div>
              <span>{t('whatIf.scenarioRent')}</span>
              <strong>
                {whatIfScenario.scenarioMonthlyRent !== null
                  ? formatCurrency(whatIfScenario.scenarioMonthlyRent, language)
                  : t('valuation.insufficient')}
              </strong>
            </div>
          </div>
        </section>
      )}

      <section className="content-card">
        <h2>{t('committee.auditTitle')}</h2>
        {auditEntries.length === 0 ? (
          <p className="muted-copy">{t('committee.auditEmpty')}</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('committee.auditAction')}</th>
                  <th scope="col">{t('committee.auditBy')}</th>
                  <th scope="col">{t('committee.auditTime')}</th>
                  <th scope="col">{t('committee.reasonLabel')}</th>
                </tr>
              </thead>
              <tbody>
                {auditEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{t(`auditAction.${entry.action}`, { defaultValue: entry.action })}</td>
                    <td>{entry.byName ?? entry.by}</td>
                    <td>
                      {entry.at
                        ? new Intl.DateTimeFormat(locale, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }).format(entry.at)
                        : '—'}
                    </td>
                    <td>{entry.reason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  )
}
