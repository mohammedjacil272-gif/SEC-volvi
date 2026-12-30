import { ArrowRight, GitBranch, Lock } from 'lucide-react'
import { textDir } from '../../lib/schemesDetailHelpers'
import type { SchemeDetailResponse } from '../../types/schemes'
import { HistoryTable } from './HistoryTable'

interface SchemeHistoryProps {
  scheme: SchemeDetailResponse
}

export function SchemeHistory({ scheme }: SchemeHistoryProps) {
  const orderedAssignments = [...scheme.assignment_history].sort(
    (a, b) => b.assignment_seq - a.assignment_seq,
  )

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      {/* Assignment History Section */}
      <section className="border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden">
        <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h3 className="font-headline text-headline-sm text-light-on-surface">
              Contractor Assignment History ({orderedAssignments.length})
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Chronological assignment ledger (CON-11). Prior assignments are
              locked read-only.
            </p>
          </div>
          {scheme.is_reassigned && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-light-warning-container text-light-on-warning-container font-mono text-label-sm">
              <GitBranch className="w-3 h-3" aria-hidden="true" />
              Reassigned {scheme.reassignment_count}×
            </span>
          )}
        </header>

        {orderedAssignments.length === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
            No contractor assignments recorded for this scheme.
          </div>
        ) : (
          <div className="divide-y divide-light-outline-variant/70">
            {orderedAssignments.map((asgn, idx) => {
              const previousAsgn = orderedAssignments[idx + 1] ?? null
              return (
                <div
                  key={asgn.id}
                  className="px-gutter-lg py-gutter-md flex flex-col gap-gutter-xs hover:bg-light-surface-container-low/40 transition-colors duration-micro"
                >
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <span
                        dir="ltr"
                        className="px-2 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container font-mono text-label-sm font-semibold"
                      >
                        Assignment #{asgn.assignment_seq}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-xs font-mono text-label-sm ${
                          asgn.status === 'OPEN'
                            ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                            : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant'
                        }`}
                      >
                        {asgn.status}
                      </span>
                      {asgn.is_read_only && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-light-on-surface-variant">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          Read-Only
                        </span>
                      )}
                    </div>

                    <div
                      dir="ltr"
                      className="font-mono text-[11px] text-light-on-surface-variant tabular-nums"
                    >
                      Assigned: {asgn.assigned_at_riyadh || asgn.assigned_at}
                      {asgn.closed_at_riyadh && (
                        <span> · Closed: {asgn.closed_at_riyadh}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-gutter-sm text-body-sm">
                    {previousAsgn && (
                      <>
                        <span className="text-light-on-surface-variant">
                          From:{' '}
                          <span dir={textDir(previousAsgn.contractor_name)}>
                            {previousAsgn.contractor_name}
                          </span>{' '}
                          <span dir="ltr" className="font-mono text-mono-sm">
                            ({previousAsgn.contractor_code})
                          </span>
                        </span>
                        <ArrowRight
                          className="w-3.5 h-3.5 text-muted-slate"
                          aria-hidden="true"
                        />
                      </>
                    )}
                    <span className="text-light-on-surface font-medium">
                      Contractor:{' '}
                      <span dir={textDir(asgn.contractor_name)}>
                        {asgn.contractor_name}
                      </span>{' '}
                      <span dir="ltr" className="font-mono text-mono-sm">
                        ({asgn.contractor_code})
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm text-[12px] text-light-on-surface-variant">
                    <span dir="ltr" className="font-mono">
                      Lifecycle: {asgn.metrics.lifecycle_formatted} · Active:{' '}
                      {asgn.metrics.active_formatted} · Idle:{' '}
                      {asgn.metrics.idle_formatted} · Stages:{' '}
                      {asgn.stages.length}
                    </span>
                    {asgn.close_reason && (
                      <span dir={textDir(asgn.close_reason)}>
                        Reason: {asgn.close_reason}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Audit Timeline Table */}
      <HistoryTable entries={scheme.audit_timeline} />
    </div>
  )
}
