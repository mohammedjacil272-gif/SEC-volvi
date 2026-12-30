import { ArrowRight, CheckCircle2, Clock, Play } from 'lucide-react'
import {
  getEligibleStageActions,
  textDir,
} from '../../lib/schemesDetailHelpers'
import type {
  SchemeStageResponse,
  StageDurationBreakdown,
  StageSemanticAction,
} from '../../types/schemes'

interface StageTimelineItemProps {
  stage: SchemeStageResponse
  breakdown: StageDurationBreakdown | undefined
  assignmentMutable: boolean
  contractorName: string
  bulkMode: boolean
  selectedForBulk: boolean
  onToggleBulk: (stageId: string) => void
  onTriggerAction: (
    stage: SchemeStageResponse,
    action: StageSemanticAction,
  ) => void
}

function StageStatusBadge({ status }: { status: string }) {
  const upper = status.toUpperCase()
  if (upper === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-light-tertiary-container text-light-on-tertiary-container font-mono text-label-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-brand-green" />
        COMPLETED
      </span>
    )
  }
  if (upper === 'IN_PROGRESS') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container font-mono text-label-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-brand-blue" />
        IN_PROGRESS
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant font-mono text-label-sm">
      <span className="w-1.5 h-1.5 rounded-full bg-status-not-started" />
      {upper}
    </span>
  )
}

export function StageTimelineItem({
  stage,
  breakdown,
  assignmentMutable,
  contractorName,
  bulkMode,
  selectedForBulk,
  onToggleBulk,
  onTriggerAction,
}: StageTimelineItemProps) {
  const eligibleActions = getEligibleStageActions(stage, assignmentMutable)
  const nameDir = textDir(stage.stage_name)
  const notesDir = textDir(stage.notes)
  const isCompleted = stage.status.toUpperCase() === 'COMPLETED'
  const isInProgress = stage.status.toUpperCase() === 'IN_PROGRESS'

  return (
    <div
      className={`border rounded-xs bg-light-surface p-gutter-md transition-colors duration-hover ${
        stage.is_removed
          ? 'border-light-outline-variant/60 opacity-60'
          : isInProgress
            ? 'border-brand-blue/50'
            : 'border-light-outline-variant hover:border-light-outline'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-gutter-md">
        <div className="flex items-start gap-gutter-md min-w-0 flex-1">
          {bulkMode && (
            <input
              type="checkbox"
              checked={selectedForBulk}
              disabled={eligibleActions.length === 0}
              onChange={() => onToggleBulk(stage.id)}
              aria-label={`Select stage ${stage.stage_code}`}
              className="mt-1.5 rounded-xs border-light-outline-variant text-light-primary focus:ring-light-primary disabled:opacity-30"
            />
          )}

          {/* Sequence Indicator */}
          <div
            dir="ltr"
            className={`w-8 h-8 rounded-xs border flex items-center justify-center font-mono text-mono-sm font-semibold shrink-0 ${
              isCompleted
                ? 'bg-light-tertiary-container border-brand-green/40 text-light-on-tertiary-container animate-stage-pop'
                : isInProgress
                  ? 'bg-light-primary-container border-brand-blue/40 text-light-primary'
                  : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant'
            }`}
          >
            {stage.sequence_order}
          </div>

          <div className="min-w-0 flex-1 flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span
                dir="ltr"
                className="font-mono text-mono-sm text-light-primary font-semibold"
              >
                {stage.stage_code}
              </span>
              <h4
                dir={nameDir}
                className={`font-body text-body-md font-medium text-light-on-surface ${
                  nameDir === 'rtl' ? 'text-right' : 'text-left'
                }`}
              >
                {stage.stage_name}
              </h4>
              <StageStatusBadge status={stage.status} />

              <span
                className={`px-1.5 py-0.5 rounded-xs font-mono text-[10px] ${
                  stage.is_mandatory
                    ? 'bg-light-error-container/60 text-req-mandatory'
                    : 'bg-light-surface-container-low text-req-optional border border-light-outline-variant'
                }`}
              >
                {stage.is_mandatory ? 'MANDATORY' : 'OPTIONAL'}
              </span>

              {stage.is_inserted && (
                <span className="px-1.5 py-0.5 rounded-xs bg-light-secondary-container text-light-on-secondary-container font-mono text-[10px]">
                  CON-07 INSERTED
                </span>
              )}
              {stage.parallel_group && (
                <span
                  dir="ltr"
                  className="px-1.5 py-0.5 rounded-xs bg-light-primary-container/60 text-light-on-primary-container font-mono text-[10px]"
                >
                  PARALLEL: {stage.parallel_group}
                </span>
              )}
              {stage.is_removed && (
                <span className="px-1.5 py-0.5 rounded-xs bg-light-error-container text-light-on-error-container font-mono text-[10px]">
                  REMOVED
                </span>
              )}
            </div>

            {/* Backend Timestamps & Durations (no client-side calculation) */}
            <div className="flex flex-wrap items-center gap-x-gutter-lg gap-y-1 text-[12px] text-light-on-surface-variant">
              <span dir="ltr" className="font-mono">
                Std: {stage.standard_days}d
              </span>
              <span dir="ltr" className="font-mono">
                Actual:{' '}
                {breakdown ? `${breakdown.active_hours}h` : 'Unavailable'}
              </span>
              <span dir="ltr" className="font-mono inline-flex items-center gap-1">
                <Clock className="w-3 h-3" aria-hidden="true" />
                Start: {stage.started_at_riyadh || '—'}
              </span>
              <span dir="ltr" className="font-mono">
                End: {stage.ended_at_riyadh || '—'}
              </span>
              <span>
                Party:{' '}
                <span dir={textDir(contractorName)} className="text-light-on-surface">
                  {contractorName}
                </span>
              </span>
            </div>

            {stage.notes && (
              <p
                dir={notesDir}
                className={`mt-0.5 px-gutter-sm py-1 rounded-xs bg-light-surface-container-low/60 border border-light-outline-variant/60 font-body text-body-sm text-light-on-surface-variant ${
                  notesDir === 'rtl' ? 'text-right' : 'text-left'
                }`}
              >
                {stage.notes}
              </p>
            )}
          </div>
        </div>

        {/* Eligible Semantic Actions */}
        {eligibleActions.length > 0 && !bulkMode && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {eligibleActions.includes('START') && (
              <button
                type="button"
                onClick={() => onTriggerAction(stage, 'START')}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-xs bg-brand-blue text-light-on-primary hover:bg-brand-cobalt font-body text-label-sm transition-colors duration-micro"
              >
                <Play className="w-3 h-3" aria-hidden="true" />
                <span>START</span>
              </button>
            )}
            {eligibleActions.includes('END') && (
              <button
                type="button"
                onClick={() => onTriggerAction(stage, 'END')}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm transition-colors duration-micro"
              >
                <CheckCircle2
                  className="w-3 h-3 text-light-tertiary"
                  aria-hidden="true"
                />
                <span>END</span>
              </button>
            )}
            {eligibleActions.includes('END_AND_NEXT') && (
              <button
                type="button"
                onClick={() => onTriggerAction(stage, 'END_AND_NEXT')}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-xs bg-light-tertiary text-light-on-tertiary hover:opacity-90 font-body text-label-sm transition-opacity duration-micro"
              >
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                <span>END &amp; NEXT</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
