import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { adminApi } from '../../lib/adminApi'
import type { CorrectionRequestResponse } from '../../types/admin'

export default function CorrectionRequestsPage() {
  const { user } = useAuth()
  const canResolve = user?.role === 'ADMIN' || user?.role === 'CLIENT_SUPERVISOR'

  const [requests, setRequests] = useState<CorrectionRequestResponse[]>([])
  const [statusFilter, setStatusFilter] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const [activeId, setActiveId] = useState<string | null>(null)
  const [reviewNotes, setReviewNotes] = useState('')
  const [isResolving, setIsResolving] = useState(false)

  const loadRequests = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await adminApi.listCorrectionRequests(statusFilter || undefined, signal)
      setRequests(data)
    } catch (err) {
      if (axios.isCancel(err)) return
      setError('Failed to load correction requests.')
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [statusFilter])

  useEffect(() => {
    const controller = new AbortController()
    void loadRequests(controller.signal)
    return () => controller.abort()
  }, [loadRequests])

  async function handleResolve(requestId: string, approve: boolean) {
    if (!canResolve || isResolving) return
    setIsResolving(true)
    setError(null)
    try {
      await adminApi.resolveCorrectionRequest(requestId, {
        approve,
        review_notes: reviewNotes.trim() || null,
      })
      setToast(`Request ${approve ? 'approved' : 'rejected'}.`)
      setActiveId(null)
      setReviewNotes('')
      await loadRequests()
    } catch (err) {
      if (axios.isAxiosError(err) && typeof err.response?.data?.detail === 'string') {
        setError(err.response.data.detail)
      } else {
        setError('Failed to resolve correction request.')
      }
    } finally {
      setIsResolving(false)
    }
  }

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            Correction Requests
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            CON-05 timestamp and state correction requests.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter correction status"
            className="h-8 rounded-xs border border-light-outline-variant bg-light-surface px-2.5 text-body-sm"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
          </select>

          <button
            type="button"
            onClick={() => void loadRequests()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-body-sm hover:bg-light-surface-container-low"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {toast && (
        <div role="status" className="animate-alert-enter px-gutter-lg py-gutter-sm rounded-xs border border-brand-green/40 bg-light-tertiary-container text-light-on-tertiary-container flex items-center gap-1.5 text-body-sm">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="p-gutter-md rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-center gap-gutter-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden">
        {isLoading ? (
          <div className="p-gutter-lg">
            <div className="h-32 rounded-xs skeleton-shimmer" />
          </div>
        ) : requests.length === 0 ? (
          <p className="p-gutter-xl text-center text-body-sm text-light-on-surface-variant">
            No correction requests found.
          </p>
        ) : (
          <div className="divide-y divide-light-outline-variant/70">
            {requests.map((req) => (
              <div key={req.id} className="p-gutter-lg flex flex-col gap-gutter-sm">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <span className="px-2 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container font-mono text-label-sm">
                      {req.request_type}
                    </span>
                    <span className="px-2 py-0.5 rounded-xs bg-light-surface-container-low border border-light-outline-variant font-mono text-label-sm">
                      {req.status}
                    </span>
                  </div>
                  <span dir="ltr" className="font-mono text-[11px] text-light-on-surface-variant">
                    {req.created_at_riyadh || req.created_at}
                  </span>
                </div>

                <p dir="auto" className="text-body-sm text-light-on-surface">
                  {req.reason}
                </p>

                <div dir="ltr" className="flex flex-wrap gap-gutter-md font-mono text-[11px] text-light-on-surface-variant">
                  {req.proposed_started_at_riyadh && (
                    <span>Proposed Start: {req.proposed_started_at_riyadh}</span>
                  )}
                  {req.proposed_ended_at_riyadh && (
                    <span>Proposed End: {req.proposed_ended_at_riyadh}</span>
                  )}
                  {req.review_notes && <span>Review Note: {req.review_notes}</span>}
                </div>

                {canResolve && req.status === 'PENDING' && (
                  <div className="pt-gutter-xs">
                    {activeId === req.id ? (
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <input
                          type="text"
                          value={reviewNotes}
                          onChange={(e) => setReviewNotes(e.target.value)}
                          placeholder="Review note (required by policy)"
                          className="flex-1 min-w-[220px] h-8 rounded-xs border border-light-outline-variant px-2.5 text-body-sm"
                        />
                        <button
                          type="button"
                          disabled={isResolving}
                          onClick={() => void handleResolve(req.id, true)}
                          className="inline-flex items-center gap-1 h-8 px-3 rounded-xs bg-light-tertiary text-light-on-tertiary text-label-sm disabled:opacity-50"
                        >
                          {isResolving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={isResolving}
                          onClick={() => void handleResolve(req.id, false)}
                          className="inline-flex items-center gap-1 h-8 px-3 rounded-xs bg-light-error text-light-on-error text-label-sm disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveId(null)}
                          className="h-8 px-2 text-label-sm text-light-on-surface-variant"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveId(req.id)
                          setReviewNotes('')
                        }}
                        className="h-7 px-2.5 rounded-xs border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low text-label-sm"
                      >
                        Review Request
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
