import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { isUsingEmulators } from '../lib/firebase'
import {
  listValuations,
  type ValuationStatus,
  type ValuationSummaryItem,
} from '../services/committee'

const statusTabs: readonly ValuationStatus[] = ['in_review', 'draft', 'approved', 'rejected']

export function ReviewQueuePage() {
  const { t, i18n } = useTranslation()
  const { session } = useAuth()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [statusFilter, setStatusFilter] = useState<ValuationStatus>('in_review')
  const [items, setItems] = useState<ValuationSummaryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!session) return
    let active = true
    setLoading(true)
    setError(false)
    void listValuations({
      entity: session.entity,
      role: session.role,
      uid: session.user.uid,
      status: statusFilter,
      max: 20,
    })
      .then((list) => {
        if (active) setItems(list)
      })
      .catch(() => {
        if (active) setError(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [session, statusFilter])

  const currencyFormatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  })

  return (
    <section className="page-stack">
      <div>
        {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('screen.reviewTitle')}</h1>
        <p className="muted-copy">{t('screen.reviewDescription')}</p>
      </div>

      <div className="tab-strip" role="tablist" aria-label={t('screen.reviewTitle')}>
        {statusTabs.map((status) => (
          <button
            key={status}
            type="button"
            role="tab"
            aria-selected={statusFilter === status}
            className={`tab-button${statusFilter === status ? ' is-active' : ''}`}
            onClick={() => setStatusFilter(status)}
          >
            {t(`status.${status}`)}
          </button>
        ))}
      </div>

      {error && <p className="alert alert-error">{t('common.error')}</p>}

      {loading ? (
        <section className="content-card">
          <p className="muted-copy">{t('common.loading')}</p>
        </section>
      ) : items.length === 0 ? (
        <section className="empty-panel">
          <div>
            <h2>{t('dashboard.reviewEmpty')}</h2>
            <p className="muted-copy">{t(`status.${statusFilter}`)}</p>
          </div>
        </section>
      ) : (
        <section className="content-card">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('property.type')}</th>
                  <th scope="col">{t('property.area')}</th>
                  <th scope="col">{t('valuation.marketValue')}</th>
                  <th scope="col">{t('valuation.monthlyRent')}</th>
                  <th scope="col">{t('committee.status')}</th>
                  <th scope="col">{t('committee.createdAt')}</th>
                  <th scope="col">{t('committee.action')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{t(`propertyType.${item.propertyType}`)}</td>
                    <td>{item.area}</td>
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
                      <span className={`status-badge status-badge--${item.status}`}>
                        {t(`status.${item.status}`)}
                      </span>
                    </td>
                    <td>
                      {item.createdAt
                        ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
                            item.createdAt,
                          )
                        : '—'}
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
        </section>
      )}
    </section>
  )
}
