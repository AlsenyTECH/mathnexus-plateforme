import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Chaque test part d'une page vide (sans « globals », Testing Library ne nettoie pas tout seul).
afterEach(() => cleanup())
