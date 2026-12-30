import * as XLSX from 'xlsx'
import type {
  SchemeTypeResponse,
  StageMasterResponse,
} from '../types/adminReference'

export type ReferenceIssueSeverity = 'warning' | 'error'

export interface ReferenceValidationIssue {
  id: string
  severity: ReferenceIssueSeverity
  category:
    | 'DUPLICATE_CODE'
    | 'MISSING_REFERENCE'
    | 'INVALID_SEQUENCE'
    | 'AMBIGUOUS_MAPPING'
    | 'DATA_CLEANING'
    | 'TEMPLATE_PROTECTION'
  rowNumber?: number
  code?: string
  message: string
}

export interface ParsedSchemeType {
  code: string
  name: string
  sourceRow: number
  fromTopTable: boolean
  fromWorkflowBlock: boolean
}

export interface ParsedStage {
  code: string
  name: string
  sourceRow: number
  sourceSection: 'E_F_REFERENCE' | 'WORKFLOW_BLOCK'
  missingFromTopReference: boolean
}

export interface ParsedTemplateStage {
  sequenceOrder: number
  stageCode: string
  stageName: string
  sourceRow: number
  missingFromStageCatalog: boolean
}

export interface ParsedWorkflowTemplate {
  schemeTypeCode: string
  schemeTypeName: string | null
  startRow: number
  endRow: number
  stages: ParsedTemplateStage[]
  duplicateStageCodes: string[]
}

export interface UdsReferenceParseResult {
  sheetName: string
  totalRows: number
  mergedRangeCount: number
  duplicateHeadersDetected: string[]
  schemeTypes: ParsedSchemeType[]
  stages: ParsedStage[]
  templates: ParsedWorkflowTemplate[]
  issues: ReferenceValidationIssue[]
}

export type RecordDiffStatus = 'NEW' | 'EXISTING'

export interface SchemeTypeComparison extends ParsedSchemeType {
  diffStatus: RecordDiffStatus
  existingId: string | null
  existingName: string | null
  isProtectedTemplate: boolean
}

export interface StageComparison extends ParsedStage {
  diffStatus: RecordDiffStatus
  existingId: string | null
  existingName: string | null
}

export interface TemplateComparison extends ParsedWorkflowTemplate {
  diffStatus: 'NEW_TEMPLATE' | 'WOULD_REPLACE_EXISTING' | 'MISSING_SCHEME_TYPE'
  existingSchemeTypeId: string | null
  existingStageCount: number
  isProtected: boolean
  missingStageRefs: string[]
}

export interface UdsReferenceComparison {
  schemeTypes: SchemeTypeComparison[]
  stages: StageComparison[]
  templates: TemplateComparison[]
  counts: {
    parsedSchemeTypes: number
    newSchemeTypes: number
    existingSchemeTypes: number
    parsedStages: number
    newStages: number
    existingStages: number
    parsedTemplates: number
    newTemplates: number
    protectedTemplates: number
    errors: number
    warnings: number
  }
}

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g
const PROTECTED_SCHEME_TYPES = new Set(['801', '802', '901'])

function cleanText(
  raw: unknown,
): { text: string; hadZeroWidth: boolean; hadExtraWhitespace: boolean } {
  if (raw === null || raw === undefined) {
    return { text: '', hadZeroWidth: false, hadExtraWhitespace: false }
  }
  const str = String(raw)
  const hadZeroWidth = ZERO_WIDTH_RE.test(str)
  const noZeroWidth = str.replace(ZERO_WIDTH_RE, '')
  const trimmed = noZeroWidth.trim()
  const hadExtraWhitespace = noZeroWidth !== trimmed
  return { text: trimmed, hadZeroWidth, hadExtraWhitespace }
}

function cleanCode(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  if (typeof raw === 'number') {
    return Number.isInteger(raw) ? String(raw) : String(raw).trim()
  }
  return String(raw).replace(ZERO_WIDTH_RE, '').trim()
}

