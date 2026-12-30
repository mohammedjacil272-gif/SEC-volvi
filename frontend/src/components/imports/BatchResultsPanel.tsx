import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import type {
  ImportBatchDetailResponse,
  ImportRowResultResponse,
} from '../../types/imports'

type RowFilter = 'all' | 'errors' | 'warnings' | 'valid'

interface BatchResultsPanelProps {
  batch: ImportBatchDetailResponse
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/

function textDir(value: string | null | undefined): 'rtl' | 'ltr' {
  if (!value) return 'ltr'
  return ARABIC_CHAR_RE.test(value) ? 'rtl' : 'ltr'
}

function ClassificationBadge({ classification }: { classification: string }) {
  const upper = classification.toUpperCase()
  if (upper.includes('REJECT') || upper.includes('ERROR')) {
    return (
      <span className="px-2 py-0.5 rounded-xs bg-light-error-container text-light-on-error-container font-mono text-label-sm">
        {classification}
      </span>
    )
  }
  if (upper.includes('REASSIGN')) {
    return (
      <span className="px-2 py-0.5 rounded-xs bg-light-warning-container text-light-on-warning-container font-mono text-label-sm">
        {classification}
      </span>
    )
  }
  if (upper.includes('CREATE') || upper.includes('UPDATE')) {
    return (
      <span className="px-2 py-0.5 rounded-xs bg-light-tertiary-container text-light-on-tertiary-container font-mono text-label-sm">
        {classification}
      </span>
    )
  }
  return (
    <span className="px-2 py-0.5 rounded-xs bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant font-mono text-label-sm">
      {classification}
    </span>
  )
}

function formatDiffSummary(
  diff: Record<string, unknown> | null,
): string | null {
  if (!diff) return null
  const entries = Object.entries(diff)
  if (entries.length === 0) return null
  return entries
    .map(
      ([k, v]) =>
        `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`,
    )
    .join(' · ')
}

export function BatchResultsPanel({ batch }: BatchResultsPanelProps) {
  const [rowFilter, setRowFilter] = useState<RowFilter>('all')

  const validRowsCount = Math.max(0, batch.total_rows - batch.rejected_count)

  const counts = useMemo(() => {
    let errRows = 0
    let warnRows = 0
    let cleanRows = 0
    for (const r of batch.rows) {
      if (r.errors.length > 0) errRows += 1
      if (r.warnings.length > 0) warnRows += 1
      if (r.errors.length === 0) cleanRows += 1
    }
    return { errRows, warnRows, cleanRows }
  }, [batch.rows])

  const filteredRows = useMemo(() => {
    const sorted = [...batch.rows].sort((a, b) => a.row_number - b.row_number)
    if (rowFilter === 'errors') return sorted.filter((r) => r.errors.length > 0)
    if (rowFilter === 'warnings')
      return sorted.filter((r) => r.warnings.length > 0)
    if (rowFilter === 'valid') return sorted.filter((r) => r.errors.length === 0)
    return sorted
  }, [batch.rows, rowFilter])

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Duplicate Hash Notice */}
      {batch.duplicate_file_hash && (
        <div
          role="status"
          className="p-gutter-md rounded-xs bg-light-warning-container/70 border border-light-warning/30 flex items-start gap-gutter-sm text-body-sm text-light-on-warning-container"
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Duplicate file SHA-256 detected: an identical workbook was previously
            submitted (
            <span className="font-mono" dir="ltr">
              {batch.file_sha256.slice(0, 12)}…
            </span>
            ).
          </span>
        </div>
      )}

      {/* Backend-returned Metrics Ledger Strip */}
      <div className="animate-reveal border border-light-outline-variant rounded-xs bg-light-surface-container-low/30 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant">
        <div className="px-gutter-md py-gutter-sm">
          <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
            Total
          </div>
          <div className="font-mono text-mono-lg text-light-on-surface tabular-nums mt-0.5">
            {batch.total_rows}
          </div>
        </div>
        <div className="px-gutter-md py-gutter-sm">
          <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
            Valid
          </div>
          <div className="font-mono text-mono-lg text-light-tertiary tabular-nums mt-0.5">
            {validRowsCount}
          </div>
        </div>
        <div className="px-gutter-md py-gutter-sm">
          <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
            Created
          </div>
          <div className="font-mono text-mono-lg text-light-primary tabular-nums mt-0.5">
            {batch.created_count}
          </div>
        </div>
        <div className="px-gutter-md py-gutter-sm">
          <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
            Updated
          </div>
          <div className="font-mono text-mono-lg text-light-secondary tabular-nums mt-0.5">
            {batch.updated_count}
          </div>
        </div>
        <div className="px-gutter-md py-gutter-sm">
          <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
            Reassigned
          </div>
          <div className="font-mono text-mono-lg text-light-on-surface tabular-nums mt-0.5">
            {batch.reassigned_count}
          </div>
        </div>
        <div className="px-gutter-md py-gutter-sm">
          <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
            Warnings
          </div>
          <div className="font-mono text-mono-lg text-light-warning tabular-nums mt-0.5">
            {batch.warning_count}
          </div>
        </div>
        <div className="px-gutter-md py-gutter-sm">
          <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
            Rejected
          </div>
          <div className="font-mono text-mono-lg text-light-error tabular-nums mt-0.5">
            {batch.rejected_count}
          </div>
        </div>
      </div>

