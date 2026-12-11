import { useEffect, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { evaluateStateAssetsBatch, type AssetReturnItem } from '../engine/batch'
import type { ComparableListing, EngineConfig } from '../engine/types'
import { isUsingEmulators } from '../lib/firebase'
import { loadMarketListingsForBatch } from '../services/government'
import { parseSpreadsheetRows, sampleStateAssetsCsv } from '../services/spreadsheet'
import { loadEngineConfig } from '../services/valuation'

export function StateAssetsPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [listings, setListings] = useState<ComparableListing[]>([])
  const [config, setConfig] = useState<EngineConfig | null>(null)
  const [results, setResults] = useState<AssetReturnItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([loadMarketListingsForBatch(600), loadEngineConfig()])
      .then(([loadedListings, engineCfg]) => {
        if (!active) return
        setListings(loadedListings)
        setConfig(engineCfg)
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
  }, [loadAttempt])

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file || !config) return
    setError(false)
    try {
      const parsed = await parseSpreadsheetRows(file)
      setResults(evaluateStateAssetsBatch(parsed, listings, config))
    } catch {
      setError(true)
    }
  }

  async function handleLoadSample() {
    if (!config) return
    const file = new File([sampleStateAssetsCsv], 'sample-state-assets.csv', { type: 'text/csv' })
    const parsed = await parseSpreadsheetRows(file)
    setResults(evaluateStateAssetsBatch(parsed, listings, config))
  }

  const currencyFormatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  })

  const totalAnnualGap = results.reduce(
    (sum, item) => sum + (item.annualGap !== null && item.annualGap > 0 ? item.annualGap : 0),
    0,
  )
  const chartData = results
    .filter((item) => item.status === 'evaluated')
    .slice(0, 8)
    .map((item) => ({
      name: item.rowId,
      currentAnnual: Math.round(item.currentMonthlyRent * 12),
      indicativeAnnual: Math.round(item.indicativeAnnualRent ?? 0),
    }))

  return (
    <section className="page-stack">
      <div>
        {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('assets.title')}</h1>
        <p className="muted-copy">{t('assets.description')}</p>
      </div>

      {error && (
        <div className="alert alert-error alert-with-action" role="alert">
          <span>{t('common.error')}</span>
          <button type="button" className="button button-secondary button-small" onClick={() => setLoadAttempt((value) => value + 1)}>
            {t('common.retry')}
          </button>
        </div>
      )}

      <section className="content-card">
        <label className="field">
          <span>{t('assets.uploadLabel')}</span>
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            disabled={loading || !config}
            onChange={(event) => void handleFileUpload(event)}
          />
        </label>
        <div className="action-row">
          <button
            type="button"
            className="button button-secondary"
            disabled={loading || !config}
            onClick={() => void handleLoadSample()}
          >
            {t('assets.loadSample')}
          </button>
        </div>
      </section>

      {results.length > 0 && (
        <>
          <section className="content-card">
            <div className="comparable-stats">
              <div>
                <span>{t('import.totalRecords')}</span>
                <strong>{results.length}</strong>
              </div>
              <div>
                <span>{t('assets.evaluatedCount')}</span>
                <strong>{results.filter((item) => item.status === 'evaluated').length}</strong>
              </div>
              <div>
                <span>{t('assets.totalAnnualGap')}</span>
                <strong>{currencyFormatter.format(totalAnnualGap)}</strong>
              </div>
            </div>

            {chartData.length > 0 && (
              <div className="chart-frame" dir="ltr">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e9ef" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} width={64} />
                    <Tooltip
                      formatter={(val) =>
                        typeof val === 'number' ? currencyFormatter.format(val) : String(val ?? '')
                      }
                    />
                    <Legend />
                    <Bar
                      dataKey="currentAnnual"
                      name={t('assets.currentAnnual')}
                      fill="#5b6b7c"
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="indicativeAnnual"
                      name={t('assets.indicativeAnnual')}
                      fill="#13a89e"
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">{t('auditCheck.assetLabel')}</th>
                    <th scope="col">{t('assets.currentMonthly')}</th>
                    <th scope="col">{t('valuation.monthlyRent')}</th>
                    <th scope="col">{t('assets.annualGap')}</th>
                    <th scope="col">{t('committee.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((item) => (
                    <tr key={item.rowId}>
                      <td dir="ltr">{item.rowId}</td>
                      <td>{item.label}</td>
                      <td>{currencyFormatter.format(item.currentMonthlyRent)}</td>
                      <td>
                        {item.indicativeMonthlyRent !== null
                          ? currencyFormatter.format(item.indicativeMonthlyRent)
                          : '—'}
                      </td>
                      <td>
                        {item.annualGap !== null
                          ? currencyFormatter.format(item.annualGap)
                          : '—'}
                      </td>
                      <td>
                        <span
                          className={`status-badge status-badge--${
                            item.status === 'evaluated' ? 'in_review' : 'draft'
                          }`}
                        >
                          {item.status === 'evaluated'
                            ? t('assets.ranked')
                            : t('valuation.insufficient')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </section>
  )
}