function getCellValue(ws: XLSX.WorkSheet, row0: number, col0: number): unknown {
  const addr = XLSX.utils.encode_cell({ r: row0, c: col0 })
  const cell = ws[addr] as XLSX.CellObject | undefined
  return cell ? cell.v : undefined
}

export function parseUdsReferenceWorkbook(
  buffer: ArrayBuffer,
): UdsReferenceParseResult {
  const wb = XLSX.read(buffer, { type: 'array' })
  const sheetName = wb.SheetNames[0]
  if (!sheetName) {
    throw new Error('Workbook contains no worksheets.')
  }
  const ws = wb.Sheets[sheetName]
  const ref = ws['!ref']
  if (!ref) {
    throw new Error(`Worksheet "${sheetName}" is empty.`)
  }

  const range = XLSX.utils.decode_range(ref)
  const merges = ws['!merges'] ?? []
  const issues: ReferenceValidationIssue[] = []
  let issueSeq = 1
  const pushIssue = (issue: Omit<ReferenceValidationIssue, 'id'>) => {
    issues.push({ id: `iss-${issueSeq++}`, ...issue })
  }

  // Detect duplicate headers in Row 1 (index 0)
  const seenHeaders = new Map<string, number>()
  const duplicateHeadersDetected: string[] = []
  for (let c = 0; c <= range.e.c; c++) {
    const { text } = cleanText(getCellValue(ws, 0, c))
    if (!text) continue
    if (seenHeaders.has(text)) {
      duplicateHeadersDetected.push(text)
    } else {
      seenHeaders.set(text, c + 1)
    }
  }
  if (duplicateHeadersDetected.length > 0) {
    pushIssue({
      severity: 'warning',
      category: 'AMBIGUOUS_MAPPING',
      rowNumber: 1,
      message: `Duplicate Arabic header(s) detected in Row 1 (${duplicateHeadersDetected.join(', ')}); parser uses column positions and section boundaries.`,
    })
  }

  // 1. Parse Scheme Types (A2:B22 -> rows 1..21, cols 0..1)
  const schemeTypeMap = new Map<string, ParsedSchemeType>()
  const topSectionEndRow = Math.min(31, range.e.r)
  for (let r = 1; r <= topSectionEndRow; r++) {
    const rawName = getCellValue(ws, r, 0)
    const rawCode = getCellValue(ws, r, 1)
    const { text: name, hadZeroWidth, hadExtraWhitespace } = cleanText(rawName)
    const code = cleanCode(rawCode)

    if (!code && !name) continue
    if (hadZeroWidth || hadExtraWhitespace) {
      pushIssue({
        severity: 'warning',
        category: 'DATA_CLEANING',
        rowNumber: r + 1,
        code: code || undefined,
        message: `Cleaned ${hadZeroWidth ? 'zero-width space' : 'trailing whitespace'} in Scheme Type row ${r + 1}.`,
      })
    }

    if (!code) {
      pushIssue({
        severity: 'error',
        category: 'INVALID_SEQUENCE',
        rowNumber: r + 1,
        message: `Scheme Type row ${r + 1} has description "${name}" but missing code in column B.`,
      })
      continue
    }

    if (schemeTypeMap.has(code)) {
      pushIssue({
        severity: 'warning',
        category: 'DUPLICATE_CODE',
        rowNumber: r + 1,
        code,
        message: `Duplicate Scheme Type code "${code}" in top reference table (row ${r + 1}).`,
      })
      continue
    }

    schemeTypeMap.set(code, {
      code,
      name: name || code,
      sourceRow: r + 1,
      fromTopTable: true,
      fromWorkflowBlock: false,
    })
  }

  // 2. Parse Stage/Action References (E2:F31 -> rows 1..30, cols 4..5)
  const stageMap = new Map<string, ParsedStage>()
  for (let r = 1; r <= topSectionEndRow; r++) {
    const rawName = getCellValue(ws, r, 4)
    const rawCode = getCellValue(ws, r, 5)
    const { text: name, hadZeroWidth, hadExtraWhitespace } = cleanText(rawName)
    const code = cleanCode(rawCode)

    if (!code && !name) continue
    if (hadZeroWidth || hadExtraWhitespace) {
      pushIssue({
        severity: 'warning',
        category: 'DATA_CLEANING',
        rowNumber: r + 1,
        code: code || undefined,
        message: `Cleaned ${hadZeroWidth ? 'zero-width space (\\u200B)' : 'trailing whitespace'} in Stage reference row ${r + 1} (Cols E–F).`,
      })
    }

    if (!code) {
      pushIssue({
        severity: 'error',
        category: 'MISSING_REFERENCE',
        rowNumber: r + 1,
        message: `Stage row ${r + 1} in Col E ("${name}") has no action code in Col F.`,
      })
      continue
    }

    if (stageMap.has(code)) {
      pushIssue({
        severity: 'warning',
        category: 'DUPLICATE_CODE',
        rowNumber: r + 1,
        code,
        message: `Duplicate Stage code "${code}" in Cols E–F (row ${r + 1}).`,
      })
      continue
    }

    stageMap.set(code, {
      code,
      name: name || code,
      sourceRow: r + 1,
      sourceSection: 'E_F_REFERENCE',
      missingFromTopReference: false,
    })
  }

  // Build merge lookup for Column A (col 0)
  const colAMergeStart = new Map<number, { endRow: number; code: string }>()
  for (const m of merges) {
    if (m.s.c === 0 && m.e.c === 0) {
      const code = cleanCode(getCellValue(ws, m.s.r, 0))
      if (code) {
        colAMergeStart.set(m.s.r, { endRow: m.e.r, code })
      }
    }
  }

  // 3. Parse Workflow Sequence Blocks (rows >= 32, typically 59..506)
  const templates: ParsedWorkflowTemplate[] = []
  let activeTemplate: ParsedWorkflowTemplate | null = null
  let activeMergeEndRow = -1
  let pendingLeadingRows: Array<{
    row: number
    colB: { text: string; hadZeroWidth: boolean; hadExtraWhitespace: boolean }
    colC: string
  }> = []

  const finalizeActiveTemplate = () => {
    if (!activeTemplate) return
    if (activeTemplate.stages.length > 0) {
      templates.push(activeTemplate)
    }
    activeTemplate = null
    activeMergeEndRow = -1
  }

  const flushOrphanPendingRows = () => {
    for (const p of pendingLeadingRows) {
      pushIssue({
        severity: 'error',
        category: 'INVALID_SEQUENCE',
        rowNumber: p.row,
        code: p.colC || undefined,
        message: `Orphan stage row ${p.row} ("${p.colB.text}" / ${p.colC || 'no code'}) outside any merged Scheme Type block.`,
      })
    }
    pendingLeadingRows = []
  }

  const appendStageToActive = (
    rowNum: number,
    colB: { text: string; hadZeroWidth: boolean; hadExtraWhitespace: boolean },
    colC: string,
  ) => {
    if (!activeTemplate) return
    activeTemplate.endRow = rowNum
    if (!colC && !colB.text) return

    if (colB.hadZeroWidth || colB.hadExtraWhitespace) {
      pushIssue({
        severity: 'warning',
        category: 'DATA_CLEANING',
        rowNumber: rowNum,
        code: colC || undefined,
        message: `Cleaned ${colB.hadZeroWidth ? 'zero-width space (\\u200B)' : 'trailing whitespace'} in workflow stage at row ${rowNum}.`,
      })
    }

    if (!colC) {
      pushIssue({
        severity: 'error',
        category: 'MISSING_REFERENCE',
        rowNumber: rowNum,
        message: `Workflow stage "${colB.text}" at row ${rowNum} (Scheme Type ${activeTemplate.schemeTypeCode}) is missing action code in Col C.`,
      })
      return
    }

    let missingFromTop = false
    if (!stageMap.has(colC)) {
      missingFromTop = true
      stageMap.set(colC, {
        code: colC,
        name: colB.text || colC,
        sourceRow: rowNum,
        sourceSection: 'WORKFLOW_BLOCK',
        missingFromTopReference: true,
      })
      pushIssue({
        severity: 'warning',
        category: 'MISSING_REFERENCE',
        rowNumber: rowNum,
        code: colC,
        message: `Stage code "${colC}" (${colB.text}) used in workflow blocks is not listed in the top E2:F31 reference table.`,
      })
    }

    const alreadyInTemplate = activeTemplate.stages.some(
      (s) => s.stageCode === colC,
    )
    if (alreadyInTemplate) {
      if (!activeTemplate.duplicateStageCodes.includes(colC)) {
        activeTemplate.duplicateStageCodes.push(colC)
      }
      pushIssue({
        severity: 'error',
        category: 'DUPLICATE_CODE',
        rowNumber: rowNum,
        code: colC,
        message: `Duplicate stage code "${colC}" inside Scheme Type ${activeTemplate.schemeTypeCode} workflow (row ${rowNum}).`,
      })
    }

    activeTemplate.stages.push({
      sequenceOrder: activeTemplate.stages.length + 1,
      stageCode: colC,
      stageName: colB.text || stageMap.get(colC)?.name || colC,
      sourceRow: rowNum,
      missingFromStageCatalog: missingFromTop,
    })
  }

  for (let r = 32; r <= range.e.r; r++) {
    const mergeInfo = colAMergeStart.get(r)
    const colACode = mergeInfo ? mergeInfo.code : cleanCode(getCellValue(ws, r, 0))
    const colB = cleanText(getCellValue(ws, r, 1))
    const colC = cleanCode(getCellValue(ws, r, 2))

    const isBlankSeparator = !colACode && !colB.text && !colC
    if (isBlankSeparator) {
      flushOrphanPendingRows()
      finalizeActiveTemplate()
      continue
    }

    // Start new workflow block if Col A has a scheme type code (or merged block starts)
    if (colACode && (!activeTemplate || r > activeMergeEndRow || activeTemplate.schemeTypeCode !== colACode)) {
      finalizeActiveTemplate()
      const knownType = schemeTypeMap.get(colACode)
      const blockStartRow =
        pendingLeadingRows.length > 0 ? pendingLeadingRows[0].row : r + 1

      if (knownType) {
        knownType.fromWorkflowBlock = true
      } else {
        schemeTypeMap.set(colACode, {
          code: colACode,
          name: colACode,
          sourceRow: blockStartRow,
          fromTopTable: false,
          fromWorkflowBlock: true,
        })
        pushIssue({
          severity: 'warning',
          category: 'AMBIGUOUS_MAPPING',
          rowNumber: blockStartRow,
          code: colACode,
          message: `Scheme Type "${colACode}" appears in workflow block (row ${blockStartRow}) but is not listed in A2:B22.`,
        })
      }

      activeMergeEndRow = mergeInfo ? mergeInfo.endRow : r
      activeTemplate = {
        schemeTypeCode: colACode,
        schemeTypeName: knownType?.name ?? null,
        startRow: blockStartRow,
        endRow: r + 1,
        stages: [],
        duplicateStageCodes: [],
      }

      for (const pending of pendingLeadingRows) {
        pushIssue({
          severity: 'warning',
          category: 'DATA_CLEANING',
          rowNumber: pending.row,
          code: pending.colC || undefined,
          message: `Associated unmerged leading stage row ${pending.row} (${pending.colC || pending.colB.text}) with Scheme Type "${colACode}" starting at row ${r + 1}.`,
        })
        appendStageToActive(pending.row, pending.colB, pending.colC)
      }
      pendingLeadingRows = []
    }

    if (!activeTemplate) {
      if (colB.text || colC) {
        pendingLeadingRows.push({ row: r + 1, colB, colC })
      }
      continue
    }

    appendStageToActive(r + 1, colB, colC)
  }
  flushOrphanPendingRows()
  finalizeActiveTemplate()

  // Check top-table scheme types with no workflow sequence
  for (const st of schemeTypeMap.values()) {
    if (st.fromTopTable && !st.fromWorkflowBlock) {
      pushIssue({
        severity: 'warning',
        category: 'AMBIGUOUS_MAPPING',
        rowNumber: st.sourceRow,
        code: st.code,
        message: `Scheme Type "${st.code}" (${st.name}) is in A2:B22 but has no workflow sequence block in rows 59–506.`,
      })
    }
  }

  return {
    sheetName,
    totalRows: range.e.r + 1,
    mergedRangeCount: merges.length,
    duplicateHeadersDetected,
    schemeTypes: Array.from(schemeTypeMap.values()),
    stages: Array.from(stageMap.values()),
    templates,
    issues,
  }
}

