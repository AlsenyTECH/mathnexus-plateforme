import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { installerRemonteeErreurs } from './surveillance'
import { enregistrerServiceWorker } from './pwa'
import './style/cahier.css'
import './index.css'
import './style/theme.css'
import './style/coquille.css'
import './style/nexus.css'
import './style/refonte.css'
import './style/simple.css'
import { appliquerPreferences, lirePreferences } from './preferences'

appliquerPreferences(lirePreferences()) // avant le premier affichage : pas d'éclair blanc en mode sombre
if (import.meta.env.PROD) {
  installerRemonteeErreurs()
  enregistrerServiceWorker()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
