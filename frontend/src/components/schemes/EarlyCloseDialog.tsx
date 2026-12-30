import { useState, type FormEvent } from 'react'
import { AlertCircle, Loader2, ShieldAlert, X } from 'lucide-react'
import type { EarlyCloseRequest, SchemeDetailResponse } from '../../types/schemes'

interface EarlyCloseDialogProps {
  scheme: SchemeDetailResponse
  isSubmitting: boolean
  error: string | null
  onClose: () => void
  onSubmit: (payload: EarlyCloseRequest) => Promise<void>
}

export function EarlyCloseDialog({
  scheme,
  isSubmitting,
  error,
  onClose,
  onSubmit,
}: EarlyCloseDialogProps) {
  const [reason, setReason] = useState('')
  const [cancel, setCancel] = useState(false)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isSubmitting) return
    const trimmed = reason.trim()
    if (!trimmed) return
    await onSubmit({ reason: trimmed, cancel })
  }

  return (
    <div
      className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-gutter-lg bg-deep-slate/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="early-close-title"
    >
      <div className="animate-modal-enter w-full max-w-lg border border-light-outline-variant rounded-xs bg-light-surface p-gutter-xl flex flex-col gap-gutter-md">
        <header className="flex items-start justify-between gap-gutter-md">
          <div className="flex items-start gap-gutter-sm">
            <ShieldAlert
              className="w-5 h-5 text-light-error shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <h3
                id="early-close-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Supervisor Early Close / Cancel (CLS-02..06)
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                Scheme{' '}
                <span className="font-mono font-semibold">
                  {scheme.scheme_no}
                </span>{' '}
                is currently{' '}
                <span className="font-mono font-semibold">
                  {scheme.lifecycle_status}
                </span>
                . Closing or cancelling marks the scheme and all open stages
                permanently read-only and records an audit event.
              </p>
            </div>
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
          <div className="grid grid-cols-2 gap-gutter-sm">
            <button
              type="button"
              onClick={() => setCancel(false)}
              className={`p-gutter-sm rounded-xs border text-left font-body text-body-sm transition-colors duration-micro ${
                !cancel
                  ? 'border-brand-blue bg-light-primary-container/50 text-light-primary font-semibold'
                  : 'border-light-outline-variant bg-light-surface text-light-on-surface-variant'
              }`}
            >
              Close Early (CLOSED)
            </button>
            <button
              type="button"
              onClick={() => setCancel(true)}
              className={`p-gutter-sm rounded-xs border text-left font-body text-body-sm transition-colors duration-micro ${
                cancel
                  ? 'border-light-error bg-light-error-container text-light-on-error-container font-semibold'
                  : 'border-light-outline-variant bg-light-surface text-light-on-surface-variant'
              }`}
            >
              Cancel Scheme (CANCELLED)
            </button>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-body text-label-sm text-light-on-surface">
              Mandatory Reason
            </span>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={isSubmitting}
              placeholder="Provide the supervisor justification for closing or cancelling this scheme…"
              className="w-full rounded-xs border border-light-outline-variant bg-light-surface p-gutter-sm font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            />
          </label>

          <div className="flex items-center justify-end gap-gutter-sm">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !reason.trim()}
              className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs bg-light-error text-light-on-error hover:opacity-90 font-body text-label-sm disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {cancel ? 'Confirm Cancel Scheme' : 'Confirm Early Close'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
