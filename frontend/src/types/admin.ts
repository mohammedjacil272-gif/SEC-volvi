import type {
  SchemeTypeResponse,
  StageMasterResponse,
  TemplateStageItemResponse,
} from './adminReference'
import type { AuditLogResponse, CorrectionRequestResponse } from './schemes'

export type {
  AuditLogResponse,
  CorrectionRequestResponse,
  SchemeTypeResponse,
  StageMasterResponse,
  TemplateStageItemResponse,
}

export interface StageMasterCreate {
  code: string
  name: string
  default_standard_days: number
  default_is_mandatory: boolean
  is_active?: boolean
  category?: string | null
  description?: string | null
}

export interface StageMasterUpdate {
  name?: string | null
  default_standard_days?: number | null
  default_is_mandatory?: boolean | null
  is_active?: boolean | null
  category?: string | null
  description?: string | null
}

export interface TemplateStageItemInput {
  stage_code: string
  sequence_order: number
  parallel_group?: string | null
  standard_days?: number | null
  is_mandatory?: boolean | null
}

export interface CorrectionRequestResolve {
  approve: boolean
  review_notes?: string | null
}

export interface SystemSettingResponse {
  id: string
  key: string
  value: Record<string, unknown>
  description: string | null
  updated_at: string
  updated_at_riyadh: string | null
  updated_by_user_id: string | null
}

export interface SystemSettingUpdate {
  value: Record<string, unknown>
  description?: string | null
  reason: string
}

export interface AuditLogQueryParams {
  action?: string
  entity_type?: string
  entity_id?: string
  scheme_id?: string
  actor_username?: string
  date_from?: string
  date_to?: string
  limit?: number
  offset?: number
}
