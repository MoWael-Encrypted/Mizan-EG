import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { type FactorKey } from '../engine/types'

export interface WaterfallStepInput {
  factor: FactorKey | 'base'
  before: number
  change: number
  after: number
}

const factorLabelKeys: Partial<Record<FactorKey, string>> = {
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

interface WaterfallDatum {
  name: string
  offset: number
  amount: number
  after: number
  change: number
  kind: 'base' | 'positive' | 'negative' | 'total'
}

export function WaterfallChart({ steps }: { steps: WaterfallStepInput[] }) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const data = useMemo<WaterfallDatum[]>(() => {
    const rows: WaterfallDatum[] = steps.map((step, index) => {
      const label =
        step.factor === 'base'
          ? t('valuation.base')
          : t(factorLabelKeys[step.factor] ?? `property.attribute.${step.factor}`)
      if (index === 0) {
        return {
          name: label,
          offset: 0,
          amount: Math.max(0, step.after),
          after: step.after,
          change: step.change,
          kind: 'base',
        }
      }
      const low = Math.min(step.before, step.after)
      const amount = Math.abs(step.change)
      return {
        name: label,
        offset: Math.max(0, low),
        amount,
        after: step.after,
        change: step.change,
        kind: step.change >= 0 ? 'positive' : 'negative',
      }
    })

    const last = steps.at(-1)
    if (last && steps.length > 1) {
      rows.push({
        name: t('valuation.value'),
        offset: 0,
        amount: Math.max(0, last.after),
        after: last.after,
        change: last.after,
        kind: 'total',
      })
    }
    return rows
  }, [steps, t])

  const currencyFormatter = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'EGP',
        maximumFractionDigits: 0,
      }),
    [locale],
  )

  const compactFormatter = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        notation: 'compact',
        maximumFractionDigits: 1,
      }),
    [locale],
  )

  if (data.length === 0) return null

  return (
    <div className="chart-frame" dir="ltr">
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data} margin={{ top: 10, right: 12, left: 6, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e4e9ef" />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5b6b7c' }} />
          <YAxis
            tickFormatter={(value: number) => compactFormatter.format(value)}
            tick={{ fontSize: 11, fill: '#5b6b7c' }}
            width={56}
          />
          <Tooltip
            formatter={(_val, _name, item) => {
              const payload = item?.payload as WaterfallDatum | undefined
              if (!payload) return ''
              return `${currencyFormatter.format(payload.after)} (${payload.change >= 0 ? '+' : ''}${currencyFormatter.format(payload.change)})`
            }}
          />
          <Bar dataKey="offset" stackId="wf" fill="transparent" isAnimationActive={false} />
          <Bar dataKey="amount" stackId="wf" radius={[6, 6, 0, 0]} isAnimationActive={false}>
            {data.map((entry, idx) => {
              const color =
                entry.kind === 'base'
                  ? '#173a62'
                  : entry.kind === 'positive'
                    ? '#13a89e'
                    : entry.kind === 'negative'
                      ? '#b42318'
                      : '#0b2545'
              return <Cell key={`${entry.name}-${idx}`} fill={color} />
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
