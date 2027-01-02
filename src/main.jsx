import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary'
import { tryReloadForStaleChunk } from './lib/chunkReload'

// After a deploy, open tabs may request deleted hashed chunks; reload once to pick up the new build.
window.addEventListener('vite:preloadError', (event) => {
  if (tryReloadForStaleChunk(event.payload, { force: true })) {
    event.preventDefault()
  }
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
