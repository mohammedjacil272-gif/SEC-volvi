import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axios from 'axios'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react'
import { EarlyCloseDialog } from '../components/schemes/EarlyCloseDialog'
import { SchemeDetailHeader } from '../components/schemes/SchemeDetailHeader'
import {
  SchemeDetailTabs,
  type SchemeDetailTab,
} from '../components/schemes/SchemeDetailTabs'
import { SchemeHistory } from '../components/schemes/SchemeHistory'
import {
  StageActionDialog,
  type StageDialogMode,
} from '../components/schemes/StageActionDialog'
import { StageTimeline } from '../components/schemes/StageTimeline'
import { useAuth } from '../context/AuthContext'
import { adminReferenceApi } from '../lib/adminReferenceApi'
import { schemesApi } from '../lib/schemesApi'
import {
  canEarlyCloseScheme,
  canMutateStages,
  getActiveAssignment,
  isAssignmentMutable,
} from '../lib/schemesDetailHelpers'
import type { StageMasterResponse } from '../types/adminReference'
import type {
  EarlyCloseRequest,
  InsertStageRequest,
  SchemeDetailResponse,
  SchemeMetricsDetailResponse,
  StageSemanticAction,
} from '../types/schemes'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function extractApiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status
    const detail =
      typeof err.response?.data?.detail === 'string'
        ? err.response.data.detail
        : null
    if (status === 403) {
      return detail || 'Forbidden: you do not have permission for this scheme.'
    }
    if (status === 404) {
      return detail || 'Scheme not found.'
    }
    if (status === 409) {
      return detail || 'Stage transition conflict (HTTP 409).'
    }
    if (status === 422) {
      return detail || 'Validation error (HTTP 422).'
    }
    if (!err.response) {
      return 'Backend unreachable. Verify the API server is running.'
    }
    return detail || `${fallback} (HTTP ${status}).`
  }
  return fallback
}

