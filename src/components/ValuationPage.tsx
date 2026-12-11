import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { useTranslation } from 'react-i18next'
import { NavLink, useParams } from 'react-router-dom'
import { z } from 'zod'
import { factorKeys } from '../engine/types'
import { db, isUsingEmulators } from '../lib/firebase'
import { ComparableMap } from './ComparableMap'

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
})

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
}: {
  calculation: StoredCalculation
  titleKey: string
  subject: [number, number]
  monthlyRent?: number | null
  annualRent?: number | null
}) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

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
        <section className="result-panel result-map-panel">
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
            </tr>
          </thead>
          <tbody>
            {calculation.comparables.map((comparable) => (
              <tr key={comparable.id}>
                <td>{comparable.sourceName}{comparable.isSynthetic ? ` · ${t('dashboard.dataLabel')}` : ''}</td>
                <td>{formatCurrency(comparable.pricePerUnit, language)}</td>
                <td>{formatNumber(comparable.distanceKm, language)} {language === 'en' ? 'km' : 'كم'}</td>
                <td>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(comparable.observedAt))}</td>
                <td>
                  {comparable.paymentType === 'installment' && comparable.totalContractPrice && comparable.pvPrice
                    ? `${formatCurrency(comparable.totalContractPrice, language)} / ${formatCurrency(comparable.pvPrice, language)}`
                    : t('common.notApplicable')}
                </td>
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
  const { id } = useParams()
  const [result, setResult] = useState<StoredValuationResult | null>(null)
  const [subjectLocation, setSubjectLocation] = useState<[number, number] | null>(null)
  const [propertyType, setPropertyType] = useState<string>('residential')
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'

  useEffect(() => {
    let active = true
    async function loadResult() {
      if (!id) {
        setNotFound(true)
        setLoading(false)
        return
      }

      try {
        const snapshot = await getDoc(doc(db, 'valuations', id))
        if (!snapshot.exists()) {
          if (active) setNotFound(true)
          return
        }
        const valuation = snapshot.data()
        const parsed = resultSchema.safeParse(valuation.result)
        const input = inputSchema.safeParse(valuation.input)
        if (!parsed.success || !input.success) {
          if (active) setNotFound(true)
          return
        }
        if (active) {
          setResult(parsed.data)
          setSubjectLocation([input.data.lat, input.data.lng])
          setPropertyType(input.data.type)
        }
      } catch {
        if (active) setNotFound(true)
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadResult()
    return () => {
      active = false
    }
  }, [id])

  if (loading) return <LoadingResult />
  if (notFound || !result || !subjectLocation) {
    return (
      <section className="content-card">
        <p className="alert alert-error">{t('valuation.notFound')}</p>
        <NavLink className="button button-primary result-back" to="/">
          {t('valuation.backToDashboard')}
        </NavLink>
      </section>
    )
  }

  return (
    <section className="result-page">
      {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
      <div className="result-heading">
        <div>
          <p className="eyebrow">{t('brand.name')}</p>
          <h1>{t('valuation.title')}</h1>
          <p className="muted-copy">{t(`propertyType.${propertyType}`)}</p>
        </div>
        <NavLink className="button button-secondary" to="/">
          {t('valuation.backToDashboard')}
        </NavLink>
      </div>

      <div className="result-notice">
        <span className="trust-icon" aria-hidden="true">✓</span>
        <span>{t('onboarding.disclaimer')}</span>
      </div>

      {result.grossYield !== null && (
        <p className="result-panel">
          {t('valuation.grossYield')}: {new Intl.NumberFormat(language === 'en' ? 'en-EG' : 'ar-EG', {
            style: 'percent',
            maximumFractionDigits: 2,
          }).format(result.grossYield)}
          {' · '}
          {t('valuation.indicativeOnly')}
        </p>
      )}

      <EstimatePanel
        calculation={result.marketValue}
        titleKey="valuation.marketValue"
        subject={subjectLocation}
      />
      <EstimatePanel
        calculation={result.rentalValue}
        titleKey="valuation.rentalValue"
        subject={subjectLocation}
        monthlyRent={result.monthlyRentalValue}
        annualRent={result.annualRentalValue}
      />
    </section>
  )
}
