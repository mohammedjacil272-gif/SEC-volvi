import { useState, type FormEvent } from 'react'
import { AlertCircle, Loader2, X } from 'lucide-react'
import type { StageMasterResponse } from '../../types/adminReference'
import type {
  InsertStageRequest,
  SchemeStageResponse,
  StageSemanticAction,
} from '../../types/schemes'

export type StageDialogMode =
  | {
      kind: 'single'
      stage: SchemeStageResponse
      action: StageSemanticAction
    }
  | {
      kind: 'bulk'
      stageIds: string[]
      action: StageSemanticAction
    }
  | {
      kind: 'insert'
      defaultSequenceOrder: number
    }

interface StageActionDialogProps {
  mode: StageDialogMode
  catalogStages: StageMasterResponse[]
  catalogLoading: boolean
  isSubmitting: boolean
  error: string | null
  onClose: () => void
  onSubmitSingle: (
    stageId: string,
    action: StageSemanticAction,
    notes: string | null,
  ) => Promise<void>
  onSubmitBulk: (
    stageIds: string[],
    action: StageSemanticAction,
    notes: string | null,
  ) => Promise<void>
  onSubmitInsert: (payload: InsertStageRequest) => Promise<void>
}

export function StageActionDialog({
  mode,
  catalogStages,
  catalogLoading,
  isSubmitting,
  error,
  onClose,
  onSubmitSingle,
  onSubmitBulk,
  onSubmitInsert,
}: StageActionDialogProps) {
  const [notes, setNotes] = useState('')
  const [stageCode, setStageCode] = useState(
    catalogStages[0]?.code ?? '',
  )
  const [sequenceOrder, setSequenceOrder] = useState(
    mode.kind === 'insert' ? mode.defaultSequenceOrder : 1,
  )
  const [parallelGroup, setParallelGroup] = useState('')
  const [standardDays, setStandardDays] = useState('')
  const [isMandatory, setIsMandatory] = useState(true)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isSubmitting) return

    if (mode.kind === 'single') {
      await onSubmitSingle(
        mode.stage.id,
        mode.action,
        notes.trim() ? notes.trim() : null,
      )
      return
    }
    if (mode.kind === 'bulk') {
      await onSubmitBulk(
        mode.stageIds,
        mode.action,
        notes.trim() ? notes.trim() : null,
      )
      return
    }

    const trimmedCode = stageCode.trim().toUpperCase()
    if (!trimmedCode) return
    await onSubmitInsert({
      stage_code: trimmedCode,
      sequence_order: Math.max(1, Number(sequenceOrder) || 1),
      parallel_group: parallelGroup.trim() ? parallelGroup.trim() : null,
      standard_days: standardDays.trim() ? Number(standardDays) : null,
      is_mandatory: isMandatory,
    })
  }

  const title =
    mode.kind === 'insert'
      ? 'Insert Stage (CON-07)'
      : mode.kind === 'bulk'
        ? `Confirm Bulk ${mode.action} (${mode.stageIds.length} stages)`
        : `Confirm ${mode.action} — ${mode.stage.stage_code}`

  return (
    <div
      className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-gutter-lg bg-deep-slate/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stage-dialog-title"
    >
      <div className="animate-modal-enter w-full max-w-md border border-light-outline-variant rounded-xs bg-light-surface p-gutter-xl flex flex-col gap-gutter-md">
        <header className="flex items-start justify-between gap-gutter-md">
          <div>
            <h3
              id="stage-dialog-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              {title}
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              {mode.kind === 'insert'
                ? 'Add a stage from Stage Master into the open assignment.'
                : 'Timestamp will be recorded automatically by the backend server clock (UTC / Asia/Riyadh).'}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded-xs text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {error && (
          <div
            role="alert"
            className="animate-alert-enter p-gutter-sm rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-start gap-gutter-sm"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          {mode.kind === 'insert' ? (
            <>
              <label className="flex flex-col gap-1">
                <span className="font-body text-label-sm text-light-on-surface">
                  Stage Code
                </span>
                {catalogStages.length > 0 ? (
                  <select
                    required
                    value={stageCode}
                    onChange={(e) => setStageCode(e.target.value)}
                    disabled={isSubmitting || catalogLoading}
                    className="h-9 rounded-xs border border-light-outline-variant bg-light-surface px-gutter-sm font-body text-body-sm text-light-on-surface"
                  >
                    <option value="">Select stage…</option>
                    {catalogStages.map((s) => (
                      <option key={s.id} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    maxLength={16}
                    value={stageCode}
                    onChange={(e) => setStageCode(e.target.value)}
                    placeholder="e.g. S08"
                    disabled={isSubmitting}
                    className="h-9 rounded-xs border border-light-outline-variant bg-light-surface px-gutter-sm font-mono text-mono-sm text-light-on-surface"
                  />
                )}
              </label>

              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-body text-label-sm text-light-on-surface">
                    Sequence Order
                  </span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={sequenceOrder}
                    onChange={(e) => setSequenceOrder(Number(e.target.value))}
                    disabled={isSubmitting}
                    className="h-9 rounded-xs border border-light-outline-variant bg-light-surface px-gutter-sm font-mono text-mono-sm text-light-on-surface"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-body text-label-sm text-light-on-surface">
                    Standard Days (opt)
                  </span>
                  <input
                    type="number"
                    min={1}
                    value={standardDays}
                    onChange={(e) => setStandardDays(e.target.value)}
                    placeholder="Catalog default"
                    disabled={isSubmitting}
                    className="h-9 rounded-xs border border-light-outline-variant bg-light-surface px-gutter-sm font-mono text-mono-sm text-light-on-surface"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-body text-label-sm text-light-on-surface">
                  Parallel Group (optional)
                </span>
                <input
                  type="text"
                  maxLength={32}
                  value={parallelGroup}
                  onChange={(e) => setParallelGroup(e.target.value)}
                  placeholder="e.g. PERMITS"
                  disabled={isSubmitting}
                  className="h-9 rounded-xs border border-light-outline-variant bg-light-surface px-gutter-sm font-mono text-mono-sm text-light-on-surface"
                />
              </label>

              <label className="inline-flex items-center gap-2 font-body text-body-sm text-light-on-surface">
                <input
                  type="checkbox"
                  checked={isMandatory}
                  onChange={(e) => setIsMandatory(e.target.checked)}
                  disabled={isSubmitting}
                  className="rounded-xs border-light-outline-variant text-light-primary"
                />
                <span>Mandatory stage</span>
              </label>
            </>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="font-body text-label-sm text-light-on-surface">
                Notes (optional)
              </span>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={isSubmitting}
                placeholder="Optional operational remarks…"
                className="w-full rounded-xs border border-light-outline-variant bg-light-surface p-gutter-sm font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              />
            </label>
          )}

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs bg-light-primary text-light-on-primary hover:bg-brand-blue font-body text-label-sm disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Confirm</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
