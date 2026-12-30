export interface AssignmentMetricsResponse {
  active_hours: number
  idle_hours: number
  lifecycle_hours: number
  effort_hours: number
  standard_days_total: number
  variance_hours: number
  active_formatted: string
  idle_formatted: string
  lifecycle_formatted: string
  effort_formatted: string
  first_started_at_riyadh: string | null
  last_ended_at_riyadh: string | null
}

export interface SchemeListItemResponse {
  id: string
  scheme_no: string
  scheme_type: string
  title: string | null
  location: string | null
  uds_status: string | null
  lifecycle_status: string
  closed_at: string | null
  closed_at_riyadh: string | null
  closed_reason: string | null
  is_reassigned: boolean
  assignment_count: number
  reassignment_count: number
  reassignment_marker: string | null
  current_assignment_id: string | null
  current_assignment_seq: number | null
  current_contractor_code: string | null
  current_contractor_name: string | null
  current_stages: string[]
  metrics: AssignmentMetricsResponse | null
  created_at: string
  created_at_riyadh: string | null
  updated_at: string
  updated_at_riyadh: string | null
}

export interface SchemeListResponse {
  total: number
  limit: number
  offset: number
  items: SchemeListItemResponse[]
}

export interface SchemesQueryParams {
  scheme_no?: string
  scheme_type?: string
  lifecycle_status?: string
  contractor_code?: string
  current_stage_code?: string
  reassigned_only?: boolean
  search?: string
  limit?: number
  offset?: number
}

export type StageSemanticAction = 'START' | 'END' | 'END_AND_NEXT'

export interface SchemeStageResponse {
  id: string
  assignment_id: string
  stage_code: string
  stage_name: string
  sequence_order: number
  parallel_group: string | null
  standard_days: number
  is_mandatory: boolean
  is_inserted: boolean
  is_removed: boolean
  status: string
  started_at: string | null
  started_at_riyadh: string | null
  ended_at: string | null
  ended_at_riyadh: string | null
  notes: string | null
}

export interface SchemeAssignmentResponse {
  id: string
  scheme_id: string
  contractor_id: string | null
  contractor_code: string
  contractor_name: string
  assignment_seq: number
  status: string
  is_read_only: boolean
  assigned_at: string
  assigned_at_riyadh: string | null
  closed_at: string | null
  closed_at_riyadh: string | null
  close_reason: string | null
  stages: SchemeStageResponse[]
  metrics: AssignmentMetricsResponse
}

export interface AuditLogResponse {
  id: string
  occurred_at: string
  occurred_at_riyadh: string | null
  actor_user_id: string | null
  actor_username: string | null
  actor_role: string | null
  action: string
  entity_type: string
  entity_id: string
  scheme_id: string | null
  assignment_id: string | null
  details: Record<string, unknown>
}

export interface CorrectionRequestResponse {
  id: string
  scheme_id: string
  assignment_id: string
  scheme_stage_id: string
  requested_by_user_id: string
  request_type: string
  reason: string
  proposed_started_at: string | null
  proposed_started_at_riyadh: string | null
  proposed_ended_at: string | null
  proposed_ended_at_riyadh: string | null
  status: string
  reviewed_by_user_id: string | null
  reviewed_at: string | null
  reviewed_at_riyadh: string | null
  review_notes: string | null
  created_at: string
  created_at_riyadh: string | null
}

export interface SchemeDetailResponse extends SchemeListItemResponse {
  prior_assignments_read_only: boolean
  assignment_history: SchemeAssignmentResponse[]
  audit_timeline: AuditLogResponse[]
  correction_requests: CorrectionRequestResponse[]
}

export interface StageDurationBreakdown {
  scheme_stage_id: string
  stage_code: string
  stage_name: string
  status: string
  standard_days: number
  active_hours: number
  variance_hours: number
  started_at_riyadh: string | null
  ended_at_riyadh: string | null
}

export interface IdleGapItem {
  from_stage_code: string
  to_stage_code: string
  gap_start_riyadh: string
  gap_end_riyadh: string
  gap_hours: number
}

export interface SchemeMetricsDetailResponse {
  scheme_id: string
  assignment_id: string
  assignment_seq: number
  metrics: AssignmentMetricsResponse
  stage_breakdown: StageDurationBreakdown[]
  idle_gaps: IdleGapItem[]
}

export interface StageActionRequest {
  notes?: string | null
}

export interface StageEndResponse {
  stage: SchemeStageResponse
  scheme_auto_closed: boolean
}

export interface StageEndAndNextResponse {
  completed_stage: SchemeStageResponse
  started_next_stages: SchemeStageResponse[]
  scheme_auto_closed: boolean
}

export interface BulkStageActionRequest {
  action: StageSemanticAction
  scheme_stage_ids: string[]
  notes?: string | null
}

export interface BulkStageActionItemResult {
  scheme_stage_id: string
  ok: boolean
  status_code: number
  detail: string | null
  stage_code: string | null
  new_status: string | null
  scheme_auto_closed: boolean
  started_next_stage_codes: string[]
}

export interface BulkStageActionResponse {
  action: string
  total: number
  succeeded: number
  failed: number
  results: BulkStageActionItemResult[]
}

export interface InsertStageRequest {
  stage_code: string
  sequence_order: number
  assignment_id?: string | null
  parallel_group?: string | null
  standard_days?: number | null
  is_mandatory?: boolean | null
}

export interface EarlyCloseRequest {
  reason: string
  cancel: boolean
}
