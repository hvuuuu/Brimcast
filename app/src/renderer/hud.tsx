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
    {s.settings.hud && <div className="hudbox">
      <strong>{Math.round(x.shown)} fps</strong>
      <span>{x.w} × {x.h}</span>
      <span>{t.modes[x.mode]}{x.codec !== 'hls' && `, ${x.mbps.toFixed(1)} Mb/s`}{x.dropped > 0 && `, ${t.lost.toLowerCase()} ${x.dropped}`}</span>
    </div>}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Hud />)
