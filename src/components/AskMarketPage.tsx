import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { ZoneStatRecord } from '../engine/analytics'
import { computeMarketQueryAnswer, type MarketQueryResult } from '../engine/marketQuery'
import { isUsingEmulators } from '../lib/firebase'
import { translateQuestionToFilter } from '../services/ai'
import { loadAllZoneStats } from '../services/government'

interface ChatEntry {
  id: string
  question: string
  usedAi: boolean
  answer: MarketQueryResult
}

export function AskMarketPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [zoneStats, setZoneStats] = useState<ZoneStatRecord[]>([])
  const [question, setQuestion] = useState('')
  const [history, setHistory] = useState<ChatEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    void loadAllZoneStats(800)
      .then(setZoneStats)
      .catch(() => setError(true))
  }, [])

  async function handleAsk(event: FormEvent) {
    event.preventDefault()
    if (!question.trim()) return
    setBusy(true)
    setError(false)
    try {
      const { filter, usedAi } = await translateQuestionToFilter(question)
      const answer = computeMarketQueryAnswer(filter, zoneStats)
      setHistory((prev) => [
        { id: `q-${Date.now()}`, question: question.trim(), usedAi, answer },
        ...prev,
      ])
      setQuestion('')
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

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
        <h1>{t('ask.title')}</h1>
        <p className="muted-copy">{t('ask.description')}</p>
      </div>

      <div className="result-notice">
        <span className="trust-icon" aria-hidden="true">✓</span>
        <span>{t('ask.safetyRule')}</span>
      </div>

      {error && <p className="alert alert-error">{t('common.error')}</p>}

      <form className="content-card" onSubmit={(event) => void handleAsk(event)}>
        <label className="field">
          <span>{t('ask.inputLabel')}</span>
          <input
            type="text"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={t('ask.placeholder')}
          />
        </label>
        <div className="action-row">
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? t('common.loading') : t('ask.submit')}
          </button>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => setQuestion(t('ask.exampleQuery'))}
          >
            {t('ask.useExample')}
          </button>
        </div>
      </form>

      {history.map((entry) => (
        <article className="content-card" key={entry.id}>
          <div className="result-heading">
            <h2>{entry.question}</h2>
            <span className="score-pill score-pill--medium">
              {entry.usedAi ? t('ask.aiFilter') : t('ask.localFilter')}
            </span>
          </div>
          <p className="muted-copy" dir="ltr">
            Filter: usage={entry.answer.filter.usage ?? 'all'} · deal={entry.answer.filter.deal ?? 'all'} · zone={entry.answer.filter.zoneHint}
          </p>

          {entry.answer.matchedRecords === 0 ? (
            <p className="alert alert-warning">{t('valuation.insufficient')}</p>
          ) : (
            <>
              <div className="comparable-stats">
                <div>
                  <span>{t('map.weightedMedian')}</span>
                  <strong>
                    {entry.answer.weightedAveragePrice !== null
                      ? currencyFormatter.format(entry.answer.weightedAveragePrice)
                      : '—'}
                  </strong>
                </div>
                <div>
                  <span>{t('map.recordCountLabel')}</span>
                  <strong>{entry.answer.matchedRecords}</strong>
                </div>
                <div>
                  <span>{t('admin.trend12m')}</span>
                  <strong dir="ltr">
                    {entry.answer.trend12MonthPercent !== null
                      ? `${entry.answer.trend12MonthPercent >= 0 ? '+' : ''}${entry.answer.trend12MonthPercent.toFixed(1)}%`
                      : '—'}
                  </strong>
                </div>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('map.selectedZone')}</th>
                      <th scope="col">{t('map.weightedMedian')}</th>
                      <th scope="col">{t('map.recordCountLabel')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entry.answer.zoneBreakdown.map((row) => (
                      <tr key={row.zoneId}>
                        <td>{row.zoneId}</td>
                        <td>{currencyFormatter.format(row.price)}</td>
                        <td>{row.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </article>
      ))}
    </section>
  )
}
