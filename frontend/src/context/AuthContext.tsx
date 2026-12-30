import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  authApi,
  EXPIRES_AT_RIYADH_STORAGE_KEY,
  EXPIRES_AT_STORAGE_KEY,
  setUnauthorizedHandler,
  TOKEN_STORAGE_KEY,
} from '../lib/api'
import type { UserResponse } from '../types/auth'

interface AuthContextValue {
  user: UserResponse | null
  token: string | null
  expiresAtRiyadh: string | null
  isLoading: boolean
  isAuthenticated: boolean
  login: (username: string, password: string) => Promise<UserResponse>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

function clearStoredSession(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY)
  localStorage.removeItem(EXPIRES_AT_STORAGE_KEY)
  localStorage.removeItem(EXPIRES_AT_RIYADH_STORAGE_KEY)
}

function isTokenExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false
  const parsed = Date.parse(expiresAt)
  if (Number.isNaN(parsed)) return false
  return parsed <= Date.now()
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY),
  )
  const [expiresAtRiyadh, setExpiresAtRiyadh] = useState<string | null>(() =>
    localStorage.getItem(EXPIRES_AT_RIYADH_STORAGE_KEY),
  )
  const [user, setUser] = useState<UserResponse | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)),
  )

  const logout = useCallback(() => {
    clearStoredSession()
    setToken(null)
    setExpiresAtRiyadh(null)
    setUser(null)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(logout)
    return () => setUnauthorizedHandler(null)
  }, [logout])

  useEffect(() => {
    const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY)
    const storedExpiresAt = localStorage.getItem(EXPIRES_AT_STORAGE_KEY)

    if (!storedToken || isTokenExpired(storedExpiresAt)) {
      clearStoredSession()
      setToken(null)
      setExpiresAtRiyadh(null)
      setUser(null)
      setIsLoading(false)
      return
    }

    let cancelled = false
    authApi
      .me()
      .then((profile) => {
        if (!cancelled) {
          setUser(profile)
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearStoredSession()
          setToken(null)
          setExpiresAtRiyadh(null)
          setUser(null)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const res = await authApi.login({ username, password })
    localStorage.setItem(TOKEN_STORAGE_KEY, res.access_token)
    localStorage.setItem(EXPIRES_AT_STORAGE_KEY, res.expires_at)
    localStorage.setItem(EXPIRES_AT_RIYADH_STORAGE_KEY, res.expires_at_riyadh)
    setToken(res.access_token)
    setExpiresAtRiyadh(res.expires_at_riyadh)
    setUser(res.user)
    return res.user
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      expiresAtRiyadh,
      isLoading,
      isAuthenticated: Boolean(token && user),
      login,
      logout,
    }),
    [user, token, expiresAtRiyadh, isLoading, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
