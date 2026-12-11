import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { propertyFormSchema, type PropertyFormValues } from '../engine/propertySchema'
import { buildingTypes, propertyTypes, usageTypes, type BuildingType, type PropertyType } from '../engine/types'
import { assessPropertyPhoto, type PhotoAssessmentResult } from '../services/ai'
import {
  readDraftQueue,
  removeOfflineDraft,
  syncOfflineDrafts,
  upsertOfflineDraft,
  type FieldInspectionDraft,
} from '../services/offlineQueue'

const buildingTypesByProperty: Record<PropertyType, readonly BuildingType[]> = {
  residential: ['apartment', 'villa', 'townhouse', 'duplex'],
  commercial: ['officeBuilding', 'retailUnit'],
  administrative: ['officeBuilding'],
  industrial: ['warehouse', 'industrialFacility'],
  hotel: ['hotel'],
  land: ['vacantLand'],
}

export function InspectPage() {
  const { t, i18n } = useTranslation()
  const { session } = useAuth()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )
  const [lat, setLat] = useState(30.012)
  const [lng, setLng] = useState(31.491)
  const [area, setArea] = useState('140')
  const [type, setType] = useState<PropertyType>('residential')
  const [buildingType, setBuildingType] = useState<BuildingType>('apartment')
  const [usage, setUsage] = useState<(typeof usageTypes)[number]>('residential')
  const [street, setStreet] = useState('')
  const [finishing, setFinishing] = useState<'unfinished' | 'semi' | 'finished' | 'superLuxury'>('finished')
  const [condition, setCondition] = useState<'excellent' | 'good' | 'fair' | 'poor'>('good')
  const [photoSuggestion, setPhotoSuggestion] = useState<PhotoAssessmentResult | null>(null)
  const [queuedPhotoCount, setQueuedPhotoCount] = useState(0)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [drafts, setDrafts] = useState<FieldInspectionDraft[]>(() => readDraftQueue())
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)

  const handleSync = useCallback(async () => {
    if (!session || !navigator.onLine) return
    setSyncing(true)
    setError(null)
    try {
      const result = await syncOfflineDrafts(session.user.uid, session.entity)
      setDrafts(result.drafts)
      if (result.syncedCount > 0 || result.skippedApprovedCount > 0) {
        setMessage(
          t('inspect.syncDone', {
            synced: result.syncedCount,
            skipped: result.skippedApprovedCount,
          }),
        )
      }
    } catch {
      setError(t('common.error'))
    } finally {
      setSyncing(false)
    }
  }, [session, t])

  useEffect(() => {
    function onOnline() {
      setIsOnline(true)
      void handleSync()
    }
    function onOffline() {
      setIsOnline(false)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [handleSync])

  function handleCaptureGps() {
    setError(null)
    if (!navigator.geolocation) {
      setError(t('inspect.gpsUnavailable'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLat(Number(position.coords.latitude.toFixed(6)))
        setLng(Number(position.coords.longitude.toFixed(6)))
        setMessage(t('inspect.gpsCaptured'))
      },
      () => {
        setError(t('inspect.gpsUnavailable'))
      },
    )
  }

  async function handlePhotoSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError(null)
    setPhotoSuggestion(null)
    if (!isOnline) {
      setQueuedPhotoCount((count) => count + 1)
      setMessage(t('inspect.photoQueuedOffline'))
      return
    }
    setPhotoBusy(true)
    try {
      const suggestion = await assessPropertyPhoto(file)
      setPhotoSuggestion(suggestion)
    } catch {
      setError(t('common.error'))
    } finally {
      setPhotoBusy(false)
    }
  }

  function applyPhotoSuggestion() {
    if (!photoSuggestion) return
    setFinishing(photoSuggestion.finishing)
    setCondition(photoSuggestion.condition)
    setMessage(t('inspect.suggestionApplied'))
  }

  function handleSaveDraft(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setMessage(null)

    const values: PropertyFormValues = {
      governorate: 'Cairo',
      district: '5th Settlement',
      street: street.trim() || 'Field inspection point',
      lat,
      lng,
      area: Number(area),
      type,
      buildingType,
      usage,
      floor: 'mid',
      finishing,
      view: 'street',
      buildingAge: 'mid',
      condition,
      metroProximity: 'far',
      amenities: [],
      attributes: {},
      ...(type === 'industrial' ? { areaBasis: 'built' as const } : {}),
      ...(type === 'hotel' ? { rooms: 25 } : {}),
    }

    const validated = propertyFormSchema.safeParse(values)
    if (!validated.success) {
      setError(t('property.areaError'))
      return
    }

    const draft: FieldInspectionDraft = {
      draftId: `fld-${Date.now()}`,
      updatedAt: Date.now(),
      values: validated.data,
      queuedPhotoCount,
      status: 'pending_sync',
    }
    const next = upsertOfflineDraft(draft)
    setDrafts(next)
    setQueuedPhotoCount(0)
    setMessage(t('inspect.draftSaved'))
    if (isOnline) {
      void handleSync()
    }
  }

  return (
    <section className="page-stack">
      <div className="result-heading">
        <div>
          <p className="eyebrow">{t('brand.name')}</p>
          <h1>{t('inspect.title')}</h1>
          <p className="muted-copy">{t('inspect.description')}</p>
        </div>
        <span className={`status-badge status-badge--${isOnline ? 'approved' : 'in_review'}`}>
          {isOnline ? t('inspect.online') : t('inspect.offline')}
        </span>
      </div>

      {error && <p className="alert alert-error">{error}</p>}
      {message && <p className="alert alert-success">{message}</p>}

      <div className="result-detail-grid">
        <form className="content-card" onSubmit={handleSaveDraft}>
          <h2>{t('inspect.formTitle')}</h2>
          <div className="action-row">
            <button type="button" className="button button-secondary" onClick={handleCaptureGps}>
              {t('inspect.captureGps')}
            </button>
            <span className="muted-copy" dir="ltr">
              {lat.toFixed(5)}, {lng.toFixed(5)}
            </span>
          </div>

          <div className="form-grid">
            <label className="field">
              <span>{t('property.type')}</span>
              <select
                value={type}
                onChange={(event) => {
                  const nextType = event.target.value as PropertyType
                  setType(nextType)
                  setBuildingType(buildingTypesByProperty[nextType][0] ?? buildingTypes[0])
                }}
              >
                {propertyTypes.map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`propertyType.${opt}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>{t('property.buildingType')}</span>
              <select
                value={buildingType}
                onChange={(event) => setBuildingType(event.target.value as BuildingType)}
              >
                {buildingTypesByProperty[type].map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`buildingType.${opt}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>{t('property.usage')}</span>
              <select
                value={usage}
                onChange={(event) => setUsage(event.target.value as (typeof usageTypes)[number])}
              >
                {usageTypes.map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`usage.${opt}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>{t('property.area')}</span>
              <input
                type="number"
                min="1"
                value={area}
                onChange={(event) => setArea(event.target.value)}
              />
            </label>

            <label className="field">
              <span>{t('property.finishing')}</span>
              <select
                value={finishing}
                onChange={(event) =>
                  setFinishing(
                    event.target.value as 'unfinished' | 'semi' | 'finished' | 'superLuxury',
                  )
                }
              >
                <option value="unfinished">{t('property.unfinished')}</option>
                <option value="semi">{t('property.semi')}</option>
                <option value="finished">{t('property.finished')}</option>
                <option value="superLuxury">{t('property.superLuxury')}</option>
              </select>
            </label>

            <label className="field">
              <span>{t('property.condition')}</span>
              <select
                value={condition}
                onChange={(event) =>
                  setCondition(
                    event.target.value as 'excellent' | 'good' | 'fair' | 'poor',
                  )
                }
              >
                <option value="excellent">{t('property.excellent')}</option>
                <option value="good">{t('property.good')}</option>
                <option value="fair">{t('property.fair')}</option>
                <option value="poor">{t('property.poor')}</option>
              </select>
            </label>
          </div>

          <label className="field">
            <span>{t('property.street')}</span>
            <input
              type="text"
              value={street}
              onChange={(event) => setStreet(event.target.value)}
            />
          </label>

          <div className="action-row">
            <button type="submit" className="button button-primary">
              {t('inspect.saveDraft')}
            </button>
          </div>
        </form>

        <section className="content-card">
          <h2>{t('inspect.photoTitle')}</h2>
          <p className="muted-copy">{t('inspect.photoPrivacy')}</p>
          <label className="field">
            <span>{t('inspect.choosePhoto')}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(event) => void handlePhotoSelected(event)}
            />
          </label>
          {photoBusy && <p className="muted-copy">{t('common.loading')}</p>}
          {queuedPhotoCount > 0 && (
            <p className="alert alert-warning">
              {t('inspect.queuedPhotosCount', { count: queuedPhotoCount })}
            </p>
          )}
          {photoSuggestion && (
            <div className="phase-note">
              <div>
                <p>
                  <strong>{t('property.finishing')}:</strong> {t(`property.${photoSuggestion.finishing}`)}
                  {' · '}
                  <strong>{t('property.condition')}:</strong> {t(`property.${photoSuggestion.condition}`)}
                </p>
                <p className="muted-copy">
                  {language === 'en' ? photoSuggestion.summaryEn : photoSuggestion.summaryAr}
                </p>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  onClick={applyPhotoSuggestion}
                >
                  {t('inspect.confirmSuggestion')}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="content-card">
        <div className="result-heading">
          <h2>{t('inspect.queueTitle')}</h2>
          <button
            type="button"
            className="button button-secondary"
            disabled={!isOnline || syncing}
            onClick={() => void handleSync()}
          >
            {syncing ? t('common.loading') : t('inspect.syncNow')}
          </button>
        </div>

        {drafts.length === 0 ? (
          <p className="muted-copy">{t('inspect.queueEmpty')}</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">{t('property.type')}</th>
                  <th scope="col">{t('property.area')}</th>
                  <th scope="col">{t('committee.status')}</th>
                  <th scope="col">{t('committee.action')}</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((draft) => (
                  <tr key={draft.draftId}>
                    <td dir="ltr">{draft.draftId}</td>
                    <td>{t(`propertyType.${draft.values.type}`)}</td>
                    <td>{draft.values.area}</td>
                    <td>
                      <span
                        className={`status-badge status-badge--${
                          draft.status === 'synced' ? 'approved' : 'in_review'
                        }`}
                      >
                        {t(`inspect.draftStatus_${draft.status}`)}
                      </span>
                    </td>
                    <td>
                      <div className="action-row">
                        {draft.syncedValuationId && (
                          <NavLink
                            className="button button-secondary button-small"
                            to={`/valuation/${draft.syncedValuationId}`}
                          >
                            {t('committee.openValuation')}
                          </NavLink>
                        )}
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          onClick={() => setDrafts(removeOfflineDraft(draft.draftId))}
                        >
                          {t('inspect.removeDraft')}
                        </button>
                      </div>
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
