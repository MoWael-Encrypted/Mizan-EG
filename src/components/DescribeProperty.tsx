import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { egyptGovernorates } from '../data/egyptLocations'
import type { DescribedProperty } from '../engine/describeProperty'
import { describeProperty } from '../services/ai'

interface Recognition {
  lang: string
  interimResults: boolean
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start(): void
}

type RecognitionConstructor = new () => Recognition

function getRecognition(): RecognitionConstructor | undefined {
  const browser = window as unknown as {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
}

export function DescribeProperty({ onApply }: { onApply: (fields: DescribedProperty) => void }) {
  const { t, i18n } = useTranslation()
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [voiceError, setVoiceError] = useState(false)
  const [reading, setReading] = useState(false)
  const [result, setResult] = useState<{ fields: DescribedProperty; usedAi: boolean } | null>(null)
  const Speech = getRecognition()

  function listen() {
    if (!Speech) return
    const recognition = new Speech()
    recognition.lang = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'ar-EG'
    recognition.interimResults = false
    recognition.onresult = (event) => {
      const spoken = Array.from(event.results, (item) => item[0]?.transcript ?? '').join(' ')
      setText((current) => `${current} ${spoken}`.trim())
    }
    recognition.onend = () => setListening(false)
    recognition.onerror = () => {
      setListening(false)
      setVoiceError(true)
    }
    setVoiceError(false)
    setListening(true)
    recognition.start()
  }

  async function read() {
    setReading(true)
    try {
      const next = await describeProperty(text)
      setResult(next)
      onApply(next.fields)
    } finally {
      setReading(false)
    }
  }

  // Reuses the form's own option labels, so the tags match what the fields show.
  function label(key: string, value: unknown): string {
    if (key === 'buildingType') return t(`buildingType.${value}`)
    if (key === 'area') return `${value} m²`
    if (key === 'rooms') return `${t('property.rooms')}: ${value}`
    if (key === 'street') return String(value)
    if (key === 'governorate' || key === 'district') {
      const places = egyptGovernorates.flatMap((entry) => [entry, ...entry.districts])
      const place = places.find((entry) => entry.value === value)
      if (!place) return String(value)
      return i18n.resolvedLanguage?.startsWith('en') ? place.nameEn : place.nameAr
    }
    if (key === 'amenities') {
      return (value as string[]).map((item) => t(`property.${item}`)).join('، ')
    }
    if (key === 'floor') return `${t('property.floor')}: ${t(`property.${value}`)}`
    if (key === 'view') return t(`property.${value === 'street' ? 'streetView' : value}`)
    if (key === 'buildingAge') return t(`property.${value === 'mid' ? 'midAge' : value}`)
    if (key === 'metroProximity') return `${t('property.metroProximity')}: ${t(`property.${value}`)}`
    return t(`property.${value}`)
  }

  const entries = result ? Object.entries(result.fields).filter(([key]) => key !== 'type') : []

  return (
    <section className="describe-box">
      <h2>✨ {t('describe.title')}</h2>
      <p className="muted-copy">{t('describe.hint')}</p>
      <textarea
        value={text}
        aria-label={t('describe.title')}
        placeholder={t('describe.placeholder')}
        maxLength={600}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="describe-actions">
        {Speech && (
          <button type="button" onClick={listen} disabled={listening}>
            🎤 {listening ? t('describe.listening') : t('describe.voice')}
          </button>
        )}
        <button type="button" onClick={read} disabled={reading || !text.trim()}>
          {reading ? t('describe.reading') : t('describe.read')}
        </button>
      </div>
      {Speech && <p className="muted-copy"><small>{t('describe.voiceNote')}</small></p>}
      {voiceError && <p className="field-error">{t('describe.voiceError')}</p>}
      {result && (entries.length === 0 ? (
        <p className="field-error">{t('describe.nothing')}</p>
      ) : (
        <div role="status">
          <p><strong>{result.usedAi ? t('describe.ai') : t('describe.rules')}</strong></p>
          <div className="describe-result">
            {entries.map(([key, value]) => <span key={key}>{label(key, value)}</span>)}
          </div>
          <p className="muted-copy">{t('describe.next')}</p>
        </div>
      ))}
    </section>
  )
}
