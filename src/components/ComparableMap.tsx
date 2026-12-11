import { useEffect, useState } from 'react'
import { latLng, latLngBounds } from 'leaflet'
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet'
import { useTranslation } from 'react-i18next'
import { MapControls } from './MapControls'

export interface ComparableMapPoint {
  id: string
  lat: number
  lng: number
  sourceName: string
  pricePerUnit: number
}

interface ComparableMapProps {
  subject: [number, number]
  comparables: ComparableMapPoint[]
}

function FitMapBounds({ subject, comparables }: ComparableMapProps) {
  const map = useMap()

  useEffect(() => {
    const points = [latLng(subject[0], subject[1]), ...comparables.map((item) => latLng(item.lat, item.lng))]
    map.fitBounds(latLngBounds(points).pad(0.12), { maxZoom: 13 })
  }, [map, subject, comparables])

  return null
}

export function ComparableMap({ subject, comparables }: ComparableMapProps) {
  const { t, i18n } = useTranslation()
  const [tilesUnavailable, setTilesUnavailable] = useState(false)
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const formatter = new Intl.NumberFormat(language === 'en' ? 'en-EG' : 'ar-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  })

  return (
    <div className="location-map comparable-map">
      <MapContainer center={subject} zoom={10} zoomControl={false} scrollWheelZoom={false}>
        <TileLayer
          eventHandlers={{ tileerror: () => setTilesUnavailable(true) }}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapControls />
        <FitMapBounds subject={subject} comparables={comparables} />
        <CircleMarker
          center={subject}
          radius={10}
          pathOptions={{ color: '#ffffff', fillColor: '#0b2545', fillOpacity: 1, weight: 3 }}
        >
          <Tooltip>{t('property.location')}</Tooltip>
        </CircleMarker>
        {comparables.map((item) => (
          <CircleMarker
            center={[item.lat, item.lng]}
            key={item.id}
            radius={7}
            pathOptions={{ color: '#ffffff', fillColor: '#13a89e', fillOpacity: 1, weight: 2 }}
          >
            <Tooltip>
              {item.sourceName} · {formatter.format(item.pricePerUnit)}
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
      {tilesUnavailable && <p className="map-warning" role="status">{t('map.tilesUnavailable')}</p>}
    </div>
  )
}
