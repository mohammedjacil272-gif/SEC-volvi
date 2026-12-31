import { AlertTriangle, GitBranch, Lock, MapPin, ShieldAlert } from 'lucide-react'
import { textDir } from '../../lib/schemesDetailHelpers'
import type { SchemeDetailResponse } from '../../types/schemes'

interface SchemeDetailHeaderProps {
  scheme: SchemeDetailResponse
  canEarlyClose: boolean
  onOpenEarlyClose: () => void
}

function LifecycleStatusBadge({ status }: { status: string }) {
  const upper = status.toUpperCase()
  if (upper === 'OPEN') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xs bg-light-tertiary-container text-light-on-tertiary-container font-mono text-label-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-brand-green" />
        OPEN
      </span>
    )
  }
  if (upper === 'CANCELLED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xs bg-light-error-container text-light-on-error-container font-mono text-label-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-light-error" />
        CANCELLED
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xs bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant font-mono text-label-sm">
      <span className="w-1.5 h-1.5 rounded-full bg-muted-slate" />
      {upper}
    </span>
  )
}

export function SchemeDetailHeader({
  scheme,
  canEarlyClose,
  onOpenEarlyClose,
}: SchemeDetailHeaderProps) {
  const titleDir = textDir(scheme.title)
  const locationDir = textDir(scheme.location)
  const contractorDir = textDir(scheme.current_contractor_name)

  return (
    <section className="animate-reveal border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden">
      <div
        className="h-1 w-full bg-gradient-to-r from-brand-cobalt via-brand-blue to-brand-green"
        aria-hidden="true"
      />
      <div className="p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-start justify-between gap-gutter-lg">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <h1
                dir="ltr"
                className="font-mono text-mono-lg text-light-on-surface tabular-nums"
              >
                {scheme.scheme_no}
              </h1>
              <LifecycleStatusBadge status={scheme.lifecycle_status} />
              <span
                dir="ltr"
                className="px-2 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container font-mono text-label-sm"
              >
                Type: {scheme.scheme_type}
              </span>
              {scheme.is_reassigned && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-light-warning-container text-light-on-warning-container border border-light-warning/30 font-mono text-label-sm">
                  <GitBranch className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {scheme.reassignment_marker ||
                      `Reassigned (${scheme.reassignment_count}× · ${scheme.assignment_count} asgn)`}
                  </span>
                </span>
              )}
            </div>

            {scheme.title && (
              <p
                dir={titleDir}
                className={`font-body text-body-md text-light-on-surface font-medium ${
                  titleDir === 'rtl' ? 'text-right' : 'text-left'
                }`}
              >
                {scheme.title}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-gutter-lg gap-y-1 text-body-sm text-light-on-surface-variant">
              <span>
                Contractor:{' '}
                <strong
                  dir={contractorDir}
                  className="font-semibold text-light-on-surface"
                >
                  {scheme.current_contractor_name ||
                    scheme.current_contractor_code ||
                    'Unassigned'}
                </strong>
                {scheme.current_contractor_code && (
                  <span dir="ltr" className="font-mono text-mono-sm ml-1">
                    ({scheme.current_contractor_code})
                  </span>
                )}
              </span>

              {scheme.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span dir={locationDir}>{scheme.location}</span>
                </span>
              )}

              {scheme.uds_status && (
                <span>
                  UDS Status:{' '}
                  <span dir="auto" className="font-mono text-mono-sm">
                    {scheme.uds_status}
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-lg">
            {scheme.metrics ? (
              <div className="flex flex-col gap-1.5 border border-light-outline-variant rounded-xs bg-light-surface-container-low/40 px-gutter-md py-gutter-xs min-w-[240px]">
                <div className="flex items-center gap-gutter-lg">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-light-on-surface-variant">
                      Lifecycle
                    </div>
                    <div
                      dir="ltr"
                      className="font-mono text-mono-md text-light-on-surface font-semibold tabular-nums"
                    >
                      {scheme.metrics.lifecycle_formatted}
                    </div>
                  </div>
                  <div className="h-6 w-px bg-light-outline-variant" />
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-light-on-surface-variant">
                      Active / Idle
                    </div>
                    <div
                      dir="ltr"
                      className="font-mono text-mono-sm text-light-on-surface tabular-nums"
                    >
                      {scheme.metrics.active_formatted} /{' '}
                      {scheme.metrics.idle_formatted}
                    </div>
                  </div>
                </div>
                {scheme.metrics.lifecycle_hours > 0 && (
                  <div
                    className="h-1.5 w-full rounded-xs bg-light-surface-container overflow-hidden flex"
                    aria-label="Lifecycle Active vs Idle proportion"
                  >
                    <div
                      className="h-full bg-brand-blue transition-all duration-300"
                      style={{
                        width: `${Math.min(100, (scheme.metrics.active_hours / scheme.metrics.lifecycle_hours) * 100)}%`,
                      }}
                      title={`Active: ${scheme.metrics.active_formatted}`}
                    />
                    <div
                      className="h-full idle-hatch transition-all duration-300"
                      style={{
                        width: `${Math.min(100, (scheme.metrics.idle_hours / scheme.metrics.lifecycle_hours) * 100)}%`,
                      }}
                      title={`Idle: ${scheme.metrics.idle_formatted}`}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="px-gutter-md py-gutter-xs border border-light-outline-variant rounded-xs bg-light-surface-container-low/40 font-mono text-[11px] text-light-on-surface-variant">
                Metrics unavailable
              </div>
            )}

            {canEarlyClose && scheme.lifecycle_status === 'OPEN' && (
              <button
                type="button"
                onClick={onOpenEarlyClose}
                className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-error/40 bg-light-error-container/60 text-light-on-error-container hover:bg-light-error-container font-body text-label-sm transition-colors duration-micro"
              >
                <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Early Close / Cancel</span>
              </button>
            )}
          </div>
        </div>

        {/* Current Stages & Closure Metadata Strip */}
        <div className="pt-gutter-sm border-t border-light-outline-variant/70 flex flex-wrap items-center justify-between gap-gutter-sm text-[12px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
              Current Stage(s):
            </span>
            {scheme.current_stages.length > 0 ? (
              scheme.current_stages.map((code) => (
                <span
                  key={code}
                  dir="ltr"
                  className="px-2 py-0.5 rounded-xs bg-light-secondary-container text-light-on-secondary-container font-mono text-label-sm"
                >
                  {code}
                </span>
              ))
            ) : (
              <span className="font-mono text-muted-slate">None active</span>
            )}
          </div>

          <div
            dir="ltr"
            className="flex flex-wrap items-center gap-gutter-md font-mono text-[11px] text-light-on-surface-variant"
          >
            {scheme.current_assignment_seq !== null && (
              <span>Assignment #{scheme.current_assignment_seq}</span>
            )}
            <span>
              Updated: {scheme.updated_at_riyadh || scheme.updated_at}
            </span>
          </div>
        </div>

        {scheme.lifecycle_status !== 'OPEN' && (
          <div className="px-gutter-md py-gutter-xs rounded-xs bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm text-body-sm text-light-on-surface-variant">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Scheme is <strong>{scheme.lifecycle_status}</strong> — all
                stages are read-only.
              </span>
            </span>
            {(scheme.closed_reason || scheme.closed_at_riyadh) && (
              <span className="font-mono text-[11px] inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                {scheme.closed_reason && <span>{scheme.closed_reason}</span>}
                {scheme.closed_at_riyadh && (
                  <span>· {scheme.closed_at_riyadh}</span>
                )}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
