import axios from 'axios'
import type { LoginRequest, TokenResponse, UserResponse } from '../types/auth'

export const TOKEN_STORAGE_KEY = 'sec_volvi_access_token'
export const EXPIRES_AT_STORAGE_KEY = 'sec_volvi_expires_at'
export const EXPIRES_AT_RIYADH_STORAGE_KEY = 'sec_volvi_expires_at_riyadh'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://127.0.0.1:8000'

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let onUnauthorizedCallback: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedCallback = handler
}

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status
    const requestUrl: string = error?.config?.url || ''
    if (status === 401 && !requestUrl.includes('/auth/login')) {
      onUnauthorizedCallback?.()
    }
    return Promise.reject(error)
  },
)

export const authApi = {
  async login(payload: LoginRequest): Promise<TokenResponse> {
    const { data } = await apiClient.post<TokenResponse>('/auth/login', payload)
    return data
  },

  async me(): Promise<UserResponse> {
    const { data } = await apiClient.get<UserResponse>('/auth/me')
    return data
  },
}

export const healthApi = {
  async check(): Promise<Record<string, string>> {
    const { data } = await apiClient.get<Record<string, string>>('/health')
    return data
  },
}
