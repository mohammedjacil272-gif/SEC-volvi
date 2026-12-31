import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import { AlertCircle, ChevronLeft, ChevronRight, Lock, RefreshCw } from 'lucide-react'
import { adminApi } from '../../lib/adminApi'
import type { AuditLogResponse } from '../../types/admin'

export default function AuditLogPage() {
  const [entries, setEntries] = useState<AuditLogResponse[]>([])
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [actorUsername, setActorUsername] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [limit] = useState(50)
  const [offset, setOffset] = useState(0)

  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadLog = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await adminApi.queryAuditLog(
        {
          action,
          entity_type: entityType,
          actor_username: actorUsername,
          date_from: dateFrom,
          date_to: dateTo,
          limit,
          offset,
        },
        signal,
      )
      setEntries(data)
    } catch (err) {
      if (axios.isCancel(err)) return
      setError('Failed to load audit log.')
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [action, entityType, actorUsername, dateFrom, dateTo, limit, offset])

  useEffect(() => {
    const controller = new AbortController()
    void loadLog(controller.signal)
    return () => controller.abort()
  }, [loadLog])

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            Audit Log
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Immutable, append-only chronological audit trail.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-xs bg-light-surface-container-low border border-light-outline-variant font-mono text-[11px] text-light-on-surface-variant">
            <Lock className="w-3 h-3" /> Read-Only
          </span>
          <button
            type="button"
            onClick={() => void loadLog()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-label-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      <section className="border border-light-outline-variant rounded-xs bg-light-surface p-gutter-md flex flex-wrap gap-gutter-sm">
        <input
          type="text"
          value={action}
          onChange={(e) => { setAction(e.target.value); setOffset(0) }}
          placeholder="Action (e.g. AUTH_LOGIN)"
          className="h-8 w-48 rounded-xs border border-light-outline-variant px-2.5 font-mono text-mono-sm"
        />
        <input
          type="text"
          value={entityType}
          onChange={(e) => { setEntityType(e.target.value); setOffset(0) }}
          placeholder="Entity type (e.g. scheme)"
          className="h-8 w-48 rounded-xs border border-light-outline-variant px-2.5 font-mono text-mono-sm"
        />
        <input
          type="text"
          value={actorUsername}
          onChange={(e) => { setActorUsername(e.target.value); setOffset(0) }}
          placeholder="Actor username"
          className="h-8 w-44 rounded-xs border border-light-outline-variant px-2.5 font-mono text-mono-sm"
        />
        <input
          type="date"
          aria-label="Date from"
          value={dateFrom}
          onChange={(e) => { setDateFrom(e.target.value); setOffset(0) }}
          className="h-8 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm"
        />
        <input
          type="date"
          aria-label="Date to"
          value={dateTo}
          onChange={(e) => { setDateTo(e.target.value); setOffset(0) }}
          className="h-8 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm"
        />
      </section>

      {error && (
        <div role="alert" className="p-gutter-md rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-center gap-gutter-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden">
        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">Timestamp (AST)</th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">Action</th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">Actor</th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">Entity</th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={5} className="px-gutter-md py-3">
                      <div className="h-4 w-full rounded-xs skeleton-shimmer" />
                    </td>
                  </tr>
                ))
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-gutter-xl text-center text-body-sm text-light-on-surface-variant">
                    No audit entries match the current filters.
                  </td>
                </tr>
              ) : (
                entries.map((item) => (
                  <tr key={item.id} className="hover:bg-light-surface-container-low/40 align-top">
                    <td dir="ltr" className="px-gutter-md py-2 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap tabular-nums">
                      {item.occurred_at_riyadh || item.occurred_at}
                    </td>
                    <td dir="ltr" className="px-gutter-md py-2 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container font-mono text-label-sm">
                        {item.action}
                      </span>
                    </td>
                    <td dir="ltr" className="px-gutter-md py-2 font-mono text-mono-sm whitespace-nowrap">
                      {item.actor_username || 'system'}
                    </td>
                    <td dir="ltr" className="px-gutter-md py-2 font-mono text-[11px] text-light-on-surface-variant whitespace-nowrap">
                      {item.entity_type}
                    </td>
                    <td dir="auto" className="px-gutter-md py-2 font-mono text-[11px] text-light-on-surface-variant break-words min-w-[240px]">
                      {JSON.stringify(item.details)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-gutter-lg py-2.5 border-t border-light-outline-variant bg-light-surface-container-low/40 flex items-center justify-between">
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            Offset {offset} · {entries.length} shown
          </span>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              disabled={offset === 0 || isLoading}
              onClick={() => setOffset((o) => Math.max(0, o - limit))}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-xs border border-light-outline-variant bg-light-surface text-label-sm disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={entries.length < limit || isLoading}
              onClick={() => setOffset((o) => o + limit)}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-xs border border-light-outline-variant bg-light-surface text-label-sm disabled:opacity-40"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
