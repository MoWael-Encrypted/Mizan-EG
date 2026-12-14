import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isCovered, predictPrice, type PriceModelInput } from '../engine/priceModel'
import type { DealType, SubjectProperty } from '../engine/types'

type Model = typeof import('../../models/price-model.json')

interface Props {
  subject: SubjectProperty
  askingDiscount: number
  marketValue: number | null
  monthlyRent: number | null
}

/** A second, experimental opinion from the trained model. It never changes the engine's value. */
export function ModelEstimate({ subject, askingDiscount, marketValue, monthlyRent }: Props) {
  const { t, i18n } = useTranslation()
  const [model, setModel] = useState<Model | null>(null)

  useEffect(() => {
    // Loaded on demand so the model is not part of the first page load.
    void import('../../models/price-model.json').then((loaded) => setModel(loaded.default as Model))
  }, [])

  if (!model) return null

  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-EG' : 'ar-EG'
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 })
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' })
  const plain = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })

  const rooms = subject.rooms ?? Number(subject.attributes.bedrooms)
  const estimate = (deal: DealType) => {
    const input: PriceModelInput = {
      deal,
      type: subject.type,
      buildingType: subject.buildingType,
      area: subject.area,
      lat: subject.lat,
      lng: subject.lng,
      rooms: rooms > 0 ? rooms : undefined,
      finishing: subject.attributes.finishing,
    }
    if (!isCovered(model.coverage, input)) return null
    // Trained on asking prices, so apply the same discount the engine applies to them.
    return predictPrice(model, input) * askingDiscount
  }

  const rows = [
    { deal: 'sale' as const, label: t('valuation.marketValue'), value: estimate('sale'), engine: marketValue },
    { deal: 'rent' as const, label: t('valuation.monthlyRent'), value: estimate('rent'), engine: monthlyRent },
  ].filter((row) => row.value !== null)

  return (
    <section className="result-panel model-panel">
      <div className="result-panel-heading">
        <h2>{t('model.title')}</h2>
        <span className="score-pill score-pill--medium">{t('model.experimental')}</span>
      </div>
      {rows.length === 0 ? (
        <p className="muted-copy">{t('model.notCovered')}</p>
      ) : (
        <>
          <dl className="result-facts">
            {rows.map((row) => {
              const errors = [model.evaluation.randomSplit, model.evaluation.newLocations]
                .map((report) => report[row.deal].modelMedianErrorPct)
              return (
                <div key={row.deal}>
                  <dt>{row.label}</dt>
                  <dd>
                    <strong>{money.format(row.value!)}</strong>
                    {row.engine !== null && (
                      <span> · {t('model.difference', { value: percent.format(row.value! / row.engine - 1) })}</span>
                    )}
                    <small>
                      {t('model.error', {
                        low: plain.format(Math.min(...errors)),
                        high: plain.format(Math.max(...errors)),
                      })}
                    </small>
                  </dd>
                </div>
              )
            })}
          </dl>
          <p className="muted-copy">{t('model.note', { rows: plain.format(model.rows) })}</p>
        </>
      )}
    </section>
  )
}
