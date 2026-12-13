import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  computeMarketRadar,
  computeZoneDataGaps,
  computeZoneMarketTrends,
  type ZoneDescriptor,
  type ZoneStatRecord,
} from '../engine/analytics'
import { isUsingEmulators } from '../lib/firebase'
import {
  loadAdminConfig,
  loadAllZoneStats,
  loadValuationsMetrics,
  loadZoneDescriptors,
  saveAdminConfig,
} from '../services/government'
import {
  estimatedDailyReadLimit,
  isHeavyActionBlocked,
  loadTodayUsage,
  type UsageSummary,
} from '../services/usage'

export function AdminPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [zones, setZones] = useState<ZoneDescriptor[]>([])
  const [zoneStats, setZoneStats] = useState<ZoneStatRecord[]>([])
  const [askingDiscount, setAskingDiscount] = useState('0.93')
  const [installmentRate, setInstallmentRate] = useState('')
  const [installmentRateSource, setInstallmentRateSource] = useState('team to confirm')
  const [installmentRateConfirmedAt, setInstallmentRateConfirmedAt] = useState('')
  const [outlierThreshold, setOutlierThreshold] = useState('25')
  const [radarThreshold, setRadarThreshold] = useState('10')
  const [poiEnabled, setPoiEnabled] = useState(false)
  const [zoneStatsUpdatedAt, setZoneStatsUpdatedAt] = useState<Date | null>(null)
  const [valuationMetrics, setValuationMetrics] = useState({
    totalLoaded: 0,
    approvedCount: 0,
    inReviewCount: 0,
  })
  const [loading, setLoading] = useState(true)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState(false)
  const [usage, setUsage] = useState<UsageSummary | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      loadAdminConfig(),
      loadZoneDescriptors(),
      loadAllZoneStats(800),
      loadValuationsMetrics(),
      loadTodayUsage(),
    ])
      .then(([cfg, loadedZones, loadedStats, metrics, todayUsage]) => {
        if (!active) return
        setAskingDiscount(String(cfg.askingDiscount))
        setInstallmentRate(
          cfg.installmentDiscountRateAnnual !== null
            ? String(cfg.installmentDiscountRateAnnual)
            : '',
        )
        setInstallmentRateSource(cfg.installmentDiscountRateSource)
        setInstallmentRateConfirmedAt(cfg.installmentDiscountRateConfirmedAt?.toISOString().slice(0, 10) ?? '')
        setOutlierThreshold(String(cfg.outlierThresholdPercent))
        setRadarThreshold(String(cfg.radarThresholdPercent))
        setPoiEnabled(cfg.poiEnrichmentEnabled)
        setZoneStatsUpdatedAt(cfg.zoneStatsUpdatedAt)
        setZones(loadedZones)
        setZoneStats(loadedStats)
        setValuationMetrics(metrics)
        setUsage(todayUsage)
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

  const radarPct = Number(radarThreshold) || 10
  const alerts = useMemo(
    () => computeMarketRadar(zoneStats, radarPct),
    [zoneStats, radarPct],
  )
  const trends = useMemo(() => computeZoneMarketTrends(zoneStats), [zoneStats])
  const gaps = useMemo(() => computeZoneDataGaps(zones, zoneStats), [zones, zoneStats])
  const staleZonesCount = gaps.filter(
    (item) => item.gapStatus === 'stale' || item.gapStatus === 'no_data',
  ).length

  async function handleSaveConfig(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    setError(false)
    const asking = Number(askingDiscount)
    const rate = installmentRate.trim() ? Number(installmentRate) : null
    const outlier = Number(outlierThreshold)
    const radar = Number(radarThreshold)
    if (
      !Number.isFinite(asking) ||
      asking <= 0 ||
      asking > 1 ||
      (rate !== null && (!Number.isFinite(rate) || rate < 0))
    ) {
      setError(true)
      return
    }
    try {
      await saveAdminConfig({
        askingDiscount: asking,
        installmentDiscountRateAnnual: rate,
        installmentDiscountRateSource: installmentRateSource.trim() || 'team to confirm',
        installmentDiscountRateConfirmedAt: installmentRateConfirmedAt ? new Date(`${installmentRateConfirmedAt}T00:00:00.000Z`) : null,
        outlierThresholdPercent: Number.isFinite(outlier) ? outlier : 25,
        radarThresholdPercent: Number.isFinite(radar) ? radar : 10,
        poiEnrichmentEnabled: poiEnabled,
      })
      setSaved(true)
    } catch {
      setError(true)
    }
  }

  return (
    <section className="page-stack">
      <div>
        {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('screen.adminTitle')}</h1>
        <p className="muted-copy">{t('screen.adminDescription')}</p>
      </div>

      {error && <p className="alert alert-error">{t('common.error')}</p>}
      {saved && <p className="alert alert-success">{t('admin.configSaved')}</p>}

      <div className="dashboard-stats-grid">
        <article className="result-stat-card">
          <span>{t('dashboard.statValuations')}</span>
          <strong>{valuationMetrics.totalLoaded}</strong>
        </article>
        <article className="result-stat-card">
          <span>{t('dashboard.statPending')}</span>
          <strong>{valuationMetrics.inReviewCount}</strong>
        </article>
        <article className="result-stat-card">
          <span>{t('admin.staleZones')}</span>
          <strong>{staleZonesCount}</strong>
        </article>
      </div>

      {usage && isHeavyActionBlocked(usage) && (
        <p className="alert alert-warning" role="alert">{t('common.usageWarning')}</p>
      )}
      <section className="content-card">
        <h2>{t('common.estimatedReadsToday', {
          reads: usage?.estimatedReads ?? 0,
          limit: estimatedDailyReadLimit,
        })}</h2>
        <p className="muted-copy">
          {t('common.estimatedWritesToday', { writes: usage?.estimatedWrites ?? 0 })}
        </p>
      </section>

      <section className="content-card">
        <h2>{t('admin.configTitle')}</h2>
        <p className="muted-copy">
          {t('admin.lastStatsRefresh')}:{' '}
          {zoneStatsUpdatedAt
            ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
                zoneStatsUpdatedAt,
              )
            : '—'}
        </p>
        <form onSubmit={(event) => void handleSaveConfig(event)}>
          <div className="form-grid">
            <label className="field">
              <span>{t('admin.askingDiscountLabel')}</span>
              <input
                type="number"
                step="0.01"
                min="0.1"
                max="1"
                value={askingDiscount}
                onChange={(event) => setAskingDiscount(event.target.value)}
              />
            </label>
            <label className="field">
              <span>{t('admin.installmentRateSourceLabel')}</span>
              <input value={installmentRateSource} onChange={(event) => setInstallmentRateSource(event.target.value)} />
            </label>
            <label className="field">
              <span>{t('admin.installmentRateDateLabel')}</span>
              <input type="date" value={installmentRateConfirmedAt} onChange={(event) => setInstallmentRateConfirmedAt(event.target.value)} />
            </label>
            <label className="field">
              <span>{t('admin.installmentRateLabel')}</span>
              <input
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={installmentRate}
                placeholder={t('admin.unconfirmedRate')}
                onChange={(event) => setInstallmentRate(event.target.value)}
              />
            </label>
            <label className="field">
              <span>{t('admin.outlierThresholdLabel')}</span>
              <input
                type="number"
                min="5"
                max="100"
                value={outlierThreshold}
                onChange={(event) => setOutlierThreshold(event.target.value)}
              />
            </label>
            <label className="field">
              <span>{t('admin.radarThresholdLabel')}</span>
              <input
                type="number"
                min="1"
                max="100"
                value={radarThreshold}
                onChange={(event) => setRadarThreshold(event.target.value)}
              />
            </label>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={poiEnabled}
              onChange={(event) => setPoiEnabled(event.target.checked)}
            />
            <span>{t('admin.enablePoi')}</span>
          </label>
          <div className="action-row">
            <button type="submit" className="button button-primary" disabled={loading}>
              {t('admin.saveConfig')}
            </button>
          </div>
        </form>
      </section>

      <section className="content-card">
        <h2>{t('admin.radarTitle')}</h2>
        <p className="muted-copy">{t('admin.radarDescription', { pct: radarPct })}</p>
        {alerts.length === 0 ? (
          <p className="muted-copy">{t('admin.radarEmpty')}</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('map.selectedZone')}</th>
                  <th scope="col">{t('property.usage')}</th>
                  <th scope="col">{t('property.deal')}</th>
                  <th scope="col">{t('map.month')}</th>
                  <th scope="col">{t('auditCheck.variance')}</th>
                </tr>
              </thead>
              <tbody>
                {alerts.slice(0, 15).map((alert) => (
                  <tr key={alert.id}>
                    <td>{alert.zoneId}</td>
                    <td>{t(`usage.${alert.usage}`)}</td>
                    <td>{t(`property.${alert.deal}`)}</td>
                    <td dir="ltr">
                      {alert.previousMonth} → {alert.latestMonth}
                    </td>
                    <td dir="ltr">
                      <span
                        className={`status-badge status-badge--${
                          alert.direction === 'up' ? 'in_review' : 'rejected'
                        }`}
                      >
                        {alert.changePercent >= 0 ? '+' : ''}
                        {alert.changePercent.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="content-card">
        <h2>{t('admin.trendsTitle')}</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('map.selectedZone')}</th>
                <th scope="col">{t('property.usage')}</th>
                <th scope="col">{t('property.deal')}</th>
                <th scope="col">{t('map.recordCountLabel')}</th>
                <th scope="col">{t('admin.trend12m')}</th>
              </tr>
            </thead>
            <tbody>
              {trends.slice(0, 12).map((trend) => (
                <tr key={`${trend.zoneId}-${trend.usage}-${trend.deal}`}>
                  <td>{trend.zoneId}</td>
                  <td>{t(`usage.${trend.usage}`)}</td>
                  <td>{t(`property.${trend.deal}`)}</td>
                  <td>{trend.recordCount}</td>
                  <td dir="ltr">
                    {trend.trend12MonthPercent !== null
                      ? `${trend.trend12MonthPercent >= 0 ? '+' : ''}${trend.trend12MonthPercent.toFixed(1)}%`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  )
}