      {/* Row Filter Pills */}
      <div className="animate-reveal-1 flex flex-wrap items-center justify-between gap-gutter-sm">
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Filter validation rows"
        >
          {(
            [
              { key: 'all', label: `All (${batch.rows.length})` },
              { key: 'valid', label: `Valid (${counts.cleanRows})` },
              { key: 'warnings', label: `Warnings (${counts.warnRows})` },
              { key: 'errors', label: `Errors (${counts.errRows})` },
            ] as const
          ).map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setRowFilter(pill.key)}
              className={`px-2.5 py-1 rounded-xs border font-body text-label-sm transition-colors duration-micro ${
                rowFilter === pill.key
                  ? 'border-brand-blue/40 bg-light-primary-container/50 text-light-primary'
                  : 'border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:bg-light-surface-container-low'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <span
          dir="ltr"
          className="font-mono text-[11px] text-light-on-surface-variant"
        >
          Batch: {batch.id} · Mode: {batch.mode} · Status: {batch.status}
        </span>
      </div>

      {/* Row-Level Results Table */}
      <div className="animate-reveal-2 border border-light-outline-variant rounded-xs overflow-hidden">
        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Row #
                </th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Scheme No
                </th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Type
                </th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  Classification
                </th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                  Validation Messages &amp; Diff
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-gutter-lg py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No rows match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row: ImportRowResultResponse) => {
                  const schemeVal =
                    row.normalized_scheme_no || row.raw_scheme_no || '—'
                  const typeVal =
                    row.normalized_scheme_type || row.raw_scheme_type || '—'
                  const diffText = formatDiffSummary(row.diff_summary)
                  const schemeDir = textDir(schemeVal)
                  const typeDir = textDir(typeVal)

                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-light-surface-container-low/40 align-top transition-colors duration-micro"
                    >
                      <td
                        dir="ltr"
                        className="px-gutter-md py-2.5 font-mono text-mono-sm text-light-on-surface tabular-nums whitespace-nowrap"
                      >
                        {row.row_number}
                      </td>
                      <td
                        dir={schemeDir}
                        className={`px-gutter-md py-2.5 font-mono text-mono-sm text-light-on-surface whitespace-nowrap ${
                          schemeDir === 'rtl' ? 'text-right' : 'text-left'
                        }`}
                      >
                        {schemeVal}
                      </td>
                      <td
                        dir={typeDir}
                        className={`px-gutter-md py-2.5 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap ${
                          typeDir === 'rtl' ? 'text-right' : 'text-left'
                        }`}
                      >
                        {typeVal}
                      </td>
                      <td
                        dir="ltr"
                        className="px-gutter-md py-2.5 whitespace-nowrap"
                      >
                        <ClassificationBadge
                          classification={row.classification}
                        />
                      </td>
                      <td className="px-gutter-md py-2.5 min-w-[260px]">
                        <div className="flex flex-col gap-1">
                          {row.errors.map((errMsg, idx) => (
                            <div
                              key={`e-${idx}`}
                              dir={textDir(errMsg)}
                              className="flex items-start gap-1.5 px-2 py-1 rounded-xs bg-light-error-container text-light-on-error-container font-body text-body-sm break-words"
                            >
                              <XCircle
                                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>{errMsg}</span>
                            </div>
                          ))}
                          {row.warnings.map((warnMsg, idx) => (
                            <div
                              key={`w-${idx}`}
                              dir={textDir(warnMsg)}
                              className="flex items-start gap-1.5 px-2 py-1 rounded-xs bg-light-warning-container text-light-on-warning-container font-body text-body-sm break-words"
                            >
                              <AlertTriangle
                                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>{warnMsg}</span>
                            </div>
                          ))}
                          {row.errors.length === 0 &&
                            row.warnings.length === 0 && (
                              <div className="flex items-center gap-1.5 font-body text-body-sm text-light-tertiary">
                                <CheckCircle2
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Valid</span>
                              </div>
                            )}
                          {diffText && (
                            <div
                              dir="auto"
                              className="font-mono text-[11px] text-light-on-surface-variant break-words"
                            >
                              {diffText}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
