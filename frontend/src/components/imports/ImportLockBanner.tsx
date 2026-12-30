import { useState, type FormEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  LockOpen,
  RefreshCw,
} from 'lucide-react'
import type { ImportLockResponse } from '../../types/imports'
import { formatRoleLabel } from '../../types/auth'

interface ImportLockBannerProps {
  lockState: ImportLockResponse | null
  isLoading: boolean
  error: string | null
  lastRefreshedAst: string | null
  userFullName: string
  userRole: string
  canUnlock: boolean
  onRefresh: () => void
  onUnlock: (reason: string) => Promise<void>
}

export function ImportLockBanner({
  lockState,
  isLoading,
  error,
  lastRefreshedAst,
  userFullName,
  userRole,
  canUnlock,
  onRefresh,
  onUnlock,
}: ImportLockBannerProps) {
  const [showUnlockModal, setShowUnlockModal] = useState(false)
  const [unlockReason, setUnlockReason] = useState(
    'Manual admin unlock of stale IMP-09 lock',
  )
  const [isUnlocking, setIsUnlocking] = useState(false)
  const [unlockError, setUnlockError] = useState<string | null>(null)

  async function handleUnlockSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const trimmed = unlockReason.trim()
    if (!trimmed) {
      setUnlockError('A reason is required to release the IMP-09 lock.')
      return
    }
    setUnlockError(null)
    setIsUnlocking(true)
    try {
      await onUnlock(trimmed)
      setShowUnlockModal(false)
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : 'Failed to release import lock.',
      )
    } finally {
      setIsUnlocking(false)
    }
  }

  return (
    <>
      <section
        aria-label="Import lock status"
        className={`border rounded-xs px-gutter-lg py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-md transition-colors duration-hover ${
          error
            ? 'bg-light-error-container/50 border-light-error/30'
            : lockState?.locked
              ? 'bg-light-warning-container/60 border-light-warning/30'
              : 'bg-light-surface border-light-outline-variant'
        }`}
      >
        <div className="flex items-start gap-gutter-md min-w-0">
          {isLoading && !lockState ? (
            <div className="flex flex-col gap-1.5">
              <div className="h-4 w-56 rounded-xs skeleton-shimmer" />
              <div className="h-3 w-72 rounded-xs skeleton-shimmer" />
            </div>
          ) : error ? (
            <>
              <AlertCircle
                className="w-5 h-5 text-light-on-error-container shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-error-container">
                  Unable to verify IMP-09 lock status
                </h2>
                <p className="font-body text-body-sm text-light-on-error-container mt-0.5">
                  {error}
                </p>
              </div>
            </>
          ) : lockState?.locked ? (
            <>
              <Lock
                className="w-5 h-5 text-light-on-warning-container shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h2 className="font-headline text-headline-sm text-light-on-warning-container">
                    IMP-09: Import Pipeline Locked
                  </h2>
                  <span className="px-2 py-0.5 rounded-xs bg-light-surface border border-light-warning/30 font-mono text-[11px] text-light-on-warning-container">
                    LOCKED
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-warning-container mt-0.5">
                  Held by{' '}
                  <span className="font-mono font-semibold">
                    {lockState.locked_by || 'another operator'}
                  </span>
                  {lockState.locked_at_riyadh && (
                    <>
                      {' '}
                      since{' '}
                      <span className="font-mono">
                        {lockState.locked_at_riyadh}
                      </span>
                    </>
                  )}
                  . Concurrent commits are blocked (HTTP 409) until released.
                </p>
              </div>
            </>
          ) : (
            <>
              <CheckCircle2
                className="w-5 h-5 text-light-tertiary shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    IMP-09: Import Pipeline Unlocked
                  </h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-light-tertiary-container text-light-on-tertiary-container font-mono text-[11px]">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand-green" />
                    READY
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Operator: <span className="font-medium">{userFullName}</span>{' '}
                  (<span className="font-mono">{formatRoleLabel(userRole)}</span>)
                  {lastRefreshedAst && (
                    <>
                      {' '}
                      · Last checked:{' '}
                      <span className="font-mono tabular-nums">
                        {lastRefreshedAst} AST
                      </span>
                    </>
                  )}
                </p>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-gutter-sm">
          {canUnlock && lockState?.locked && (
            <button
              type="button"
              onClick={() => {
                setUnlockError(null)
                setShowUnlockModal(true)
              }}
              className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs bg-light-on-warning-container text-light-surface font-body text-label-sm hover:opacity-90 transition-opacity duration-micro"
            >
              <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Admin Unlock</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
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
      </section>

      {/* Admin Unlock Modal */}
      {showUnlockModal && (
        <div
          className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-gutter-lg bg-deep-slate/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unlock-modal-title"
        >
          <div className="animate-modal-enter w-full max-w-md border border-light-outline-variant rounded-sm bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg">
            <div>
              <h3
                id="unlock-modal-title"
                className="font-headline text-headline-md text-light-on-surface"
              >
                Release IMP-09 Import Lock
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                This action is audited as{' '}
                <span className="font-mono">IMPORT_LOCK_RELEASED</span>. Only
                unlock if the active operator session is stale.
              </p>
            </div>

            {unlockError && (
              <div
                role="alert"
                className="p-gutter-sm rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-start gap-gutter-sm"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{unlockError}</span>
              </div>
            )}

            <form
              onSubmit={handleUnlockSubmit}
              className="flex flex-col gap-gutter-md"
            >
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">
                  Unlock Reason
                </span>
                <input
                  type="text"
                  required
                  value={unlockReason}
                  onChange={(e) => setUnlockReason(e.target.value)}
                  disabled={isUnlocking}
                  className="w-full rounded-xs border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
                <button
                  type="button"
                  disabled={isUnlocking}
                  onClick={() => setShowUnlockModal(false)}
                  className="h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUnlocking}
                  className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs bg-light-primary text-light-on-primary hover:bg-brand-blue font-body text-label-sm disabled:opacity-60"
                >
                  {isUnlocking && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Confirm Unlock</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
