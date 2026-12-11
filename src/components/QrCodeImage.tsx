import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export function QrCodeImage({ value, alt }: { value: string; alt: string }) {
  const [dataUrl, setDataUrl] = useState<string>('')

  useEffect(() => {
    let active = true
    void QRCode.toDataURL(value, {
      width: 140,
      margin: 1,
      color: { dark: '#0b2545', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setDataUrl(url)
      })
      .catch(() => {
        if (active) setDataUrl('')
      })
    return () => {
      active = false
    }
  }, [value])

  if (!dataUrl) return null
  return <img className="qr-image" src={dataUrl} alt={alt} width={128} height={128} />
}
