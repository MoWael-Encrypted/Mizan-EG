import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { isUsingEmulators } from '../lib/firebase'
import {
  listValuations,
  loadPropertyRecord,
  type ValuationSummaryItem,
} from '../services/committee'

export function PropertyRecordPage() {
  const { id } = useParams()
  const { t, i18n } = useTranslation()
  const { session } = useAuth()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [property, setProperty] = useState<Record<string, unknown> | null>(null)
  const [history, setHistory] = useState<ValuationSummaryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    if (!id || !session) {
      setNotFound(true)
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    Promise.all([
      loadPropertyRecord(id),
      listValuations({
        entity: session.entity,
        role: session.role,
        uid: session.user.uid,
        propertyId: id,
        max: 20,
      }),
    ])
      .then(([prop, valuations]) => {
        if (!active) return
        if (!prop) {
          setNotFound(true)
          return
        }
        setProperty(prop)
        setHistory(valuations)
      })
      .catch(() => {
        if (active) setNotFound(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, session])

  if (loading) {
    return (
      <section className="content-card">
        <p className="muted-copy">{t('common.loading')}</p>
      </section>
    )
  }

  if (notFound || !property) {
    return (
      <section className="content-card">
        <p className="alert alert-error">{t('propertyRecord.notFound')}</p>
        <NavLink className="button button-primary" to="/">
          {t('screen.backHome')}
        </NavLink>
      </section>
    )
  }

  const currencyFormatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  })

  return (
    <section className="page-stack">
      <div className="result-heading">
        <div>
          {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
          <p className="eyebrow">{t('brand.name')}</p>
          <h1>{t('propertyRecord.title')}</h1>
          <p className="muted-copy" dir="ltr">
            {id}
          </p>
        </div>
        <NavLink className="button button-secondary" to="/">
          {t('valuation.backToDashboard')}
        </NavLink>
      </div>

      <section className="content-card">
        <h2>{t('property.details')}</h2>
        <dl className="result-facts">
          <div>
            <dt>{t('property.type')}</dt>
            <dd>{t(`propertyType.${String(property.type ?? 'residential')}`)}</dd>
          </div>
          <div>
            <dt>{t('property.buildingType')}</dt>
            <dd>{t(`buildingType.${String(property.buildingType ?? 'apartment')}`)}</dd>
          </div>
          <div>
            <dt>{t('property.usage')}</dt>
            <dd>{t(`usage.${String(property.usage ?? 'residential')}`)}</dd>
          </div>
          <div>
            <dt>{t('property.area')}</dt>
            <dd>{String(property.area ?? '—')}</dd>
          </div>
          <div>
            <dt>{t('property.governorate')}</dt>
            <dd>{String(property.governorate ?? '—')}</dd>
          </div>
          <div>
            <dt>{t('property.district')}</dt>
            <dd>{String(property.district ?? '—')}</dd>
          </div>
          <div>
            <dt>{t('property.street')}</dt>
            <dd>{String(property.street ?? '—')}</dd>
          </div>
          <div>
            <dt>{t('property.coordinates')}</dt>
            <dd dir="ltr">
              {typeof property.lat === 'number' && typeof property.lng === 'number'
                ? `${property.lat.toFixed(5)}, ${property.lng.toFixed(5)}`
                : '—'}
            </dd>
          </div>
        </dl>
      </section>

      <section className="content-card">
        <h2>{t('propertyRecord.historyTitle')}</h2>
        {history.length === 0 ? (
          <p className="muted-copy">{t('dashboard.empty')}</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('committee.createdAt')}</th>
                  <th scope="col">{t('committee.status')}</th>
                  <th scope="col">{t('valuation.marketValue')}</th>
                  <th scope="col">{t('valuation.monthlyRent')}</th>
                  <th scope="col">{t('committee.action')}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.createdAt
                        ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
                            item.createdAt,
                          )
                        : '—'}
                    </td>
                    <td>
                      <span className={`status-badge status-badge--${item.status}`}>
                        {t(`status.${item.status}`)}
                      </span>
                    </td>
                    <td>
                      {item.marketValueAmount !== null
                        ? currencyFormatter.format(item.marketValueAmount)
                        : t('valuation.insufficient')}
                    </td>
                    <td>
                      {item.monthlyRentAmount !== null
                        ? currencyFormatter.format(item.monthlyRentAmount)
                        : t('valuation.insufficient')}
                    </td>
                    <td>
                      <NavLink className="button button-secondary button-small" to={`/valuation/${item.id}`}>
                        {t('committee.openValuation')}
                      </NavLink>
                    </td>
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
