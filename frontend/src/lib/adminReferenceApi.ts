import { apiClient } from './api'
import type {
  SchemeTypeResponse,
  StageMasterResponse,
} from '../types/adminReference'

/**
 * Read-only Admin Reference APIs used by Phase 1 UDS Reference Importer (Preview Only).
 * No write endpoints are exposed here.
 */
export const adminReferenceApi = {
  async listStages(signal?: AbortSignal): Promise<StageMasterResponse[]> {
    const { data } = await apiClient.get<StageMasterResponse[]>(
      '/admin/stages',
      { signal },
    )
    return data
  },

  async listSchemeTypes(signal?: AbortSignal): Promise<SchemeTypeResponse[]> {
    const { data } = await apiClient.get<SchemeTypeResponse[]>(
      '/admin/scheme-types',
      { signal },
    )
    return data
  },
}
