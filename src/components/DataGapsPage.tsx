import { useEffect, useMemo, useState } from 'react'
import { MapContainer, Polygon, TileLayer, Tooltip } from 'react-leaflet'
import { useTranslation } from 'react-i18next'
import { computeZoneDataGaps, type ZoneGapAssessment } from '../engine/analytics'
import { isUsingEmulators } from '../lib/firebase'
import { loadAllZoneStats } from '../services/government'
import { loadMapZones, type MapZonePolygon } from '../services/map'
import { MapControls } from './MapControls'

const gapColors: Record<ZoneGapAssessment['gapStatus'], string> = {
  covered: '#1e8e3e',
  low_records: '#b7791f',
  stale: '#d97706',
  no_data: '#b42318',
}

export function DataGapsPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'

  const [zones, setZones] = useState<MapZonePolygon[]>([])
  const [gaps, setGaps] = useState<ZoneGapAssessment[]>([])
  const [tilesUnavailable, setTilesUnavailable] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([loadMapZones(), loadAllZoneStats(800)])
      .then(([loadedZones, loadedStats]) => {
        if (!active) return
        setZones(loadedZones)
        setGaps(computeZoneDataGaps(loadedZones, loadedStats))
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

  const gapByZone = useMemo(() => new Map(gaps.map((item) => [item.zoneId, item])), [gaps])
  const coveredAreas = gaps.filter((item) => item.gapStatus === 'covered')

  return (
    <section className="page-stack">
      <div>
        {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('gaps.title')}</h1>
        <p className="muted-copy">{t('gaps.description')}</p>
      </div>

      {error && <p className="alert alert-error">{t('common.error')}</p>}

      <section className="content-card">
        <div className="price-map-container">
          <MapContainer center={[29.99, 31.2]} zoom={10} zoomControl={false}>
            <TileLayer
              eventHandlers={{ tileerror: () => setTilesUnavailable(true) }}
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapControls />
            {zones.map((zone) => {
              const gap = gapByZone.get(zone.id)
              const color = gap ? gapColors[gap.gapStatus] : '#94a3b8'
              const positions = (zone.rings[0] ?? []).map(
                ([lng, lat]) => [lat ?? 0, lng ?? 0] as [number, number],
              )
              return (
                <Polygon
                  key={zone.id}
                  positions={positions}
                  pathOptions={{ color, fillColor: color, fillOpacity: 0.35, weight: 2 }}
                >
                  <Tooltip sticky>
                    <div>
                      <strong>{language === 'en' ? zone.nameEn : zone.nameAr}</strong>
                      <br />
                      {gap
                        ? `${t(`gaps.status_${gap.gapStatus}`)} · ${t('gaps.priority')}: ${gap.priorityScore}`
                        : '—'}
                    </div>
                  </Tooltip>
                </Polygon>
              )
            })}
          </MapContainer>
          {tilesUnavailable && (
            <p className="map-warning" role="status">
              {t('map.tilesUnavailable')}
            </p>
          )}
        </div>
      </section>

      <section className="content-card">
        <h2>{t('gaps.coveredAreasTitle')}</h2>
        <p className="muted-copy">{t('gaps.uncoveredWarning')}</p>
        <ul className="source-list">
          {coveredAreas.map((area) => (
            <li key={area.zoneId}>
              {language === 'en' ? area.nameEn : area.nameAr} ({area.totalRecords})
            </li>
          ))}
        </ul>
      </section>

      <section className="content-card">
        <h2>{t('gaps.priorityTableTitle')}</h2>
        {loading ? (
          <p className="muted-copy">{t('common.loading')}</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('map.selectedZone')}</th>
                  <th scope="col">{t('map.recordCountLabel')}</th>
                  <th scope="col">{t('gaps.latestMonth')}</th>
                  <th scope="col">{t('gaps.priority')}</th>
                  <th scope="col">{t('committee.status')}</th>
                </tr>
              </thead>
              <tbody>
                {gaps.map((gap) => (
                  <tr key={gap.zoneId}>
                    <td>{language === 'en' ? gap.nameEn : gap.nameAr}</td>
                    <td>{gap.totalRecords}</td>
                    <td dir="ltr">{gap.latestMonth ?? '—'}</td>
                    <td>{gap.priorityScore}</td>
                    <td>
                      <span
                        className={`status-badge status-badge--${
                          gap.gapStatus === 'covered'
                            ? 'approved'
                            : gap.gapStatus === 'no_data'
                              ? 'rejected'
                              : 'in_review'
                        }`}
                      >
                        {t(`gaps.status_${gap.gapStatus}`)}
                      </span>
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
