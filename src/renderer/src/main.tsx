import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { StoreProvider } from './lib/store'
import { WidgetApp } from './widget/WidgetApp'
import './styles.css'

// The same bundle serves the main window and the floating widget (#mini).
const isWidget = window.location.hash === '#mini'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isWidget ? (
      <WidgetApp />
    ) : (
      <StoreProvider>
        <App />
      </StoreProvider>
    )}
  </StrictMode>
)