export function SchemeDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()

  const [activeTab, setActiveTab] = useState<SchemeDetailTab>('timeline')
  const [scheme, setScheme] = useState<SchemeDetailResponse | null>(null)
  const [metricsDetail, setMetricsDetail] =
    useState<SchemeMetricsDetailResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  const [stageDialog, setStageDialog] = useState<StageDialogMode | null>(null)
  const [earlyCloseOpen, setEarlyCloseOpen] = useState(false)
  const [isMutating, setIsMutating] = useState(false)
  const [mutationError, setMutationError] = useState<string | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const [catalogStages, setCatalogStages] = useState<StageMasterResponse[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)

  const validId = Boolean(id && UUID_RE.test(id))

  const fetchScheme = useCallback(
    async (signal?: AbortSignal) => {
      if (!id || !validId) {
        setIsLoading(false)
        setLoadError('Invalid scheme identifier.')
        return
      }
      setIsLoading(true)
      setLoadError(null)
      try {
        const [detail, metrics] = await Promise.all([
          schemesApi.getDetail(id, signal),
          schemesApi.getMetrics(id, undefined, signal).catch(() => null),
        ])
        setScheme(detail)
        setMetricsDetail(metrics)
      } catch (err) {
        if (axios.isCancel(err)) return
        setScheme(null)
        setLoadError(extractApiError(err, 'Failed to load scheme details'))
      } finally {
        if (!signal?.aborted) setIsLoading(false)
      }
    },
    [id, validId],
  )

  useEffect(() => {
    const controller = new AbortController()
    fetchScheme(controller.signal)
    return () => controller.abort()
  }, [fetchScheme, reloadTick])

  const activeAssignment = useMemo(
    () => (scheme ? getActiveAssignment(scheme) : null),
    [scheme],
  )

  const assignmentMutable = useMemo(
    () =>
      scheme
        ? isAssignmentMutable(scheme, activeAssignment, user?.role)
        : false,
    [scheme, activeAssignment, user?.role],
  )

  async function openInsertStageDialog() {
    if (!activeAssignment) return
    setMutationError(null)
    const maxSeq = activeAssignment.stages.reduce(
      (max, s) => Math.max(max, s.sequence_order),
      0,
    )
    setStageDialog({ kind: 'insert', defaultSequenceOrder: maxSeq + 1 })

    if (catalogStages.length === 0 && canMutateStages(user?.role)) {
      setCatalogLoading(true)
      try {
        const list = await adminReferenceApi.listStages()
        setCatalogStages(list)
      } catch {
        // Contractors receive 403 on /admin/stages; StageActionDialog falls back to manual stage_code input
      } finally {
        setCatalogLoading(false)
      }
    }
  }

  async function handleSubmitSingle(
    stageId: string,
    action: StageSemanticAction,
    notes: string | null,
  ) {
    setIsMutating(true)
    setMutationError(null)
    try {
      if (action === 'START') {
        await schemesApi.startStage(stageId, { notes })
        setToastMessage('Stage started using backend server clock.')
      } else if (action === 'END') {
        const res = await schemesApi.endStage(stageId, { notes })
        setToastMessage(
          res.scheme_auto_closed
            ? 'Stage completed and scheme auto-closed.'
            : 'Stage completed.',
        )
      } else {
        const res = await schemesApi.endAndNextStage(stageId, { notes })
        setToastMessage(
          res.scheme_auto_closed
            ? 'Stage completed and scheme auto-closed.'
            : `Stage completed (${res.started_next_stages.length} next stage(s) started).`,
        )
      }
      setStageDialog(null)
      await fetchScheme()
    } catch (err) {
      setMutationError(extractApiError(err, `Stage ${action} failed`))
    } finally {
      setIsMutating(false)
    }
  }

  async function handleSubmitBulk(
    stageIds: string[],
    action: StageSemanticAction,
    notes: string | null,
  ) {
    setIsMutating(true)
    setMutationError(null)
    try {
      const res = await schemesApi.bulkStageAction({
        action,
        scheme_stage_ids: stageIds,
        notes,
      })
      setToastMessage(
        `Bulk ${res.action}: ${res.succeeded} succeeded, ${res.failed} failed.`,
      )
      setStageDialog(null)
      await fetchScheme()
    } catch (err) {
      setMutationError(extractApiError(err, `Bulk ${action} failed`))
    } finally {
      setIsMutating(false)
    }
  }

  async function handleSubmitInsert(payload: InsertStageRequest) {
    if (!id) return
    setIsMutating(true)
    setMutationError(null)
    try {
      await schemesApi.insertStage(id, {
        ...payload,
        assignment_id: activeAssignment?.id ?? null,
      })
      setToastMessage(`Inserted stage ${payload.stage_code}.`)
      setStageDialog(null)
      await fetchScheme()
    } catch (err) {
      setMutationError(extractApiError(err, 'Insert stage failed'))
    } finally {
      setIsMutating(false)
    }
  }

  async function handleSubmitEarlyClose(payload: EarlyCloseRequest) {
    if (!id) return
    setIsMutating(true)
    setMutationError(null)
    try {
      const updated = await schemesApi.earlyClose(id, payload)
      setScheme(updated)
      setToastMessage(
        `Scheme ${updated.scheme_no} marked ${updated.lifecycle_status}.`,
      )
      setEarlyCloseOpen(false)
      await fetchScheme()
    } catch (err) {
      setMutationError(extractApiError(err, 'Early close failed'))
    } finally {
      setIsMutating(false)
    }
  }

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      {/* Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm text-body-sm">
          <Link
            to="/schemes"
            className="inline-flex items-center gap-1 text-light-primary hover:underline font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Schemes</span>
          </Link>
          <span className="text-light-outline-variant">/</span>
          <span className="text-light-on-surface-variant">
            {scheme ? scheme.scheme_no : 'Scheme Details'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setReloadTick((t) => t + 1)}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm transition-colors duration-micro disabled:opacity-60"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      {/* Mutation Toast */}
      {toastMessage && (
        <div
          role="status"
          className="animate-alert-enter px-gutter-lg py-gutter-sm rounded-xs border border-brand-green/40 bg-light-tertiary-container text-light-on-tertiary-container flex items-center justify-between gap-gutter-md text-body-sm"
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{toastMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="font-mono text-[11px] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Loading / Error / Content */}
      {isLoading ? (
        <div className="flex flex-col gap-gutter-md">
          <div className="h-36 rounded-xs skeleton-shimmer" />
          <div className="h-10 rounded-xs skeleton-shimmer" />
          <div className="h-64 rounded-xs skeleton-shimmer" />
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="animate-alert-enter p-gutter-xl rounded-xs bg-light-error-container border border-light-error/30 flex flex-col gap-gutter-md"
        >
          <div className="flex items-start gap-gutter-sm text-light-on-error-container">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-headline text-headline-sm">
                Unable to load scheme
              </h2>
              <p className="font-body text-body-sm mt-0.5">{loadError}</p>
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <Link
              to="/schemes"
              className="px-3 py-1.5 rounded-xs bg-light-surface border border-light-outline-variant text-light-on-surface font-body text-label-sm"
            >
              Back to Schemes
            </Link>
            {validId && (
              <button
                type="button"
                onClick={() => setReloadTick((t) => t + 1)}
                className="px-3 py-1.5 rounded-xs bg-light-surface border border-light-error/30 text-light-on-error-container font-body text-label-sm"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      ) : scheme ? (
        <>
          <SchemeDetailHeader
            scheme={scheme}
            canEarlyClose={canEarlyCloseScheme(user?.role)}
            onOpenEarlyClose={() => {
              setMutationError(null)
              setEarlyCloseOpen(true)
            }}
          />

          <SchemeDetailTabs
            activeTab={activeTab}
            onChange={setActiveTab}
            stageCount={activeAssignment?.stages.length ?? 0}
            historyCount={
              scheme.assignment_history.length + scheme.audit_timeline.length
            }
          />

          {activeTab === 'timeline' ? (
            <StageTimeline
              assignment={activeAssignment}
              assignmentMutable={assignmentMutable}
              stageBreakdown={metricsDetail?.stage_breakdown ?? []}
              onTriggerAction={(stage, action) => {
                setMutationError(null)
                setStageDialog({ kind: 'single', stage, action })
              }}
              onTriggerBulkAction={(stageIds, action) => {
                setMutationError(null)
                setStageDialog({ kind: 'bulk', stageIds, action })
              }}
              onOpenInsertStage={() => void openInsertStageDialog()}
            />
          ) : (
            <SchemeHistory scheme={scheme} />
          )}
        </>
      ) : null}

      {stageDialog && (
        <StageActionDialog
          mode={stageDialog}
          catalogStages={catalogStages}
          catalogLoading={catalogLoading}
          isSubmitting={isMutating}
          error={mutationError}
          onClose={() => setStageDialog(null)}
          onSubmitSingle={handleSubmitSingle}
          onSubmitBulk={handleSubmitBulk}
          onSubmitInsert={handleSubmitInsert}
        />
      )}

      {earlyCloseOpen && scheme && (
        <EarlyCloseDialog
          scheme={scheme}
          isSubmitting={isMutating}
          error={mutationError}
          onClose={() => setEarlyCloseOpen(false)}
          onSubmit={handleSubmitEarlyClose}
        />
      )}
    </div>
  )
}
