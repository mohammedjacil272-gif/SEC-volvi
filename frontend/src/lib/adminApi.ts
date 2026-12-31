import { apiClient } from './api'
import type {
  AuditLogQueryParams,
  AuditLogResponse,
  CorrectionRequestResolve,
  CorrectionRequestResponse,
  SchemeTypeResponse,
  StageMasterCreate,
  StageMasterResponse,
  StageMasterUpdate,
  SystemSettingResponse,
  SystemSettingUpdate,
  TemplateStageItemInput,
} from '../types/admin'

export const adminApi = {
  // Stage Master
  async listStages(signal?: AbortSignal): Promise<StageMasterResponse[]> {
    const { data } = await apiClient.get<StageMasterResponse[]>(
      '/admin/stages',
      { signal },
    )
    return data
  },

  async createStage(payload: StageMasterCreate): Promise<StageMasterResponse> {
    const { data } = await apiClient.post<StageMasterResponse>(
      '/admin/stages',
      payload,
    )
    return data
  },

  async updateStage(
    stageId: string,
    payload: StageMasterUpdate,
  ): Promise<StageMasterResponse> {
    const { data } = await apiClient.patch<StageMasterResponse>(
      `/admin/stages/${stageId}`,
      payload,
    )
    return data
  },

  // Scheme Types & Templates
  async listSchemeTypes(signal?: AbortSignal): Promise<SchemeTypeResponse[]> {
    const { data } = await apiClient.get<SchemeTypeResponse[]>(
      '/admin/scheme-types',
      { signal },
    )
    return data
  },

  async replaceTemplateStages(
    schemeTypeId: string,
    stages: TemplateStageItemInput[],
  ): Promise<SchemeTypeResponse> {
    const { data } = await apiClient.put<SchemeTypeResponse>(
      `/admin/scheme-types/${schemeTypeId}/template-stages`,
      stages,
    )
    return data
  },

  // Correction Requests (CON-05)
  async listCorrectionRequests(
    status?: string,
    signal?: AbortSignal,
  ): Promise<CorrectionRequestResponse[]> {
    const { data } = await apiClient.get<CorrectionRequestResponse[]>(
      '/correction-requests',
      {
        params: status ? { status } : undefined,
        signal,
      },
    )
    return data
  },

  async resolveCorrectionRequest(
    requestId: string,
    payload: CorrectionRequestResolve,
  ): Promise<CorrectionRequestResponse> {
    const { data } = await apiClient.post<CorrectionRequestResponse>(
      `/correction-requests/${requestId}/resolve`,
      payload,
    )
    return data
  },

  // Audit Log
  async queryAuditLog(
    params: AuditLogQueryParams,
    signal?: AbortSignal,
  ): Promise<AuditLogResponse[]> {
    const clean: Record<string, string | number> = {}
    if (params.action?.trim()) clean.action = params.action.trim()
    if (params.entity_type?.trim()) clean.entity_type = params.entity_type.trim()
    if (params.entity_id?.trim()) clean.entity_id = params.entity_id.trim()
    if (params.scheme_id?.trim()) clean.scheme_id = params.scheme_id.trim()
    if (params.actor_username?.trim())
      clean.actor_username = params.actor_username.trim()
    if (params.date_from?.trim()) clean.date_from = params.date_from.trim()
    if (params.date_to?.trim()) clean.date_to = params.date_to.trim()
    if (typeof params.limit === 'number') clean.limit = params.limit
    if (typeof params.offset === 'number') clean.offset = params.offset

    const { data } = await apiClient.get<AuditLogResponse[]>(
      '/admin/audit-log',
      { params: clean, signal },
    )
    return data
  },

  // Settings
  async listSettings(signal?: AbortSignal): Promise<SystemSettingResponse[]> {
    const { data } = await apiClient.get<SystemSettingResponse[]>(
      '/admin/settings',
      { signal },
    )
    return data
  },

  async overrideSetting(
    key: string,
    payload: SystemSettingUpdate,
  ): Promise<SystemSettingResponse> {
    const { data } = await apiClient.put<SystemSettingResponse>(
      `/admin/settings/${encodeURIComponent(key)}`,
      payload,
    )
    return data
  },
}
