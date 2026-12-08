import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Installable app with an offline shell; only in the built site, so development always loads fresh files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
  })
} else if ('serviceWorker' in navigator) {
  // A worker left over from running a production build on this port would serve stale files to the dev server.
  void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
    if (!registrations.length) return
    await Promise.all(registrations.map((registration) => registration.unregister()))
    await Promise.all((await caches.keys()).map((key) => caches.delete(key)))
    location.reload()
  })
}
