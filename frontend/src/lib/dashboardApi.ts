import { apiClient } from './api'
import type {
  AgingBandItem,
  AvgStageDurationItem,
  ContractorComparisonItem,
  DailyIntakeItem,
  DashboardFilters,
  DashboardKpis,
  DashboardSnapshot,
  IdleExceptionItem,
  IdleGapTransitionItem,
  SchemesByStageItem,
} from '../types/dashboard'

function buildDashboardParams(
  thresholdHours?: number,
  filters?: DashboardFilters,
): Record<string, string | number> | undefined {
  const params: Record<string, string | number> = {}
  if (typeof thresholdHours === 'number') params.threshold_hours = thresholdHours
  if (filters) {
    if (filters.scheme_type?.trim()) params.scheme_type = filters.scheme_type.trim()
    if (filters.contractor_code?.trim()) params.contractor_code = filters.contractor_code.trim()
    if (filters.district?.trim()) params.district = filters.district.trim()
    if (filters.current_stage?.trim()) params.current_stage = filters.current_stage.trim()
    if (filters.scheme_status?.trim()) params.scheme_status = filters.scheme_status.trim()
    if (filters.created_from?.trim()) params.created_from = filters.created_from.trim()
    if (filters.created_to?.trim()) params.created_to = filters.created_to.trim()
    if (filters.stage_start_from?.trim()) params.stage_start_from = filters.stage_start_from.trim()
    if (filters.stage_start_to?.trim()) params.stage_start_to = filters.stage_start_to.trim()
  }
  return Object.keys(params).length > 0 ? params : undefined
}

export const dashboardApi = {
  async fetchAll(
    thresholdHours?: number,
    signal?: AbortSignal,
    filters?: DashboardFilters,
  ): Promise<DashboardSnapshot> {
    const thresholdParams = buildDashboardParams(thresholdHours, filters)
    const filterParams = buildDashboardParams(undefined, filters)

    const [
      kpis,
      schemesByStage,
      avgStageDuration,
      idleGaps,
      idleExceptions,
      contractorComparison,
      dailyIntake,
      agingBands,
    ] = await Promise.all([
      apiClient
        .get<DashboardKpis>('/dashboard/kpis', {
          params: thresholdParams,
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<SchemesByStageItem[]>('/dashboard/schemes-by-stage', {
          params: filterParams,
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<AvgStageDurationItem[]>('/dashboard/avg-stage-duration', {
          params: filterParams,
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<IdleGapTransitionItem[]>('/dashboard/idle-gaps', {
          params: filterParams,
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<IdleExceptionItem[]>('/dashboard/idle-exceptions', {
          params: thresholdParams,
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<ContractorComparisonItem[]>('/dashboard/contractor-comparison', {
          params: filterParams,
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<DailyIntakeItem[]>('/dashboard/daily-intake', {
          params: filterParams,
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<AgingBandItem[]>('/dashboard/aging-bands', {
          params: filterParams,
          signal,
        })
        .then((r) => r.data),
    ])

    return {
      kpis,
      schemesByStage,
      avgStageDuration,
      idleGaps,
      idleExceptions,
      contractorComparison,
      dailyIntake,
      agingBands,
    }
  },

  async exportXlsx(thresholdHours?: number, filters?: DashboardFilters): Promise<void> {
    const response = await apiClient.get<Blob>('/dashboard/export.xlsx', {
      params: buildDashboardParams(thresholdHours, filters),
      responseType: 'blob',
    })

    const blob = new Blob([response.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'dashboard_metrics.xlsx'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  },
}
