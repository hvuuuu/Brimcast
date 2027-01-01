import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import './style.css'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Mode, State } from '../shared/types'
import { text } from './i18n'

const MODES: Mode[] = ['auto', 'fit', 'fill', 'stretch']      // đúng thứ tự phím M

function Hud() {
  const [s, setS] = useState<State | null>(null)
  useEffect(() => { void window.brimcast.get().then(setS); return window.brimcast.onState(setS) }, [])
  if (!s?.stats) return null
  const x = s.stats
  const t = text[s.settings.lang]
  return (
    <>
    {s.toast && <div className="hudbox toast">
      <strong>{t.modes[s.toast.mode]}</strong>
      <span className="steps">{MODES.map((m) => <span key={m} className={m === s.toast!.mode ? 'on' : ''}>{t.modes[m]}</span>)}</span>
    </div>}
    {s.offer && <div className="hudbox offer"><strong>{t.offerTitle}</strong><span>{t.offer(s.offer.height, s.offer.fps)}</span></div>}
    <div className="hudrow">
    {s.settings.hud && <div className="hudbox">
      <strong>{Math.round(x.shown)} fps</strong>
      <span>{x.w} × {x.h}{s.settings.preset === 'custom' && s.settings.custom.fps > 60 && `, ${t.gotFps(Math.round(x.rx))}`}</span>
      <span>{t.modes[x.mode]}{x.codec !== 'hls' && `, ${x.mbps.toFixed(1)} Mb/s`}{x.dropped > 0 && `, ${t.lost.toLowerCase()} ${x.dropped}`}</span>
    </div>}
    {s.settings.keys && (s.settings.hud || s.hint) && <div className="hudbox hudkeys">
      <span><kbd>M</kbd>{t.keyMode}: {t.modes[x.mode]}</span>
      <span><kbd>F</kbd>{t.fullscreen}</span>
      <span><kbd>S</kbd>{s.settings.hud ? t.hideStats : t.showStats}</span>
      <span><kbd>Esc</kbd>{t.keyShrink}</span>
      <span><kbd>H</kbd>{t.hideKeys}</span>
    </div>}
    </div>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Hud />)
