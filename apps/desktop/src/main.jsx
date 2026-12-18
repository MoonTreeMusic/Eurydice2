import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App'
import { AuthProvider } from './hooks/useAuth'
import { apiClient, apiScopeFor } from '@eurydice/core'
import { createMsalAuthProvider } from './auth/msalBrowser'
import { applyCssVariables } from '@eurydice/theme'

// The colours live in the theme, not in the stylesheet.
applyCssVariables()

// The API validates `aud` against AZURE_API_AUDIENCE (api://<client-id>), so
// the scope has to carry that same resource URI.
const audience = import.meta.env.VITE_AZURE_API_AUDIENCE || `api://${import.meta.env.VITE_AZURE_CLIENT_ID}`

apiClient.configure({
  config: {
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000',
  },
  auth: createMsalAuthProvider({
    clientId: import.meta.env.VITE_AZURE_CLIENT_ID || '',
    tenantId: import.meta.env.VITE_AZURE_TENANT_ID || '',
    redirectUri: import.meta.env.VITE_AZURE_REDIRECT_URI || 'http://localhost:5173',
    scope: apiScopeFor(audience),
  }),
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>
)
