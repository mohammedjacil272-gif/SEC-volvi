export interface DashboardKpis {
  as_of_riyadh: string | null
  display_timezone: string
  total_schemes: number
  open_schemes: number
  closed_schemes: number
  cancelled_schemes: number
  reassigned_schemes: number
  in_progress_stages: number
  pending_correction_requests: number
  avg_active_hours: number
  avg_idle_hours: number
  avg_lifecycle_hours: number
  avg_active_days: number
  avg_idle_days: number
  avg_lifecycle_days: number
  idle_exception_threshold_hours: number
  idle_exception_scheme_count: number
}

export interface SchemesByStageItem {
  stage_code: string
  stage_name: string
  scheme_count: number
}

export interface AvgStageDurationItem {
  stage_code: string
  stage_name: string
  sample_count: number
  avg_active_hours: number
  avg_active_days: number
  avg_standard_days: number
  avg_variance_hours: number
}

export interface IdleGapTransitionItem {
  transition: string
  count: number
  avg_hours: number
  max_hours: number
  total_hours: number
}

export interface IdleExceptionItem {
  scheme_id: string
  scheme_no: string
  scheme_type: string
  contractor_code: string
  transition: string
  from_stage_code: string
  to_stage_code: string
  gap_start_riyadh: string
  gap_end_riyadh: string
  gap_hours: number
  gap_days: number
}

export interface ContractorComparisonItem {
  contractor_code: string
  contractor_name: string
  total_schemes: number
  open_schemes: number
  closed_schemes: number
  cancelled_schemes: number
  reassigned_schemes: number
  avg_active_hours: number
  avg_idle_hours: number
  avg_lifecycle_hours: number
  avg_variance_hours: number
  overdue_stage_count: number
}

export interface DailyIntakeItem {
  date_riyadh: string
  count: number
}

export interface AgingBandItem {
  band: string
  count: number
}

export interface DashboardFilters {
  scheme_type?: string
  contractor_code?: string
  district?: string
  current_stage?: string
  scheme_status?: string
  created_from?: string
  created_to?: string
  stage_start_from?: string
  stage_start_to?: string
}

export interface DashboardSnapshot {
  kpis: DashboardKpis
  schemesByStage: SchemesByStageItem[]
  avgStageDuration: AvgStageDurationItem[]
  idleGaps: IdleGapTransitionItem[]
  idleExceptions: IdleExceptionItem[]
  contractorComparison: ContractorComparisonItem[]
  dailyIntake: DailyIntakeItem[]
  agingBands: AgingBandItem[]
}
