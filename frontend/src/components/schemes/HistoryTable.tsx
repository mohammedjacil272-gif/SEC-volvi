import { Lock } from 'lucide-react'
import { textDir } from '../../lib/schemesDetailHelpers'
import type { AuditLogResponse } from '../../types/schemes'

interface HistoryTableProps {
  entries: AuditLogResponse[]
}

function formatDetails(details: Record<string, unknown>): string {
  const entries = Object.entries(details)
  if (entries.length === 0) return '—'
  return entries
    .map(
      ([k, v]) =>
        `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`,
    )
    .join(' · ')
}

export function HistoryTable({ entries }: HistoryTableProps) {
  return (
    <section className="border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden">
      <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h3 className="font-headline text-headline-sm text-light-on-surface">
            Audit Timeline ({entries.length})
          </h3>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Immutable chronological audit records supplied by the backend.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-light-surface-container-low border border-light-outline-variant font-mono text-[11px] text-light-on-surface-variant">
          <Lock className="w-3 h-3" aria-hidden="true" />
          Read-Only
        </span>
      </header>

      {entries.length === 0 ? (
        <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
          No audit events recorded for this scheme yet.
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Timestamp (AST)
                </th>
                <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Action
                </th>
                <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Actor
                </th>
                <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Entity
                </th>
                <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {entries.map((item) => {
                const detailStr = formatDetails(item.details)
                return (
                  <tr
                    key={item.id}
                    className="hover:bg-light-surface-container-low/40 align-top transition-colors duration-micro"
                  >
                    <td
                      dir="ltr"
                      className="px-gutter-lg py-2.5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap"
                    >
                      {item.occurred_at_riyadh || item.occurred_at}
                    </td>
                    <td
                      dir="ltr"
                      className="px-gutter-lg py-2.5 whitespace-nowrap"
                    >
                      <span className="px-2 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container font-mono text-label-sm">
                        {item.action}
                      </span>
                    </td>
                    <td
                      dir="ltr"
                      className="px-gutter-lg py-2.5 font-mono text-mono-sm text-light-on-surface whitespace-nowrap"
                    >
                      {item.actor_username || 'system'}
                      {item.actor_role && (
                        <span className="text-light-on-surface-variant ml-1">
                          ({item.actor_role})
                        </span>
                      )}
                    </td>
                    <td
                      dir="ltr"
                      className="px-gutter-lg py-2.5 font-mono text-[11px] text-light-on-surface-variant whitespace-nowrap"
                    >
                      {item.entity_type}
                    </td>
                    <td
                      dir={textDir(detailStr)}
                      className="px-gutter-lg py-2.5 font-mono text-[11px] text-light-on-surface-variant break-words min-w-[240px]"
                    >
                      {detailStr}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
