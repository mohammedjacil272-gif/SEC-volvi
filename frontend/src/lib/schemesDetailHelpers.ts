import type {
  SchemeAssignmentResponse,
  SchemeDetailResponse,
  SchemeStageResponse,
  StageSemanticAction,
} from '../types/schemes'

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/

export function textDir(value: string | null | undefined): 'rtl' | 'ltr' {
  if (!value) return 'ltr'
  return ARABIC_CHAR_RE.test(value) ? 'rtl' : 'ltr'
}

export function canMutateStages(role: string | undefined | null): boolean {
  return role === 'CONTRACTOR_USER' || role === 'CONTRACTOR_SUPERVISOR'
}

export function canEarlyCloseScheme(role: string | undefined | null): boolean {
  return role === 'CONTRACTOR_SUPERVISOR'
}

export function isSchemeMutable(scheme: SchemeDetailResponse): boolean {
  return scheme.lifecycle_status === 'OPEN'
}

export function getActiveAssignment(
  scheme: SchemeDetailResponse,
): SchemeAssignmentResponse | null {
  if (!scheme.assignment_history.length) return null
  if (scheme.current_assignment_id) {
    const match = scheme.assignment_history.find(
      (a) => a.id === scheme.current_assignment_id,
    )
    if (match) return match
  }
  return [...scheme.assignment_history].sort(
    (a, b) => b.assignment_seq - a.assignment_seq,
  )[0]
}

export function isAssignmentMutable(
  scheme: SchemeDetailResponse,
  assignment: SchemeAssignmentResponse | null,
  role: string | undefined | null,
): boolean {
  if (!assignment || !canMutateStages(role) || !isSchemeMutable(scheme)) {
    return false
  }
  return !assignment.is_read_only && assignment.status === 'OPEN'
}

/**
 * Returns backend-supported semantic stage actions for a given stage.
 * Never invents markers or infers actions from stage names.
 */
export function getEligibleStageActions(
  stage: SchemeStageResponse,
  assignmentMutable: boolean,
): StageSemanticAction[] {
  if (!assignmentMutable || stage.is_removed) return []
  const status = stage.status.toUpperCase()
  if (status === 'NOT_STARTED') {
    return ['START']
  }
  if (status === 'IN_PROGRESS') {
    return ['END', 'END_AND_NEXT']
  }
  return []
}
