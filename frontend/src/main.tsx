import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { installerRemonteeErreurs } from './surveillance'
import './style/cahier.css'
import './index.css'

if (import.meta.env.PROD) installerRemonteeErreurs()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
