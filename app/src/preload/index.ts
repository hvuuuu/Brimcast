import { contextBridge, ipcRenderer } from 'electron'
import type { Api, State } from '../shared/types'

const api: Api = {
  get: () => ipcRenderer.invoke('get'),
  set: (p) => ipcRenderer.invoke('set', p),
  demo: (s) => ipcRenderer.invoke('demo', s),
  reconnect: () => ipcRenderer.invoke('reconnect'),
  dismiss: () => ipcRenderer.invoke('dismiss'),
  forgetPins: () => ipcRenderer.invoke('forget-pins'),
  saveLog: () => ipcRenderer.invoke('save-log'),
  openHelp: (w) => ipcRenderer.invoke('help', w),
  update: () => ipcRenderer.invoke('update'),
  control: (w) => ipcRenderer.invoke('control', w),
  press: (w) => ipcRenderer.invoke('press', w),
  barSize: (w, h) => ipcRenderer.send('bar-size', w, h),
  barOver: () => ipcRenderer.invoke('bar-over'),
  onState: (fn) => {
    const h = (_e: unknown, s: State): void => fn(s)
    ipcRenderer.on('state', h)
    return () => { ipcRenderer.removeListener('state', h) }
  }
}
contextBridge.exposeInMainWorld('brimcast', api)
