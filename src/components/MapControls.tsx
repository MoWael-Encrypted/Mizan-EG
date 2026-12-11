import { useTranslation } from 'react-i18next'
import { useMap } from 'react-leaflet'

export function MapControls() {
  const { t } = useTranslation()
  const map = useMap()

  return (
    <div className="map-zoom-control">
      <button
        type="button"
        aria-label={t('map.zoomIn')}
        onClick={(event) => {
          event.stopPropagation()
          map.zoomIn()
        }}
      >
        +
      </button>
      <button
        type="button"
        aria-label={t('map.zoomOut')}
        onClick={(event) => {
          event.stopPropagation()
          map.zoomOut()
        }}
      >
        −
      </button>
    </div>
  )
}
