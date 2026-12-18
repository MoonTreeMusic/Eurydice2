import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { apiClient } from '@eurydice/core'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [account, setAccount] = useState(null)
  const [initError, setInitError] = useState(null)

  useEffect(() => {
    const init = async () => {
      try {
        await apiClient.initialize()
        const acc = apiClient.getAccount()

        if (acc) {
          setAccount(acc)
        }
        setIsAuthenticated(apiClient.isAuthenticated())
      } catch (error) {
        console.error('[Auth] Initialization failed:', error.message || error)
        setInitError(error.message || 'Authentication initialization failed. Check console for details.')
      } finally {
        setIsLoading(false)
      }
    }
    init()
  }, [])

  const login = useCallback(async () => {
    try {
      const success = await apiClient.login()
      if (success) {
        const acc = apiClient.getAccount()
        if (acc) {
          setAccount(acc)
        }
        setIsAuthenticated(true)
      }
      return success
    } catch (error) {
      console.error('Login callback error:', error)
      return false
    }
  }, [])

  const logout = useCallback(async () => {
    await apiClient.logout()
    setAccount(null)
    setIsAuthenticated(false)
  }, [])

  return (
    <AuthContext.Provider value={{ isAuthenticated, isLoading, account, login, logout, initError }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}

export { apiClient }