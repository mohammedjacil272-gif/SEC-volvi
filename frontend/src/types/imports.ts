export interface ImportLockResponse {
  locked: boolean
  locked_by: string | null
  locked_at: string | null
  locked_at_riyadh: string | null
}

export interface ImportUnlockRequest {
  reason?: string
}

export interface ImportRowResultResponse {
  id: string
  row_number: number
  raw_scheme_no: string | null
  raw_scheme_type: string | null
  normalized_scheme_no: string | null
  normalized_scheme_type: string | null
  classification: string
  errors: string[]
  warnings: string[]
  diff_summary: Record<string, unknown> | null
}

export interface ImportBatchSummaryResponse {
  id: string
  file_name: string
  file_sha256: string
  mapping_profile_id: string | null
  uploaded_by_user_id: string | null
  mode: string
  status: string
  total_rows: number
  created_count: number
  updated_count: number
  reassigned_count: number
  unchanged_count: number
  rejected_count: number
  warning_count: number
  duplicate_file_hash: boolean
  created_at: string
  created_at_riyadh: string | null
  committed_at: string | null
  committed_at_riyadh: string | null
}

export interface ImportBatchDetailResponse extends ImportBatchSummaryResponse {
  rows: ImportRowResultResponse[]
}

export interface ImportMappingProfileResponse {
  id: string
  name: string
  is_default: boolean
  is_active: boolean
  header_row_index: number
  column_map: Record<string, unknown>
  closed_status_values: string[]
  cancelled_status_values: string[]
  version: number
  created_at: string
  created_at_riyadh: string | null
  updated_at: string
  updated_at_riyadh: string | null
}

export interface ImportBatchesQueryParams {
  mode?: string
  status?: string
  limit?: number
  offset?: number
}
