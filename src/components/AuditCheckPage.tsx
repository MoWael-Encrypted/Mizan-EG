import { useEffect, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { checkOutliersBatch, type BatchAssetRow, type OutlierCheckItem } from '../engine/batch'
import type { ComparableListing, EngineConfig } from '../engine/types'
import { isUsingEmulators } from '../lib/firebase'
import { loadAdminConfig, loadMarketListingsForBatch } from '../services/government'
import { parseSpreadsheetRows, sampleOutlierCsv } from '../services/spreadsheet'
import { loadEngineConfig } from '../services/valuation'

export function AuditCheckPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [listings, setListings] = useState<ComparableListing[]>([])
  const [config, setConfig] = useState<EngineConfig | null>(null)
  const [thresholdPercent, setThresholdPercent] = useState(25)
  const [rows, setRows] = useState<BatchAssetRow[]>([])
  const [results, setResults] = useState<OutlierCheckItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([loadMarketListingsForBatch(600), loadEngineConfig(), loadAdminConfig()])
      .then(([loadedListings, engineCfg, adminCfg]) => {
        if (!active) return
        setListings(loadedListings)
        setConfig(engineCfg)
        setThresholdPercent(adminCfg.outlierThresholdPercent)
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

  function runCheck(inputRows: BatchAssetRow[], pct = thresholdPercent) {
    if (!config) return
    setRows(inputRows)
    setResults(
      checkOutliersBatch(inputRows, listings, config, {
        thresholdRatio: pct / 100,
      }),
    )
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError(false)
    try {
      const parsed = await parseSpreadsheetRows(file)
      runCheck(parsed)
    } catch {
      setError(true)
    }
  }

  async function handleLoadSample() {
    const file = new File([sampleOutlierCsv], 'sample-outliers.csv', { type: 'text/csv' })
    const parsed = await parseSpreadsheetRows(file)
    runCheck(parsed)
  }

  const currencyFormatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  })

  const flaggedCount = results.filter((item) => item.flagged).length
  const insufficientCount = results.filter((item) => item.status === 'insufficient_data').length

  return (
    <section className="page-stack">
      <div>
        {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('auditCheck.title')}</h1>
        <p className="muted-copy">{t('auditCheck.description')}</p>
      </div>

      {error && <p className="alert alert-error">{t('common.error')}</p>}

      <section className="content-card">
        <div className="form-grid">
          <label className="field">
            <span>{t('auditCheck.uploadLabel')}</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              disabled={loading || !config}
              onChange={(event) => void handleFileUpload(event)}
            />
          </label>
          <label className="field">
            <span>{t('auditCheck.thresholdLabel')}</span>
            <input
              type="number"
              min={5}
              max={100}
              value={thresholdPercent}
              onChange={(event) => {
                const next = Number(event.target.value) || 25
                setThresholdPercent(next)
                if (rows.length > 0) runCheck(rows, next)
              }}
            />
          </label>
        </div>
        <div className="action-row">
          <button
            type="button"
            className="button button-secondary"
            disabled={loading || !config}
            onClick={() => void handleLoadSample()}
          >
            {t('auditCheck.loadSample')}
          </button>
        </div>
      </section>

      {results.length > 0 && (
        <section className="content-card">
          <div className="comparable-stats">
            <div>
              <span>{t('import.totalRecords')}</span>
              <strong>{results.length}</strong>
            </div>
            <div>
              <span>{t('auditCheck.flaggedCount')}</span>
              <strong>{flaggedCount}</strong>
            </div>
            <div>
              <span>{t('auditCheck.insufficientCount')}</span>
              <strong>{insufficientCount}</strong>
            </div>
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">{t('auditCheck.assetLabel')}</th>
                  <th scope="col">{t('property.type')}</th>
                  <th scope="col">{t('auditCheck.declaredValue')}</th>
                  <th scope="col">{t('auditCheck.indicativeValue')}</th>
                  <th scope="col">{t('auditCheck.variance')}</th>
                  <th scope="col">{t('committee.status')}</th>
                </tr>
              </thead>
              <tbody>
                {results.map((item) => (
                  <tr key={item.rowId}>
                    <td dir="ltr">{item.rowId}</td>
                    <td>{item.label}</td>
                    <td>{t(`propertyType.${item.type}`)}</td>
                    <td>{currencyFormatter.format(item.declaredValue)}</td>
                    <td>
                      {item.estimatedValue !== null
                        ? currencyFormatter.format(item.estimatedValue)
                        : '—'}
                    </td>
                    <td dir="ltr">
                      {item.differencePercent !== null
                        ? `${item.differencePercent >= 0 ? '+' : ''}${item.differencePercent.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td>
                      <span
                        className={`status-badge status-badge--${
                          item.status === 'outlier'
                            ? 'rejected'
                            : item.status === 'ok'
                              ? 'approved'
                              : 'draft'
                        }`}
                      >
                        {t(`auditCheck.status_${item.status}`)}
                      </span>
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
