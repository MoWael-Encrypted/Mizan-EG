import { useState } from 'react'
import { CircleMarker, MapContainer, TileLayer, useMapEvents } from 'react-leaflet'
import { useTranslation } from 'react-i18next'
import { MapControls } from './MapControls'

interface LocationPickerProps {
  position: [number, number] | null
  onChange: (lat: number, lng: number) => void
}

function MapClickHandler({ onChange }: { onChange: LocationPickerProps['onChange'] }) {
  useMapEvents({
    click(event) {
      onChange(event.latlng.lat, event.latlng.lng)
    },
  })
  return null
}

export function LocationPicker({ position, onChange }: LocationPickerProps) {
  const { t } = useTranslation()
  const [tilesUnavailable, setTilesUnavailable] = useState(false)

  return (
    <div className="location-map">
      <MapContainer
        center={position ?? [30.0074, 31.4913]}
        zoom={12}
        zoomControl={false}
        scrollWheelZoom={false}
      >
        <TileLayer
          eventHandlers={{ tileerror: () => setTilesUnavailable(true) }}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapControls />
        <MapClickHandler onChange={onChange} />
        {position && (
          <CircleMarker
            center={position}
            radius={8}
            pathOptions={{
              color: '#ffffff',
              fillColor: '#13a89e',
              fillOpacity: 1,
              weight: 3,
            }}
          />
        )}
      </MapContainer>
      <p className="map-instructions">{t('property.locationInstructions')}</p>
      {tilesUnavailable && <p className="map-warning" role="status">{t('map.tilesUnavailable')}</p>}
    </div>
  )
}
