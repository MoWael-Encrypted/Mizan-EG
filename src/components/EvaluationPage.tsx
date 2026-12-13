import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { runLeaveOneOutEvaluation, type LeaveOneOutEvaluationReport } from '../engine/evaluation'
import { loadMarketListingsForBatch } from '../services/government'
import { loadEngineConfig } from '../services/valuation'
import { isHeavyActionBlocked, loadTodayUsage } from '../services/usage'

function fmtPct(value: number | null): string {
  if (value === null) return '—'
  return `${(value * 100).toFixed(1)}%`
}

export function EvaluationPage() {
  const { t } = useTranslation()
  const [report, setReport] = useState<LeaveOneOutEvaluationReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [heavyBlocked, setHeavyBlocked] = useState(false)

  useEffect(() => {
    let active = true
    loadTodayUsage()
      .then((usage) => {
        if (isHeavyActionBlocked(usage)) {
          setHeavyBlocked(true)
          setLoading(false)
          return null
        }
        return Promise.all([loadMarketListingsForBatch(600), loadEngineConfig()])
      })
      .then((result) => {
        if (!result) return
        const [listings, config] = result
        if (!active) return
        setReport(runLeaveOneOutEvaluation(listings, config, { maxSamples: 180 }))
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
  }, [])

  return (
    <section className="page-stack">
      <div>
        <span className="data-badge">{t('evaluation.syntheticBadge')}</span>
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('evaluation.title')}</h1>
        <p className="muted-copy">{t('evaluation.description')}</p>
      </div>

      {heavyBlocked && <p className="alert alert-warning" role="alert">{t('common.usageWarning')}</p>}

      {error && <p className="alert alert-error">{t('common.error')}</p>}

      {loading ? (
        <section className="content-card">
          <p className="muted-copy">{t('common.loading')}</p>
        </section>
      ) : report ? (
        <>
          {report.isSynthetic && (
            <p className="alert alert-warning">{t('evaluation.syntheticNotice')}</p>
          )}

          <div className="dashboard-stats-grid">
            <article className="result-stat-card">
              <span>{t('evaluation.coverage')}</span>
              <strong>{fmtPct(report.overall.coverage)}</strong>
            </article>
            <article className="result-stat-card">
              <span>MdAPE</span>
              <strong>{fmtPct(report.overall.mdape)}</strong>
            </article>
            <article className="result-stat-card">
              <span>MAPE</span>
              <strong>{fmtPct(report.overall.mape)}</strong>
            </article>
            <article className="result-stat-card">
              <span>{t('evaluation.within10')}</span>
              <strong>{fmtPct(report.overall.within10)}</strong>
            </article>
            <article className="result-stat-card">
              <span>{t('evaluation.within20')}</span>
              <strong>{fmtPct(report.overall.within20)}</strong>
            </article>
            <article className="result-stat-card">
              <span>{t('evaluation.samples')}</span>
              <strong>{report.sampleCount}</strong>
            </article>
          </div>

          <section className="content-card">
            <h2>{t('evaluation.breakdownTitle')}</h2>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('property.type')}</th>
                    <th scope="col">{t('property.deal')}</th>
                    <th scope="col">{t('evaluation.samples')}</th>
                    <th scope="col">{t('evaluation.coverage')}</th>
                    <th scope="col">MdAPE</th>
                    <th scope="col">MAPE</th>
                    <th scope="col">±10%</th>
                    <th scope="col">±20%</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byTypeAndDeal.map((bucket) => (
                    <tr key={`${bucket.propertyType}-${bucket.deal}`}>
                      <td>{t(`propertyType.${bucket.propertyType}`)}</td>
                      <td>{t(`property.${bucket.deal}`)}</td>
                      <td>{bucket.total}</td>
                      <td dir="ltr">{fmtPct(bucket.coverage)}</td>
                      <td dir="ltr">{fmtPct(bucket.mdape)}</td>
                      <td dir="ltr">{fmtPct(bucket.mape)}</td>
                      <td dir="ltr">{fmtPct(bucket.within10)}</td>
                      <td dir="ltr">{fmtPct(bucket.within20)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </section>
  )
}
