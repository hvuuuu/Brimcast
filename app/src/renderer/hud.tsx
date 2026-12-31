import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import './style.css'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { State } from '../shared/types'
import { text } from './i18n'

function Hud() {
  const [s, setS] = useState<State | null>(null)
  useEffect(() => { void window.brimcast.get().then(setS); return window.brimcast.onState(setS) }, [])
  if (!s?.stats) return null
  const x = s.stats
  const t = text[s.settings.lang]
  return (
    <>
    {s.offer && <div className="hudbox offer"><strong>{t.offerTitle}</strong><span>{t.offer(s.offer.height, s.offer.fps)}</span></div>}
    <div className="hudrow">
    {s.settings.hud && <div className="hudbox">
      <strong>{Math.round(x.shown)} fps</strong>
      <span>{x.w} × {x.h}</span>
      <span>{t.modes[x.mode]}{x.codec !== 'hls' && `, ${x.mbps.toFixed(1)} Mb/s`}{x.dropped > 0 && `, ${t.lost.toLowerCase()} ${x.dropped}`}</span>
    </div>}
    {(s.settings.hud || s.hint) && <div className="hudbox hudkeys">
      <span><kbd>M</kbd>{t.keyMode}: {t.modes[x.mode]}</span>
      <span><kbd>F</kbd>{t.fullscreen}</span>
      <span><kbd>S</kbd>{t.keyStats}</span>
      <span><kbd>Esc</kbd>{t.keyShrink}</span>
    </div>}
    </div>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Hud />)