export function compareReferenceWithExisting(
  parsed: UdsReferenceParseResult,
  existingStages: StageMasterResponse[],
  existingSchemeTypes: SchemeTypeResponse[],
): UdsReferenceComparison {
  const existingStageByCode = new Map(
    existingStages.map((s) => [s.code.trim().toUpperCase(), s]),
  )
  const existingTypeByCode = new Map(
    existingSchemeTypes.map((st) => [st.code.trim(), st]),
  )

  const schemeTypes: SchemeTypeComparison[] = parsed.schemeTypes.map((st) => {
    const existing = existingTypeByCode.get(st.code)
    return {
      ...st,
      diffStatus: existing ? 'EXISTING' : 'NEW',
      existingId: existing?.id ?? null,
      existingName: existing?.name ?? null,
      isProtectedTemplate:
        PROTECTED_SCHEME_TYPES.has(st.code) ||
        Boolean(existing && existing.template_stages.length > 0),
    }
  })

  const stages: StageComparison[] = parsed.stages.map((s) => {
    const existing = existingStageByCode.get(s.code.toUpperCase())
    return {
      ...s,
      diffStatus: existing ? 'EXISTING' : 'NEW',
      existingId: existing?.id ?? null,
      existingName: existing?.name ?? null,
    }
  })

  const templates: TemplateComparison[] = parsed.templates.map((tpl) => {
    const existing = existingTypeByCode.get(tpl.schemeTypeCode)
    const missingStageRefs = tpl.stages
      .filter((s) => !existingStageByCode.has(s.stageCode.toUpperCase()))
      .map((s) => s.stageCode)

    const existingStageCount = existing?.template_stages.length ?? 0
    const isProtected =
      PROTECTED_SCHEME_TYPES.has(tpl.schemeTypeCode) || existingStageCount > 0

    let diffStatus: TemplateComparison['diffStatus'] = 'NEW_TEMPLATE'
    if (!existing) {
      diffStatus = 'MISSING_SCHEME_TYPE'
    } else if (existingStageCount > 0) {
      diffStatus = 'WOULD_REPLACE_EXISTING'
    }

    return {
      ...tpl,
      diffStatus,
      existingSchemeTypeId: existing?.id ?? null,
      existingStageCount,
      isProtected,
      missingStageRefs,
    }
  })

  const errors = parsed.issues.filter((i) => i.severity === 'error').length
  const warnings = parsed.issues.filter((i) => i.severity === 'warning').length

  return {
    schemeTypes,
    stages,
    templates,
    counts: {
      parsedSchemeTypes: schemeTypes.length,
      newSchemeTypes: schemeTypes.filter((s) => s.diffStatus === 'NEW').length,
      existingSchemeTypes: schemeTypes.filter(
        (s) => s.diffStatus === 'EXISTING',
      ).length,
      parsedStages: stages.length,
      newStages: stages.filter((s) => s.diffStatus === 'NEW').length,
      existingStages: stages.filter((s) => s.diffStatus === 'EXISTING').length,
      parsedTemplates: templates.length,
      newTemplates: templates.filter((t) => t.diffStatus === 'NEW_TEMPLATE')
        .length,
      protectedTemplates: templates.filter((t) => t.isProtected).length,
      errors,
      warnings,
    },
  }
}
