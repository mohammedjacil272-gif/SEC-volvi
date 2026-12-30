import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react'
import { importsApi } from '../../lib/importsApi'
import type {
  ImportBatchDetailResponse,
  ImportBatchSummaryResponse,
} from '../../types/imports'
import { BatchResultsPanel } from './BatchResultsPanel'

interface ImportBatchHistoryProps {
  refreshTrigger: number
  profileNamesById: Record<string, string>
}

export function ImportBatchHistory({
  refreshTrigger,
  profileNamesById,
}: ImportBatchHistoryProps) {
  const [batches, setBatches] = useState<ImportBatchSummaryResponse[]>([])
  const [modeFilter, setModeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [limit, setLimit] = useState(25)
  const [offset, setOffset] = useState(0)

  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [localTick, setLocalTick] = useState(0)

  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const [detailBatch, setDetailBatch] =
    useState<ImportBatchDetailResponse | null>(null)
  const [isDetailLoading, setIsDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [detailModalOpen, setDetailModalOpen] = useState(false)

  const fetchBatches = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true)
      setError(null)
      try {
        const data = await importsApi.listBatches(
          {
            mode: modeFilter,
            status: statusFilter,
            limit,
            offset,
          },
          signal,
        )
        setBatches(data)
      } catch (err) {
        if (axios.isCancel(err)) return
        if (axios.isAxiosError(err)) {
          const detail =
            typeof err.response?.data?.detail === 'string'
              ? err.response.data.detail
              : null
          setError(
            detail ||
              (err.response
                ? `Failed to load batch history (HTTP ${err.response.status}).`
                : 'Backend unreachable while loading batch history.'),
          )
        } else {
          setError('Unexpected error loading batch history.')
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false)
        }
      }
    },
    [modeFilter, statusFilter, limit, offset],
  )

  useEffect(() => {
    const controller = new AbortController()
    fetchBatches(controller.signal)
    return () => controller.abort()
  }, [fetchBatches, refreshTrigger, localTick])

  async function handleViewDetail(batchId: string) {
    setDetailModalOpen(true)
    setDetailBatch(null)
    setDetailError(null)
    setIsDetailLoading(true)
    try {
      const detail = await importsApi.getBatch(batchId)
      setDetailBatch(detail)
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const detail =
          typeof err.response?.data?.detail === 'string'
            ? err.response.data.detail
            : null
        setDetailError(detail || 'Failed to load batch details.')
      } else {
        setDetailError('Unexpected error loading batch details.')
      }
    } finally {
      setIsDetailLoading(false)
    }
  }

  async function handleDownloadReport(batchId: string) {
    setDownloadError(null)
    setDownloadingId(batchId)
    try {
      await importsApi.downloadReportXlsx(batchId)
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setDownloadError(
          `Failed to download report (HTTP ${err.response?.status ?? 'network error'}).`,
        )
      } else {
        setDownloadError('Failed to download .xlsx report.')
      }
    } finally {
      setDownloadingId(null)
    }
  }

  const canPrev = offset > 0
  const canNext = batches.length === limit

  return (
    <>
      <section
        aria-label="Import batch history"
        className="border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden flex flex-col"
      >
        <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Import Batch History
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Dry-run and committed import batches recorded by the backend.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <select
              value={modeFilter}
              onChange={(e) => {
                setModeFilter(e.target.value)
                setOffset(0)
              }}
              aria-label="Filter by import mode"
              className="h-8 rounded-xs border border-light-outline-variant bg-light-surface px-2.5 font-body text-body-sm text-light-on-surface"
            >
              <option value="">All Modes</option>
              <option value="DRY_RUN">DRY_RUN</option>
              <option value="COMMIT">COMMIT</option>
            </select>

            <input
              type="text"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setOffset(0)
              }}
              aria-label="Filter by batch status"
              placeholder="Status (e.g. COMMITTED)"
              className="h-8 w-44 rounded-xs border border-light-outline-variant bg-light-surface px-2.5 font-mono text-mono-sm text-light-on-surface placeholder:text-muted-slate"
            />

            <button
              type="button"
              onClick={() => setLocalTick((t) => t + 1)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        {(error || downloadError) && (
          <div
            role="alert"
            className="mx-gutter-xl mt-gutter-md p-gutter-md rounded-xs bg-light-error-container border border-light-error/30 flex items-center justify-between gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-sm text-body-sm text-light-on-error-container">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error || downloadError}</span>
            </div>
            {error && (
              <button
                type="button"
                onClick={() => setLocalTick((t) => t + 1)}
                className="px-2.5 py-1 rounded-xs bg-light-surface border border-light-error/30 text-light-on-error-container font-body text-label-sm"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low/60 border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Batch ID
                </th>
                <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Filename
                </th>
                <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Profile
                </th>
                <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Mode / Status
                </th>
                <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Rows (OK / Err)
                </th>
                <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Created (AST)
                </th>
                <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {isLoading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    {Array.from({ length: 7 }).map((__, cIdx) => (
                      <td key={cIdx} className="px-gutter-lg py-3">
                        <div className="h-4 w-24 rounded-xs skeleton-shimmer" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : batches.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-gutter-xl py-10 text-center">
                    <p className="font-headline text-headline-sm text-light-on-surface">
                      No import batches found
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                      Preview or commit an .xlsx workbook to see batch history
                      here.
                    </p>
                  </td>
                </tr>
              ) : (
                batches.map((b) => {
                  const successCount = Math.max(0, b.total_rows - b.rejected_count)
                  const profileName = b.mapping_profile_id
                    ? profileNamesById[b.mapping_profile_id] ||
                      `${b.mapping_profile_id.slice(0, 8)}…`
                    : '—'
                  return (
                    <tr
                      key={b.id}
                      className="hover:bg-light-surface-container-low/50 transition-colors duration-micro"
                    >
                      <td className="px-gutter-lg py-2.5 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                        <span title={b.id}>{b.id.slice(0, 8)}…</span>
                      </td>
                      <td
                        dir="auto"
                        className="px-gutter-lg py-2.5 font-body text-body-sm text-light-on-surface max-w-[240px] truncate"
                      >
                        <span title={b.file_name}>{b.file_name}</span>
                      </td>
                      <td className="px-gutter-lg py-2.5 font-body text-body-sm text-light-on-surface-variant max-w-[180px] truncate">
                        {profileName}
                      </td>
                      <td className="px-gutter-lg py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container font-mono text-label-sm">
                            {b.mode}
                          </span>
                          <span className="px-2 py-0.5 rounded-xs bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-mono text-label-sm">
                            {b.status}
                          </span>
                        </div>
                      </td>
                      <td className="px-gutter-lg py-2.5 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        <span className="text-light-on-surface">
                          {b.total_rows}
                        </span>{' '}
                        <span className="text-light-on-surface-variant">(</span>
                        <span className="text-light-tertiary">
                          {successCount}
                        </span>
                        <span className="text-light-on-surface-variant">
                          {' '}
                          /{' '}
                        </span>
                        <span
                          className={
                            b.rejected_count > 0
                              ? 'text-light-error'
                              : 'text-light-on-surface-variant'
                          }
                        >
                          {b.rejected_count}
                        </span>
                        <span className="text-light-on-surface-variant">)</span>
                      </td>
                      <td className="px-gutter-lg py-2.5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                        {b.created_at_riyadh || b.created_at}
                      </td>
                      <td className="px-gutter-lg py-2.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleViewDetail(b.id)}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Details</span>
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === b.id}
                            onClick={() => handleDownloadReport(b.id)}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-xs border border-light-outline-variant bg-light-surface text-light-primary hover:bg-light-primary-container/40 font-body text-label-sm disabled:opacity-60"
                          >
                            {downloadingId === b.id ? (
                              <Loader2
                                className="w-3.5 h-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Download
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            )}
                            <span>.xlsx</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-gutter-lg py-2.5 border-t border-light-outline-variant bg-light-surface-container-low/40 flex flex-wrap items-center justify-between gap-gutter-md">
          <label className="font-body text-body-sm text-light-on-surface-variant flex items-center gap-1.5">
            <span>Rows per page:</span>
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value))
                setOffset(0)
              }}
              className="h-7 rounded-xs border border-light-outline-variant bg-light-surface px-2 font-mono text-mono-sm text-light-on-surface"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>

          <div className="flex items-center gap-gutter-sm">
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              Offset {offset} · {batches.length} shown
            </span>
            <button
              type="button"
              disabled={!canPrev || isLoading}
              onClick={() => setOffset((o) => Math.max(0, o - limit))}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={!canNext || isLoading}
              onClick={() => setOffset((o) => o + limit)}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Batch Detail Modal */}
      {detailModalOpen && (
        <div
          className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-gutter-lg bg-deep-slate/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-detail-title"
        >
          <div className="animate-modal-enter w-full max-w-5xl max-h-[90vh] border border-light-outline-variant rounded-sm bg-light-surface flex flex-col overflow-hidden">
            <header className="px-gutter-xl py-gutter-lg border-b border-light-outline-variant flex items-center justify-between gap-gutter-md">
              <div>
                <h3
                  id="batch-detail-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  Import Batch Details
                </h3>
                {detailBatch && (
                  <p className="font-mono text-mono-sm text-light-on-surface-variant">
                    {detailBatch.file_name} · {detailBatch.id}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-gutter-sm">
                {detailBatch && (
                  <button
                    type="button"
                    disabled={downloadingId === detailBatch.id}
                    onClick={() => handleDownloadReport(detailBatch.id)}
                    className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-primary hover:bg-light-primary-container/40 font-body text-label-sm"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download .xlsx</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailModalOpen(false)}
                  aria-label="Close batch details"
                  className="p-1.5 rounded-xs text-light-on-surface-variant hover:bg-light-surface-container-low"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </header>

            <div className="p-gutter-xl overflow-y-auto">
              {isDetailLoading ? (
                <div className="flex flex-col gap-gutter-md">
                  <div className="h-16 rounded-xs skeleton-shimmer" />
                  <div className="h-48 rounded-xs skeleton-shimmer" />
                </div>
              ) : detailError ? (
                <div
                  role="alert"
                  className="p-gutter-md rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-center gap-gutter-sm"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{detailError}</span>
                </div>
              ) : detailBatch ? (
                <BatchResultsPanel batch={detailBatch} />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
