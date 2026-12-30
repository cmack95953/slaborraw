import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { reloadIfUpdated } from './lib/appUpdate'
import { bootNativeShell, isNativeApp } from './lib/native'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

void bootNativeShell()
void reloadIfUpdated()
window.setInterval(() => void reloadIfUpdated(), 60_000)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void reloadIfUpdated()
})

if ('serviceWorker' in navigator && !isNativeApp()) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).then((registration) => {
      void registration.update()
    })
  })
}
