import { useEffect, useMemo, useState } from 'react'
import { latLng, latLngBounds } from 'leaflet'
import {
  CircleMarker,
  MapContainer,
  Polygon,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { useTranslation } from 'react-i18next'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { usageTypes, type DealType, type UsageType } from '../engine/types'
import { isUsingEmulators } from '../lib/firebase'
import {
  loadBuildingStatsForMap,
  loadMapZones,
  loadZoneStatsForFilter,
  type BuildingMarkerItem,
  type MapZonePolygon,
  type ZoneStatItem,
} from '../services/map'
import { MapControls } from './MapControls'

const mapPalette = ['#13a89e', '#0d8f87', '#173a62', '#b7791f', '#b42318'] as const

function colorForValue(value: number | undefined, min: number, max: number): string {
  if (value === undefined || !Number.isFinite(value)) return '#94a3b8'
  if (max <= min) return mapPalette[2]
  const ratio = Math.max(0, Math.min(0.999, (value - min) / (max - min)))
  const index = Math.floor(ratio * mapPalette.length)
  return mapPalette[index] ?? mapPalette[2]
}

function ZoomListener({ onZoomChange }: { onZoomChange: (zoom: number) => void }) {
  const map = useMapEvents({
    zoomend: () => onZoomChange(map.getZoom()),
  })
  useEffect(() => {
    onZoomChange(map.getZoom())
  }, [map, onZoomChange])
  return null
}

function MapTargetController({
  target,
  zones,
}: {
  target: { center: [number, number]; zoom: number } | null
  zones: MapZonePolygon[]
}) {
  const map = useMap()
  const [initialized, setInitialized] = useState(false)

  useEffect(() => {
    if (initialized || zones.length === 0) return
    const points = zones.flatMap((zone) =>
      (zone.rings[0] ?? []).map(([lng, lat]) => latLng(lat ?? 30, lng ?? 31.2)),
    )
    if (points.length > 0) {
      map.fitBounds(latLngBounds(points).pad(0.08), { maxZoom: 12 })
      setInitialized(true)
    }
  }, [initialized, map, zones])

  useEffect(() => {
    if (target) {
      map.setView(target.center, target.zoom)
    }
  }, [map, target])

  return null
}

export function PriceMapPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [usage, setUsage] = useState<UsageType>('residential')
  const [deal, setDeal] = useState<DealType>('sale')
  const [buildingTypeFilter, setBuildingTypeFilter] = useState<string>('all')
  const [zones, setZones] = useState<MapZonePolygon[]>([])
  const [zoneStats, setZoneStats] = useState<ZoneStatItem[]>([])
  const [buildingMarkers, setBuildingMarkers] = useState<BuildingMarkerItem[]>([])
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number>(0)
  const [selectedZoneId, setSelectedZoneId] = useState<string>('')
  const [zoomLevel, setZoomLevel] = useState<number>(11)
  const [mapTarget, setMapTarget] = useState<{ center: [number, number]; zoom: number } | null>(null)
  const [fullScreen, setFullScreen] = useState(false)
  const [tilesUnavailable, setTilesUnavailable] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const currencyFormatter = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'EGP',
        maximumFractionDigits: 0,
      }),
    [locale],
  )

  useEffect(() => {
    let active = true
    async function fetchZones() {
      try {
        const loadedZones = await loadMapZones()
        if (!active) return
        setZones(loadedZones)
        if (loadedZones[0]) setSelectedZoneId((prev) => prev || loadedZones[0].id)
      } catch {
        if (active) setError(true)
      }
    }
    void fetchZones()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(false)
    async function fetchStats() {
      try {
        const stats = await loadZoneStatsForFilter(usage, deal)
        if (!active) return
        setZoneStats(stats)
        setBuildingTypeFilter('all')
      } catch {
        if (active) setError(true)
      } finally {
        if (active) setLoading(false)
      }
    }
    void fetchStats()
    return () => {
      active = false
    }
  }, [usage, deal])

  const availableMonths = useMemo(() => {
    const months = [...new Set(zoneStats.map((item) => item.month))].sort()
    return months
  }, [zoneStats])

  useEffect(() => {
    if (availableMonths.length > 0) {
      setSelectedMonthIndex(availableMonths.length - 1)
    } else {
      setSelectedMonthIndex(0)
    }
  }, [availableMonths])

  const activeMonth = availableMonths[selectedMonthIndex] ?? ''

  const buildingTypeOptions = useMemo(() => {
    return [...new Set(zoneStats.map((item) => item.buildingType))].sort()
  }, [zoneStats])

  useEffect(() => {
    if (zoomLevel < 16 || !activeMonth) {
      setBuildingMarkers([])
      return
    }
    let active = true
    void loadBuildingStatsForMap(usage, deal, activeMonth)
      .then((markers) => {
        if (active) setBuildingMarkers(markers)
      })
      .catch(() => {
        if (active) setBuildingMarkers([])
      })
    return () => {
      active = false
    }
  }, [zoomLevel, usage, deal, activeMonth])

  const filteredBuildings = useMemo(() => {
    if (buildingTypeFilter === 'all') return buildingMarkers
    return buildingMarkers.filter((item) => item.buildingType === buildingTypeFilter)
  }, [buildingMarkers, buildingTypeFilter])

  const zoneSummaryByZone = useMemo(() => {
    const map = new Map<string, { avgPrice: number; count: number; method: string }>()
    const monthStats = zoneStats.filter(
      (item) =>
        item.month === activeMonth &&
        (buildingTypeFilter === 'all' || item.buildingType === buildingTypeFilter),
    )
    for (const zone of zones) {
      const matching = monthStats.filter((item) => item.zoneId === zone.id)
      if (matching.length === 0) continue
      const totalCount = matching.reduce((sum, item) => sum + item.count, 0)
      const weightedPrice =
        totalCount > 0
          ? matching.reduce(
              (sum, item) => sum + item.weightedMedianPricePerUnit * item.count,
              0,
            ) / totalCount
          : matching[0].weightedMedianPricePerUnit
      map.set(zone.id, {
        avgPrice: weightedPrice,
        count: totalCount,
        method: matching[0]?.method ?? 'weighted_median',
      })
    }
    return map
  }, [zones, zoneStats, activeMonth, buildingTypeFilter])

  const { minPrice, maxPrice } = useMemo(() => {
    const values = [...zoneSummaryByZone.values()].map((item) => item.avgPrice)
    if (values.length === 0) return { minPrice: 0, maxPrice: 0 }
    return { minPrice: Math.min(...values), maxPrice: Math.max(...values) }
  }, [zoneSummaryByZone])

  const selectedZone = zones.find((zone) => zone.id === selectedZoneId) ?? zones[0]
  const selectedZoneTrend = useMemo(() => {
    if (!selectedZone) return []
    return availableMonths.map((month) => {
      const matching = zoneStats.filter(
        (item) =>
          item.zoneId === selectedZone.id &&
          item.month === month &&
          (buildingTypeFilter === 'all' || item.buildingType === buildingTypeFilter),
      )
      const count = matching.reduce((sum, item) => sum + item.count, 0)
      const price =
        count > 0
          ? Math.round(
              matching.reduce(
                (sum, item) => sum + item.weightedMedianPricePerUnit * item.count,
                0,
              ) / count,
            )
          : 0
      return { month, price, count }
    })
  }, [selectedZone, availableMonths, zoneStats, buildingTypeFilter])

  function zoomToSelectedZoneBuildings() {
    if (!selectedZone?.rings[0]?.length) return
    const ring = selectedZone.rings[0]
    const avgLat = ring.reduce((sum, pt) => sum + (pt[1] ?? 0), 0) / ring.length
    const avgLng = ring.reduce((sum, pt) => sum + (pt[0] ?? 0), 0) / ring.length
    setMapTarget({ center: [avgLat, avgLng], zoom: 16 })
  }

  return (
    <section className={`page-stack${fullScreen ? ' map-fullscreen-active' : ''}`}>
      <div className="result-heading">
        <div>
          {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
          <p className="eyebrow">{t('brand.name')}</p>
          <h1>{t('screen.mapTitle')}</h1>
          <p className="muted-copy">{t('screen.mapDescription')}</p>
        </div>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => setFullScreen((current) => !current)}
        >
          {fullScreen ? t('map.exitFullScreen') : t('map.fullScreen')}
        </button>
      </div>

      {error && <p className="alert alert-error">{t('common.error')}</p>}

      <div className="map-filter-bar content-card">
        <label className="field">
          <span>{t('property.usage')}</span>
          <select value={usage} onChange={(event) => setUsage(event.target.value as UsageType)}>
            {usageTypes.map((option) => (
              <option key={option} value={option}>
                {t(`usage.${option}`)}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>{t('property.deal')}</span>
          <select value={deal} onChange={(event) => setDeal(event.target.value as DealType)}>
            <option value="sale">{t('property.sale')}</option>
            <option value="rent">{t('property.rent')}</option>
          </select>
        </label>

        <label className="field">
          <span>{t('property.buildingType')}</span>
          <select
            value={buildingTypeFilter}
            onChange={(event) => setBuildingTypeFilter(event.target.value)}
          >
            <option value="all">{t('map.allBuildingTypes')}</option>
            {buildingTypeOptions.map((option) => (
              <option key={option} value={option}>
                {t(`buildingType.${option}`)}
              </option>
            ))}
          </select>
        </label>

        <label className="field map-slider-field">
          <span>
            {t('map.month')}: <strong dir="ltr">{activeMonth || t('common.notAvailable')}</strong>
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, availableMonths.length - 1)}
            value={selectedMonthIndex}
            disabled={availableMonths.length <= 1}
            onChange={(event) => setSelectedMonthIndex(Number(event.target.value))}
          />
        </label>
      </div>

      <div className="map-layout-grid">
        <div className="content-card map-canvas-card">
          <div className="map-toolbar">
            <span className="score-pill score-pill--medium">
              {t('map.zoomLevel')}: {zoomLevel}
            </span>
            <span className="muted-copy">
              {zoomLevel >= 16 ? t('map.buildingsActive') : t('map.buildingsZoomHint')}
            </span>
            <button
              type="button"
              className="button button-secondary button-small"
              onClick={zoomToSelectedZoneBuildings}
              disabled={!selectedZone}
            >
              {t('map.zoomToBuildings')}
            </button>
          </div>

          <div className="price-map-container">
            <MapContainer center={[30.0, 31.2]} zoom={11} zoomControl={false}>
              <TileLayer
                eventHandlers={{ tileerror: () => setTilesUnavailable(true) }}
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MapControls />
              <ZoomListener onZoomChange={setZoomLevel} />
              <MapTargetController target={mapTarget} zones={zones} />

              {zones.map((zone) => {
                const stat = zoneSummaryByZone.get(zone.id)
                const color = colorForValue(stat?.avgPrice, minPrice, maxPrice)
                const positions = (zone.rings[0] ?? []).map(
                  ([lng, lat]) => [lat ?? 0, lng ?? 0] as [number, number],
                )
                const isSelected = selectedZone?.id === zone.id
                return (
                  <Polygon
                    key={zone.id}
                    positions={positions}
                    pathOptions={{
                      color: isSelected ? '#0b2545' : color,
                      fillColor: color,
                      fillOpacity: isSelected ? 0.45 : 0.28,
                      weight: isSelected ? 3 : 2,
                    }}
                    eventHandlers={{
                      click: () => setSelectedZoneId(zone.id),
                    }}
                  >
                    <Tooltip sticky>
                      <div>
                        <strong>{language === 'en' ? zone.nameEn : zone.nameAr}</strong>
                        <br />
                        {stat
                          ? `${currencyFormatter.format(stat.avgPrice)} · ${t('map.recordsCount', { count: stat.count })}`
                          : t('map.noZoneData')}
                      </div>
                    </Tooltip>
                  </Polygon>
                )
              })}

              {zoomLevel >= 16 &&
                filteredBuildings.map((building) => {
                  const color = colorForValue(
                    building.weightedMedianPricePerUnit,
                    minPrice,
                    maxPrice,
                  )
                  return (
                    <CircleMarker
                      key={building.id}
                      center={[building.lat, building.lng]}
                      radius={9}
                      pathOptions={{
                        color: '#ffffff',
                        fillColor: color,
                        fillOpacity: 0.95,
                        weight: 2,
                      }}
                    >
                      <Tooltip>
                        <div>
                          <strong dir="ltr">{building.buildingKey}</strong>
                          <br />
                          {currencyFormatter.format(building.weightedMedianPricePerUnit)}
                          <br />
                          {t('map.recordsCount', { count: building.count })}
                        </div>
                      </Tooltip>
                    </CircleMarker>
                  )
                })}
            </MapContainer>
            {tilesUnavailable && (
              <p className="map-warning" role="status">
                {t('map.tilesUnavailable')}
              </p>
            )}
          </div>

          <div className="map-legend">
            <span>{t('map.legend')}</span>
            <div className="map-legend-scale">
              <span>{minPrice > 0 ? currencyFormatter.format(minPrice) : '—'}</span>
              <div className="map-legend-swatches">
                {mapPalette.map((color) => (
                  <span key={color} style={{ backgroundColor: color }} />
                ))}
              </div>
              <span>{maxPrice > 0 ? currencyFormatter.format(maxPrice) : '—'}</span>
            </div>
            <span className="muted-copy">{t('map.methodWeightedMedian')}</span>
          </div>
        </div>

        <aside className="content-card map-sidebar-card">
          {loading ? (
            <p className="muted-copy">{t('common.loading')}</p>
          ) : selectedZone ? (
            <>
              <p className="eyebrow">{t('map.selectedZone')}</p>
              <h2>{language === 'en' ? selectedZone.nameEn : selectedZone.nameAr}</h2>
              {selectedZone.isSynthetic && (
                <span className="data-badge">{t('dashboard.dataLabel')}</span>
              )}
              <dl className="result-facts">
                <div>
                  <dt>{t('map.weightedMedian')}</dt>
                  <dd>
                    {zoneSummaryByZone.get(selectedZone.id)
                      ? currencyFormatter.format(
                          zoneSummaryByZone.get(selectedZone.id)!.avgPrice,
                        )
                      : t('common.notAvailable')}
                  </dd>
                </div>
                <div>
                  <dt>{t('map.recordCountLabel')}</dt>
                  <dd>{zoneSummaryByZone.get(selectedZone.id)?.count ?? 0}</dd>
                </div>
                <div>
                  <dt>{t('map.buildingsVisible')}</dt>
                  <dd>{zoomLevel >= 16 ? filteredBuildings.length : t('map.buildingsZoomHint')}</dd>
                </div>
              </dl>

              <h3>{t('map.zoneCriteria')}</h3>
              <ul className="source-list">
                {Object.entries(selectedZone.criteria).map(([key, val]) => (
                  <li key={key}>
                    {key}: {val}
                  </li>
                ))}
              </ul>

              {selectedZoneTrend.length > 0 && (
                <div className="map-trend-block">
                  <h3>{t('map.monthlyTrend')}</h3>
                  <div className="chart-frame" dir="ltr">
                    <ResponsiveContainer width="100%" height={180}>
                      <LineChart data={selectedZoneTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e4e9ef" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} width={54} />
                        <RechartsTooltip
                          formatter={(val) =>
                            typeof val === 'number' ? currencyFormatter.format(val) : String(val ?? '')
                          }
                        />
                        <Line
                          type="monotone"
                          dataKey="price"
                          stroke="#13a89e"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="muted-copy">{t('map.noZoneData')}</p>
          )}
        </aside>
      </div>
    </section>
  )
}
