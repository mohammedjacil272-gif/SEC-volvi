import { useMemo, useState } from 'react'
import { CheckSquare, Plus } from 'lucide-react'
import type {
  SchemeAssignmentResponse,
  SchemeStageResponse,
  StageDurationBreakdown,
  StageSemanticAction,
} from '../../types/schemes'
import { SemanticMarkerLegend } from './SemanticMarkerLegend'
import { StageTimelineItem } from './StageTimelineItem'

interface StageTimelineProps {
  assignment: SchemeAssignmentResponse | null
  assignmentMutable: boolean
  stageBreakdown: StageDurationBreakdown[]
  onTriggerAction: (
    stage: SchemeStageResponse,
    action: StageSemanticAction,
  ) => void
  onTriggerBulkAction: (
    stageIds: string[],
    action: StageSemanticAction,
  ) => void
  onOpenInsertStage: () => void
}

export function StageTimeline({
  assignment,
  assignmentMutable,
  stageBreakdown,
  onTriggerAction,
  onTriggerBulkAction,
  onOpenInsertStage,
}: StageTimelineProps) {
  const [bulkMode, setBulkMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const breakdownMap = useMemo(() => {
    const map = new Map<string, StageDurationBreakdown>()
    for (const item of stageBreakdown) {
      map.set(item.scheme_stage_id, item)
    }
    return map
  }, [stageBreakdown])

  const orderedStages = useMemo(() => {
    if (!assignment) return []
    return [...assignment.stages].sort(
      (a, b) =>
        a.sequence_order - b.sequence_order ||
        a.stage_code.localeCompare(b.stage_code),
    )
  }, [assignment])

  const selectedStages = useMemo(
    () => orderedStages.filter((s) => selectedIds.includes(s.id)),
    [orderedStages, selectedIds],
  )

  const canBulkStart =
    selectedStages.length > 0 &&
    selectedStages.every(
      (s) => !s.is_removed && s.status.toUpperCase() === 'NOT_STARTED',
    )
  const canBulkEnd =
    selectedStages.length > 0 &&
    selectedStages.every(
      (s) => !s.is_removed && s.status.toUpperCase() === 'IN_PROGRESS',
    )

  function toggleBulkId(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  if (!assignment) {
    return (
      <div className="border border-light-outline-variant rounded-xs bg-light-surface p-gutter-xl text-center">
        <p className="font-headline text-headline-sm text-light-on-surface">
          No active assignment found
        </p>
        <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
          This scheme does not currently have an assignment with stages.
        </p>
      </div>
    )
  }

  return (
    <div className="animate-reveal flex flex-col gap-gutter-md">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <SemanticMarkerLegend />

        {assignmentMutable && (
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => {
                setBulkMode((prev) => !prev)
                setSelectedIds([])
              }}
              className={`inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border font-body text-label-sm transition-colors duration-micro ${
                bulkMode
                  ? 'border-brand-blue bg-light-primary-container text-light-primary'
                  : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{bulkMode ? 'Exit Bulk Mode' : 'Bulk Mode'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenInsertStage}
              className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm transition-colors duration-micro"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Insert Stage (CON-07)</span>
            </button>
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {bulkMode && assignmentMutable && (
        <div className="animate-alert-enter px-gutter-md py-gutter-sm rounded-xs border border-brand-blue/30 bg-light-primary-container/40 flex flex-wrap items-center justify-between gap-gutter-sm">
          <span className="font-mono text-mono-sm text-light-on-surface">
            {selectedIds.length} stage(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!canBulkStart}
              onClick={() => onTriggerBulkAction(selectedIds, 'START')}
              className="h-7 px-2.5 rounded-xs bg-brand-blue text-light-on-primary font-body text-label-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Bulk START
            </button>
            <button
              type="button"
              disabled={!canBulkEnd}
              onClick={() => onTriggerBulkAction(selectedIds, 'END')}
              className="h-7 px-2.5 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-label-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Bulk END
            </button>
            <button
              type="button"
              disabled={!canBulkEnd}
              onClick={() => onTriggerBulkAction(selectedIds, 'END_AND_NEXT')}
              className="h-7 px-2.5 rounded-xs bg-light-tertiary text-light-on-tertiary font-body text-label-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Bulk END &amp; NEXT
            </button>
          </div>
        </div>
      )}

      {/* Stage List */}
      {orderedStages.length === 0 ? (
        <div className="border border-light-outline-variant rounded-xs bg-light-surface p-gutter-xl text-center">
          <p className="font-headline text-headline-sm text-light-on-surface">
            No stages in this assignment
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
            Use Insert Stage (CON-07) if stages need to be added.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-sm">
          {orderedStages.map((stage) => (
            <StageTimelineItem
              key={stage.id}
              stage={stage}
              breakdown={breakdownMap.get(stage.id)}
              assignmentMutable={assignmentMutable}
              contractorName={assignment.contractor_name}
              bulkMode={bulkMode}
              selectedForBulk={selectedIds.includes(stage.id)}
              onToggleBulk={toggleBulkId}
              onTriggerAction={onTriggerAction}
            />
          ))}
        </div>
      )}
    </div>
  )
}
