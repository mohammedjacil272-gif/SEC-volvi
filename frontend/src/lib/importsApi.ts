import { apiClient } from './api'
import type {
  ImportBatchDetailResponse,
  ImportBatchesQueryParams,
  ImportBatchSummaryResponse,
  ImportLockResponse,
  ImportMappingProfileResponse,
  ImportUnlockRequest,
} from '../types/imports'

export const importsApi = {
  async getLock(signal?: AbortSignal): Promise<ImportLockResponse> {
    const { data } = await apiClient.get<ImportLockResponse>('/imports/lock', {
      signal,
    })
    return data
  },

  async unlock(payload: ImportUnlockRequest): Promise<ImportLockResponse> {
    const { data } = await apiClient.post<ImportLockResponse>(
      '/imports/unlock',
      payload,
    )
    return data
  },

  async listProfiles(
    signal?: AbortSignal,
  ): Promise<ImportMappingProfileResponse[]> {
    const { data } = await apiClient.get<ImportMappingProfileResponse[]>(
      '/admin/import-profiles',
      { signal },
    )
    return data
  },

  async preview(
    file: File,
    mappingProfileId?: string | null,
  ): Promise<ImportBatchDetailResponse> {
    const formData = new FormData()
    formData.append('file', file)
    if (mappingProfileId) {
      formData.append('mapping_profile_id', mappingProfileId)
    }
    const { data } = await apiClient.post<ImportBatchDetailResponse>(
      '/imports/preview',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      },
    )
    return data
  },

  async commit(
    file: File,
    mappingProfileId?: string | null,
  ): Promise<ImportBatchDetailResponse> {
    const formData = new FormData()
    formData.append('file', file)
    if (mappingProfileId) {
      formData.append('mapping_profile_id', mappingProfileId)
    }
    const { data } = await apiClient.post<ImportBatchDetailResponse>(
      '/imports/commit',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      },
    )
    return data
  },

  async listBatches(
    params: ImportBatchesQueryParams,
    signal?: AbortSignal,
  ): Promise<ImportBatchSummaryResponse[]> {
    const cleanParams: Record<string, string | number> = {}
    if (params.mode?.trim()) cleanParams.mode = params.mode.trim()
    if (params.status?.trim()) cleanParams.status = params.status.trim()
    if (typeof params.limit === 'number') cleanParams.limit = params.limit
    if (typeof params.offset === 'number') cleanParams.offset = params.offset

    const { data } = await apiClient.get<ImportBatchSummaryResponse[]>(
      '/imports/batches',
      { params: cleanParams, signal },
    )
    return data
  },

  async getBatch(
    batchId: string,
    signal?: AbortSignal,
  ): Promise<ImportBatchDetailResponse> {
    const { data } = await apiClient.get<ImportBatchDetailResponse>(
      `/imports/batches/${batchId}`,
      { signal },
    )
    return data
  },

  async downloadReportXlsx(batchId: string): Promise<void> {
    const response = await apiClient.get<Blob>(
      `/imports/batches/${batchId}/report.xlsx`,
      { responseType: 'blob' },
    )

    let filename = `import_report_${batchId.slice(0, 8)}.xlsx`
    const disposition = response.headers['content-disposition']
    if (typeof disposition === 'string') {
      const match = disposition.match(/filename="?([^";\n]+)"?/i)
      if (match?.[1]) {
        filename = match[1]
      }
    }

    const blob = new Blob([response.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  },
}
