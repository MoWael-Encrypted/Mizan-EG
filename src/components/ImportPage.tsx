import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { createCsvAdapter } from '../adapters/csvAdapter'
import { evaluateBatchQuality, type BatchQualitySummary } from '../engine/quality'
import { buildingTypes, propertyTypes, usageTypes, type ComparableListing } from '../engine/types'
import { extractListingFromAd, type AdExtractionResult } from '../services/ai'
import { importValidatedListings } from '../services/importListings'
import { isHeavyActionBlocked, loadTodayUsage } from '../services/usage'

export function ImportPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [previewListings, setPreviewListings] = useState<ComparableListing[]>([])
  const [summary, setSummary] = useState<BatchQualitySummary | null>(null)
  const [activeSchema, setActiveSchema] = useState<readonly string[]>(
    [],
  )
  const [activeNote, setActiveNote] = useState<string>('')
  const [importedCount, setImportedCount] = useState<number | null>(null)
  const [adText, setAdText] = useState('')
  const [adDraft, setAdDraft] = useState<AdExtractionResult | null>(null)
  const [adSourceUrl, setAdSourceUrl] = useState('https://example.invalid/manual-ad')
  const [adTermsConfirmed, setAdTermsConfirmed] = useState(false)
  const [adSaved, setAdSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [heavyBlocked, setHeavyBlocked] = useState(false)

  useEffect(() => {
    void loadTodayUsage()
      .then((usage) => setHeavyBlocked(isHeavyActionBlocked(usage)))
      .catch(() => setHeavyBlocked(true))
  }, [])

  async function handleExtractAd(event: FormEvent) {
    event.preventDefault()
    if (!adText.trim()) return
    setBusy(true)
    setError(false)
    setAdSaved(false)
    try {
      const extracted = await extractListingFromAd(adText)
      setAdDraft(extracted)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveAdListing() {
    if (heavyBlocked || !adDraft || !adTermsConfirmed) return
    setBusy(true)
    setError(false)
    try {
      const lat = adDraft.governorate === 'Giza' ? 29.972 : 30.012
      const lng = adDraft.governorate === 'Giza' ? 30.944 : 31.491
      const listing: ComparableListing = {
        id: `ad-${Date.now()}`,
        type: adDraft.type,
        usage: adDraft.usage,
        deal: adDraft.deal,
        buildingType: adDraft.buildingType,
        price: adDraft.price,
        priceType: 'asking',
        ...(adDraft.deal === 'rent' ? { rentPeriod: adDraft.rentPeriod ?? 'monthly' } : {}),
        paymentType: 'cash',
        area: adDraft.area,
        lat,
        lng,
        observedAt: new Date(),
        sourceType: 'ad',
        sourceName: 'Extracted Ad (Confirmed)',
        sourceUrl: adSourceUrl.trim() || 'https://example.invalid/manual-ad',
        collectionMethod: 'manual',
        sourceTermsChecked: true,
        isSynthetic: false,
        coordAccuracy: 'district',
        qualityFlags: [],
        attributes: {
          ...(adDraft.finishing ? { finishing: adDraft.finishing } : {}),
          ...(adDraft.floor ? { floor: adDraft.floor } : {}),
          ...(adDraft.view ? { view: adDraft.view } : {}),
        },
      }
      const res = await importValidatedListings([listing])
      if (res.importedCount > 0) {
        setAdSaved(true)
        setAdDraft(null)
        setAdText('')
        setAdTermsConfirmed(false)
      } else {
        setError(true)
      }
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  async function handleCsvUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setBusy(true)
    setError(false)
    setImportedCount(null)
    try {
      const text = await file.text()
      const csvAdapter = createCsvAdapter(text)
      const descriptor = csvAdapter.describe()
      const raw = await csvAdapter.fetch()
      const listings = csvAdapter.toListings(raw)
      const batchSummary = evaluateBatchQuality(listings)
      setPreviewListings(listings)
      setSummary(batchSummary)
      setActiveSchema(descriptor.schemaFields)
      setActiveNote(language === 'en' ? descriptor.notesEn : descriptor.notesAr)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveToFirestore() {
    if (heavyBlocked || previewListings.length === 0) return
    setBusy(true)
    setError(false)
    try {
      const result = await importValidatedListings(previewListings)
      setSummary(result.summary)
      setImportedCount(result.importedCount)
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
      {heavyBlocked && <p className="alert alert-warning" role="alert">{t('common.usageWarning')}</p>}
      <div>
        <span className="data-badge">{t('import.csvTitle')}</span>
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('screen.importTitle')}</h1>
        <p className="muted-copy">{t('screen.importDescription')}</p>
      </div>

      {error && <p className="alert alert-error">{t('common.error')}</p>}
      {importedCount !== null && (
        <p className="alert alert-success" role="status">
          {t('import.savedMessage', { count: importedCount })}
        </p>
      )}

      <div className="result-detail-grid import-source-grid">
        <section className="content-card import-source-card">
          <h2>{t('import.csvTitle')}</h2>
          <p className="muted-copy">{t('import.csvHint')}</p>
          <label className="field">
            <span>{t('import.chooseFile')}</span>
            <input type="file" accept=".csv,text/csv" onChange={(event) => void handleCsvUpload(event)} />
          </label>
          <p className="muted-copy">
            <strong>{t('import.schemaLabel')}:</strong>{' '}
            <span dir="ltr">{activeSchema.join(', ')}</span>
          </p>
        </section>
      </div>

      <section className="content-card">
        <h2>{t('import.adTitle')}</h2>
        <p className="muted-copy">{t('import.adHint')}</p>
        {adSaved && (
          <p className="alert alert-success" role="status">
            {t('import.adSaved')}
          </p>
        )}
        <form onSubmit={(event) => void handleExtractAd(event)}>
          <label className="field">
            <span>{t('import.adInputLabel')}</span>
            <textarea
              rows={3}
              value={adText}
              onChange={(event) => setAdText(event.target.value)}
              placeholder={t('import.adPlaceholder')}
            />
          </label>
          <div className="action-row">
            <button type="submit" className="button button-primary" disabled={busy}>
              {t('import.extractAd')}
            </button>
          </div>
        </form>

        {adDraft && (
          <div className="committee-panel">
            <p className="alert alert-warning">
              {adDraft.usedAi ? t('import.adConfirmAi') : t('import.adConfirmLocal')}
            </p>
            <div className="form-grid">
              <label className="field">
                <span>{t('property.type')}</span>
                <select
                  value={adDraft.type}
                  onChange={(event) =>
                    setAdDraft({ ...adDraft, type: event.target.value as AdExtractionResult['type'] })
                  }
                >
                  {propertyTypes.map((opt) => (
                    <option key={opt} value={opt}>
                      {t(`propertyType.${opt}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('property.usage')}</span>
                <select
                  value={adDraft.usage}
                  onChange={(event) =>
                    setAdDraft({ ...adDraft, usage: event.target.value as AdExtractionResult['usage'] })
                  }
                >
                  {usageTypes.map((opt) => (
                    <option key={opt} value={opt}>
                      {t(`usage.${opt}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('property.buildingType')}</span>
                <select
                  value={adDraft.buildingType}
                  onChange={(event) =>
                    setAdDraft({
                      ...adDraft,
                      buildingType: event.target.value as AdExtractionResult['buildingType'],
                    })
                  }
                >
                  {buildingTypes.map((opt) => (
                    <option key={opt} value={opt}>
                      {t(`buildingType.${opt}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('property.deal')}</span>
                <select
                  value={adDraft.deal}
                  onChange={(event) =>
                    setAdDraft({ ...adDraft, deal: event.target.value as 'sale' | 'rent' })
                  }
                >
                  <option value="sale">{t('property.sale')}</option>
                  <option value="rent">{t('property.rent')}</option>
                </select>
              </label>
              <label className="field">
                <span>{t('property.area')}</span>
                <input
                  type="number"
                  min="1"
                  value={adDraft.area}
                  onChange={(event) =>
                    setAdDraft({ ...adDraft, area: Number(event.target.value) || 1 })
                  }
                />
              </label>
              <label className="field">
                <span>{t('valuation.value')} (EGP)</span>
                <input
                  type="number"
                  min="1"
                  value={adDraft.price}
                  onChange={(event) =>
                    setAdDraft({ ...adDraft, price: Number(event.target.value) || 1 })
                  }
                />
              </label>
            </div>
            <label className="field">
              <span>{t('import.sourceUrlLabel')}</span>
              <input
                type="text"
                dir="ltr"
                value={adSourceUrl}
                onChange={(event) => setAdSourceUrl(event.target.value)}
              />
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={adTermsConfirmed}
                onChange={(event) => setAdTermsConfirmed(event.target.checked)}
              />
              <span>{t('import.confirmTerms')}</span>
            </label>
            <div className="action-row">
              <button
                type="button"
                className="button button-primary"
                disabled={heavyBlocked || busy || !adTermsConfirmed}
                onClick={() => void handleSaveAdListing()}
              >
                {t('import.confirmSaveAd')}
              </button>
            </div>
          </div>
        )}
      </section>

      {summary && (
        <section className="content-card">
          <div className="result-heading">
            <div>
              <h2>{t('import.previewTitle')}</h2>
              {activeNote && <p className="muted-copy">{activeNote}</p>}
            </div>
            <button
              type="button"
              className="button button-primary"
              onClick={() => void handleSaveToFirestore()}
              disabled={heavyBlocked || busy || summary.acceptedCount === 0}
            >
              {t('import.saveAccepted')}
            </button>
          </div>

          <div className="comparable-stats">
            <div>
              <span>{t('import.totalRecords')}</span>
              <strong>{summary.total}</strong>
            </div>
            <div>
              <span>{t('import.acceptedRecords')}</span>
              <strong>{summary.acceptedCount}</strong>
            </div>
            <div>
              <span>{t('import.rejectedRecords')}</span>
              <strong>{summary.rejectedCount}</strong>
            </div>
          </div>

          {summary.evaluations.length > 0 && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">{t('property.type')}</th>
                    <th scope="col">{t('property.deal')}</th>
                    <th scope="col">{t('property.area')}</th>
                    <th scope="col">{t('valuation.value')}</th>
                    <th scope="col">{t('committee.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.evaluations.map(({ listing, evaluation }) => (
                    <tr key={listing.id}>
                      <td dir="ltr">{listing.id}</td>
                      <td>{t(`propertyType.${listing.type}`)}</td>
                      <td>{t(`property.${listing.deal}`)}</td>
                      <td>{listing.area}</td>
                      <td>{currencyFormatter.format(listing.price)}</td>
                      <td>
                        {evaluation.accepted
                          ? t('import.valid')
                          : evaluation.flags.join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </section>
  )
}
