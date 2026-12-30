import { apiClient } from './api'
import type {
  BulkStageActionRequest,
  BulkStageActionResponse,
  EarlyCloseRequest,
  InsertStageRequest,
  SchemeDetailResponse,
  SchemeListResponse,
  SchemeMetricsDetailResponse,
  SchemeStageResponse,
  SchemesQueryParams,
  StageActionRequest,
  StageEndAndNextResponse,
  StageEndResponse,
} from '../types/schemes'

export const schemesApi = {
  async list(
    params: SchemesQueryParams,
    signal?: AbortSignal,
  ): Promise<SchemeListResponse> {
    const cleanParams: Record<string, string | number | boolean> = {}

    if (params.scheme_no?.trim()) cleanParams.scheme_no = params.scheme_no.trim()
    if (params.scheme_type?.trim())
      cleanParams.scheme_type = params.scheme_type.trim()
    if (params.lifecycle_status?.trim())
      cleanParams.lifecycle_status = params.lifecycle_status.trim()
    if (params.contractor_code?.trim())
      cleanParams.contractor_code = params.contractor_code.trim()
    if (params.current_stage_code?.trim())
      cleanParams.current_stage_code = params.current_stage_code.trim()
    if (params.reassigned_only) cleanParams.reassigned_only = true
    if (params.search?.trim()) cleanParams.search = params.search.trim()
    if (typeof params.limit === 'number') cleanParams.limit = params.limit
    if (typeof params.offset === 'number') cleanParams.offset = params.offset

    const { data } = await apiClient.get<SchemeListResponse>('/schemes', {
      params: cleanParams,
      signal,
    })
    return data
  },

  async getDetail(
    schemeId: string,
    signal?: AbortSignal,
  ): Promise<SchemeDetailResponse> {
    const { data } = await apiClient.get<SchemeDetailResponse>(
      `/schemes/${schemeId}`,
      { signal },
    )
    return data
  },

  async getMetrics(
    schemeId: string,
    assignmentId?: string,
    signal?: AbortSignal,
  ): Promise<SchemeMetricsDetailResponse> {
    const { data } = await apiClient.get<SchemeMetricsDetailResponse>(
      `/schemes/${schemeId}/metrics`,
      {
        params: assignmentId ? { assignment_id: assignmentId } : undefined,
        signal,
      },
    )
    return data
  },

  async startStage(
    schemeStageId: string,
    payload: StageActionRequest = {},
  ): Promise<SchemeStageResponse> {
    const { data } = await apiClient.post<SchemeStageResponse>(
      `/stages/${schemeStageId}/start`,
      payload,
    )
    return data
  },

  async endStage(
    schemeStageId: string,
    payload: StageActionRequest = {},
  ): Promise<StageEndResponse> {
    const { data } = await apiClient.post<StageEndResponse>(
      `/stages/${schemeStageId}/end`,
      payload,
    )
    return data
  },

  async endAndNextStage(
    schemeStageId: string,
    payload: StageActionRequest = {},
  ): Promise<StageEndAndNextResponse> {
    const { data } = await apiClient.post<StageEndAndNextResponse>(
      `/stages/${schemeStageId}/end-and-next`,
      payload,
    )
    return data
  },

  async bulkStageAction(
    payload: BulkStageActionRequest,
  ): Promise<BulkStageActionResponse> {
    const { data } = await apiClient.post<BulkStageActionResponse>(
      '/stages/bulk-action',
      payload,
    )
    return data
  },

  async insertStage(
    schemeId: string,
    payload: InsertStageRequest,
  ): Promise<SchemeStageResponse> {
    const { data } = await apiClient.post<SchemeStageResponse>(
      `/schemes/${schemeId}/stages`,
      payload,
    )
    return data
  },

  async earlyClose(
    schemeId: string,
    payload: EarlyCloseRequest,
  ): Promise<SchemeDetailResponse> {
    const { data } = await apiClient.post<SchemeDetailResponse>(
      `/schemes/${schemeId}/early-close`,
      payload,
    )
    return data
  },
}
