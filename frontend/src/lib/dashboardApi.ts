import { apiClient } from './api'
import type {
  AgingBandItem,
  AvgStageDurationItem,
  ContractorComparisonItem,
  DailyIntakeItem,
  DashboardKpis,
  DashboardSnapshot,
  IdleExceptionItem,
  IdleGapTransitionItem,
  SchemesByStageItem,
} from '../types/dashboard'

export const dashboardApi = {
  async fetchAll(
    thresholdHours?: number,
    signal?: AbortSignal,
  ): Promise<DashboardSnapshot> {
    const thresholdParams =
      typeof thresholdHours === 'number'
        ? { threshold_hours: thresholdHours }
        : undefined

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
        .get<SchemesByStageItem[]>('/dashboard/schemes-by-stage', { signal })
        .then((r) => r.data),
      apiClient
        .get<AvgStageDurationItem[]>('/dashboard/avg-stage-duration', {
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<IdleGapTransitionItem[]>('/dashboard/idle-gaps', { signal })
        .then((r) => r.data),
      apiClient
        .get<IdleExceptionItem[]>('/dashboard/idle-exceptions', {
          params: thresholdParams,
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<ContractorComparisonItem[]>('/dashboard/contractor-comparison', {
          signal,
        })
        .then((r) => r.data),
      apiClient
        .get<DailyIntakeItem[]>('/dashboard/daily-intake', { signal })
        .then((r) => r.data),
      apiClient
        .get<AgingBandItem[]>('/dashboard/aging-bands', { signal })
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

  async exportXlsx(thresholdHours?: number): Promise<void> {
    const response = await apiClient.get<Blob>('/dashboard/export.xlsx', {
      params:
        typeof thresholdHours === 'number'
          ? { threshold_hours: thresholdHours }
          : undefined,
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
