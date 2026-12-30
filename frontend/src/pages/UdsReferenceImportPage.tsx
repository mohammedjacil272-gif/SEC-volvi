import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import axios from 'axios'
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CloudUpload,
  FileSpreadsheet,
  Info,
  Layers,
  ListChecks,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import { adminReferenceApi } from '../lib/adminReferenceApi'
import {
  compareReferenceWithExisting,
  parseUdsReferenceWorkbook,
  type UdsReferenceComparison,
  type UdsReferenceParseResult,
} from '../lib/udsReferenceParser'
import type {
  SchemeTypeResponse,
  StageMasterResponse,
} from '../types/adminReference'

type PreviewTab = 'scheme_types' | 'stages' | 'templates' | 'issues'
type IssueFilter = 'all' | 'errors' | 'warnings'

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/

function textDir(value: string | null | undefined): 'rtl' | 'ltr' {
  if (!value) return 'ltr'
  return ARABIC_CHAR_RE.test(value) ? 'rtl' : 'ltr'
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
}

export function UdsReferenceImportPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [existingStages, setExistingStages] = useState<StageMasterResponse[]>(
    [],
  )
  const [existingTypes, setExistingTypes] = useState<SchemeTypeResponse[]>([])
  const [refLoading, setRefLoading] = useState(true)
  const [refError, setRefError] = useState<string | null>(null)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [parsed, setParsed] = useState<UdsReferenceParseResult | null>(null)
  const [activeTab, setActiveTab] = useState<PreviewTab>('scheme_types')
  const [issueFilter, setIssueFilter] = useState<IssueFilter>('all')
  const [selectedTemplateCode, setSelectedTemplateCode] = useState<
    string | null
  >(null)

  const fetchExistingReference = useCallback(async (signal?: AbortSignal) => {
    setRefLoading(true)
    setRefError(null)
    try {
      const [stages, types] = await Promise.all([
        adminReferenceApi.listStages(signal),
        adminReferenceApi.listSchemeTypes(signal),
      ])
      setExistingStages(stages)
      setExistingTypes(types)
    } catch (err) {
      if (axios.isCancel(err)) return
      if (axios.isAxiosError(err)) {
        const detail =
          typeof err.response?.data?.detail === 'string'
            ? err.response.data.detail
            : null
        setRefError(
          detail ||
            (err.response
              ? `Failed to load existing reference catalog (HTTP ${err.response.status}).`
              : 'Backend unreachable while loading existing Stage Master and Templates.'),
        )
      } else {
        setRefError('Unexpected error loading existing reference catalog.')
      }
    } finally {
      if (!signal?.aborted) setRefLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchExistingReference(controller.signal)
    return () => controller.abort()
  }, [fetchExistingReference])

  async function processFile(file: File | null) {
    setParseError(null)
    setParsed(null)
    setSelectedTemplateCode(null)

    if (!file) {
      setSelectedFile(null)
      return
    }

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setSelectedFile(null)
      setParseError(
        `Unsupported file "${file.name}". Select a valid .xlsx UDS reference workbook.`,
      )
      return
    }

    try {
      const buffer = await file.arrayBuffer()
      const result = parseUdsReferenceWorkbook(buffer)
      setSelectedFile(file)
      setParsed(result)
      setSelectedTemplateCode(result.templates[0]?.schemeTypeCode ?? null)
    } catch (err) {
      setSelectedFile(null)
      setParseError(
        err instanceof Error
          ? err.message
          : 'Failed to parse the .xlsx reference workbook.',
      )
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null
    void processFile(file)
    e.target.value = ''
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0] ?? null
    void processFile(file)
  }

  const comparison: UdsReferenceComparison | null = useMemo(() => {
    if (!parsed) return null
    return compareReferenceWithExisting(parsed, existingStages, existingTypes)
  }, [parsed, existingStages, existingTypes])

  const activeTemplate = useMemo(() => {
    if (!comparison) return null
    return (
      comparison.templates.find(
        (t) => t.schemeTypeCode === selectedTemplateCode,
      ) ??
      comparison.templates[0] ??
      null
    )
  }, [comparison, selectedTemplateCode])

  const sortedFilteredIssues = useMemo(() => {
    if (!parsed) return []
    const sorted = [...parsed.issues].sort((a, b) => {
      if (a.severity === b.severity) return 0
      return a.severity === 'error' ? -1 : 1
    })
    if (issueFilter === 'errors') {
      return sorted.filter((i) => i.severity === 'error')
    }
    if (issueFilter === 'warnings') {
      return sorted.filter((i) => i.severity === 'warning')
    }
    return sorted
  }, [parsed, issueFilter])

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            UDS Reference Import
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Parse, validate, and preview Arabic UDS reference workbooks against
            Stage Master and Scheme Type Templates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchExistingReference()}
          disabled={refLoading}
          className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm transition-colors duration-micro disabled:opacity-60"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${refLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh Catalog</span>
        </button>
      </header>

      {/* Phase 1 Protection Banner */}
      <section
        role="status"
        className="border border-brand-blue/30 bg-light-primary-container/50 rounded-xs px-gutter-lg py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-md"
      >
        <div className="flex items-start gap-gutter-sm">
          <ShieldAlert
            className="w-4 h-4 text-light-primary shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="font-body text-body-sm text-light-on-surface">
            <span className="font-semibold text-light-primary">
              Phase 1 Preview Only:
            </span>{' '}
            Read-only validation mode. No database records are created or
            modified, and existing templates for{' '}
            <span className="font-mono font-semibold">801</span>,{' '}
            <span className="font-mono font-semibold">802</span>, and{' '}
            <span className="font-mono font-semibold">901</span> are strictly
            protected.
          </p>
        </div>
        <span className="font-mono text-[11px] text-light-on-surface-variant">
          Catalog: {existingStages.length} stages · {existingTypes.length}{' '}
          scheme types
        </span>
      </section>

      {refError && (
        <div
          role="alert"
          className="animate-alert-enter p-gutter-md rounded-xs bg-light-error-container border border-light-error/30 flex items-center justify-between gap-gutter-md text-body-sm text-light-on-error-container"
        >
          <div className="flex items-center gap-gutter-sm">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{refError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchExistingReference()}
            className="px-2.5 py-1 rounded-xs bg-light-surface border border-light-error/30 font-body text-label-sm"
          >
            Retry
          </button>
        </div>
      )}

      {/* Upload Dropzone */}
      <section className="border border-light-outline-variant rounded-xs bg-light-surface p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h3 className="font-headline text-headline-sm text-light-on-surface">
              Select UDS Reference Workbook (.xlsx)
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Supports multi-section Arabic codebooks (A2:B22 Scheme Types,
              E2:F31 Stages, rows 59–506 merged workflow sequences).
            </p>
          </div>
          {selectedFile && (
            <button
              type="button"
              onClick={() => void processFile(null)}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-xs border border-light-outline-variant bg-light-surface text-light-error hover:bg-light-error-container/50 font-body text-label-sm"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`border border-dashed rounded-xs px-gutter-lg py-gutter-lg flex flex-col items-center text-center gap-gutter-xs transition-all duration-hover ${
            isDragging
              ? 'border-brand-blue bg-light-primary-container/50'
              : 'border-light-outline-variant bg-light-surface-container-low/40 hover:border-brand-blue/50'
          }`}
        >
          <CloudUpload
            className="w-6 h-6 text-brand-blue"
            aria-hidden="true"
          />
          <p className="font-body text-label-md text-light-on-surface">
            Drop UDS reference .xlsx workbook here
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Parsed locally in browser memory · Original file is never modified
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Browse UDS reference workbook"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-1 px-3 py-1 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-label-sm hover:bg-light-surface-container-low transition-colors duration-micro"
          >
            Browse Workbook
          </button>
        </div>

        {parseError && (
          <div
            role="alert"
            className="animate-alert-enter p-gutter-sm rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-start gap-gutter-sm"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {selectedFile && parsed && (
          <div className="animate-alert-enter px-gutter-md py-gutter-sm rounded-xs border border-light-outline-variant bg-light-surface-container-low/40 flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <FileSpreadsheet
                className="w-4 h-4 text-light-tertiary shrink-0"
                aria-hidden="true"
              />
              <span
                dir="auto"
                className="font-mono text-mono-sm text-light-on-surface truncate"
              >
                {selectedFile.name}
              </span>
              <span className="font-mono text-[11px] text-light-on-surface-variant">
                ({formatBytes(selectedFile.size)})
              </span>
            </div>
            <div className="font-mono text-[11px] text-light-on-surface-variant">
              Sheet: {parsed.sheetName} · {parsed.totalRows} rows ·{' '}
              {parsed.mergedRangeCount} merged ranges
            </div>
          </div>
        )}
      </section>

      {/* Preview Results */}
      {comparison && parsed && (
        <section className="animate-reveal flex flex-col gap-gutter-md">
          {/* Summary Ledger Strip */}
          <div className="border border-light-outline-variant rounded-xs bg-light-surface grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant">
            <div className="px-gutter-md py-gutter-sm">
              <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                Scheme Types
              </div>
              <div className="font-mono text-mono-lg text-light-on-surface tabular-nums mt-0.5">
                {comparison.counts.parsedSchemeTypes}
              </div>
              <div className="font-mono text-[11px] text-light-on-surface-variant">
                {comparison.counts.newSchemeTypes} new ·{' '}
                {comparison.counts.existingSchemeTypes} existing
              </div>
            </div>
            <div className="px-gutter-md py-gutter-sm">
              <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                Stages
              </div>
              <div className="font-mono text-mono-lg text-light-on-surface tabular-nums mt-0.5">
                {comparison.counts.parsedStages}
              </div>
              <div className="font-mono text-[11px] text-light-on-surface-variant">
                {comparison.counts.newStages} new ·{' '}
                {comparison.counts.existingStages} existing
              </div>
            </div>
            <div className="px-gutter-md py-gutter-sm">
              <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                Workflows
              </div>
              <div className="font-mono text-mono-lg text-light-primary tabular-nums mt-0.5">
                {comparison.counts.parsedTemplates}
              </div>
              <div className="font-mono text-[11px] text-light-on-surface-variant">
                {comparison.counts.newTemplates} new
              </div>
            </div>
            <div className="px-gutter-md py-gutter-sm">
              <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                Protected
              </div>
              <div className="font-mono text-mono-lg text-light-warning tabular-nums mt-0.5">
                {comparison.counts.protectedTemplates}
              </div>
              <div className="font-mono text-[11px] text-light-on-surface-variant">
                801/802/901 guarded
              </div>
            </div>
            <div className="px-gutter-md py-gutter-sm">
              <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                Warnings
              </div>
              <div className="font-mono text-mono-lg text-light-warning tabular-nums mt-0.5">
                {comparison.counts.warnings}
              </div>
              <div className="font-mono text-[11px] text-light-on-surface-variant">
                Cleaning &amp; refs
              </div>
            </div>
            <div className="px-gutter-md py-gutter-sm">
              <div className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                Errors
              </div>
              <div className="font-mono text-mono-lg text-light-error tabular-nums mt-0.5">
                {comparison.counts.errors}
              </div>
              <div className="font-mono text-[11px] text-light-on-surface-variant">
                Blocking issues
              </div>
            </div>
          </div>

          {/* Section Tabs */}
          <div className="border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden">
            <div
              className="border-b border-light-outline-variant px-gutter-lg flex flex-wrap items-center gap-gutter-sm bg-light-surface-container-low/40"
              role="tablist"
              aria-label="UDS Reference Preview Sections"
            >
              {(
                [
                  {
                    id: 'scheme_types',
                    label: `Scheme Types (${comparison.schemeTypes.length})`,
                    icon: BookOpen,
                  },
                  {
                    id: 'stages',
                    label: `Stages (${comparison.stages.length})`,
                    icon: Layers,
                  },
                  {
                    id: 'templates',
                    label: `Workflow Templates (${comparison.templates.length})`,
                    icon: ListChecks,
                  },
                  {
                    id: 'issues',
                    label: `Validation & Warnings (${parsed.issues.length})`,
                    icon: AlertTriangle,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon
                const active = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 py-2.5 px-2 border-b-2 font-body text-label-sm transition-colors duration-micro ${
                      active
                        ? 'border-brand-blue text-light-primary'
                        : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                )
              })}
            </div>

            {/* Tab 1: Scheme Types */}
            {activeTab === 'scheme_types' && (
              <div className="overflow-x-auto max-h-[460px]">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Code
                      </th>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Arabic Description (Workbook)
                      </th>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Source
                      </th>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        DB Status
                      </th>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Protection
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant/70">
                    {comparison.schemeTypes.map((st) => (
                      <tr
                        key={st.code}
                        className="hover:bg-light-surface-container-low/40"
                      >
                        <td
                          dir="ltr"
                          className="px-gutter-lg py-2 font-mono text-mono-sm text-light-primary font-semibold"
                        >
                          {st.code}
                        </td>
                        <td
                          dir={textDir(st.name)}
                          className={`px-gutter-lg py-2 font-body text-body-sm text-light-on-surface ${
                            textDir(st.name) === 'rtl'
                              ? 'text-right'
                              : 'text-left'
                          }`}
                        >
                          {st.name}
                        </td>
                        <td className="px-gutter-lg py-2 font-mono text-[11px] text-light-on-surface-variant">
                          {st.fromTopTable ? 'A2:B22' : 'Workflow Block'} (R
                          {st.sourceRow})
                        </td>
                        <td className="px-gutter-lg py-2">
                          <span
                            className={`px-2 py-0.5 rounded-xs font-mono text-label-sm ${
                              st.diffStatus === 'NEW'
                                ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                                : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant'
                            }`}
                          >
                            {st.diffStatus}
                          </span>
                        </td>
                        <td className="px-gutter-lg py-2">
                          {st.isProtectedTemplate ? (
                            <span className="px-2 py-0.5 rounded-xs bg-light-warning-container text-light-on-warning-container font-mono text-label-sm">
                              PROTECTED
                            </span>
                          ) : (
                            <span className="font-mono text-[11px] text-muted-slate">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 2: Stages */}
            {activeTab === 'stages' && (
              <div className="overflow-x-auto max-h-[460px]">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Action Code
                      </th>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Arabic Stage Name
                      </th>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Source Section
                      </th>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        DB Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant/70">
                    {comparison.stages.map((s) => (
                      <tr
                        key={s.code}
                        className="hover:bg-light-surface-container-low/40"
                      >
                        <td
                          dir="ltr"
                          className="px-gutter-lg py-2 font-mono text-mono-sm text-light-primary font-semibold"
                        >
                          {s.code}
                        </td>
                        <td
                          dir={textDir(s.name)}
                          className={`px-gutter-lg py-2 font-body text-body-sm text-light-on-surface ${
                            textDir(s.name) === 'rtl'
                              ? 'text-right'
                              : 'text-left'
                          }`}
                        >
                          {s.name}
                        </td>
                        <td className="px-gutter-lg py-2 font-mono text-[11px] text-light-on-surface-variant">
                          {s.missingFromTopReference
                            ? `Workflow B/C only (R${s.sourceRow})`
                            : `E2:F31 (R${s.sourceRow})`}
                        </td>
                        <td className="px-gutter-lg py-2">
                          <span
                            className={`px-2 py-0.5 rounded-xs font-mono text-label-sm ${
                              s.diffStatus === 'NEW'
                                ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                                : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant'
                            }`}
                          >
                            {s.diffStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 3: Workflow Templates */}
            {activeTab === 'templates' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-light-outline-variant">
                <div className="lg:col-span-5 max-h-[460px] overflow-y-auto divide-y divide-light-outline-variant/60">
                  {comparison.templates.map((tpl) => {
                    const selected =
                      activeTemplate?.schemeTypeCode === tpl.schemeTypeCode
                    return (
                      <button
                        key={tpl.schemeTypeCode}
                        type="button"
                        onClick={() =>
                          setSelectedTemplateCode(tpl.schemeTypeCode)
                        }
                        className={`w-full text-left px-gutter-lg py-gutter-sm flex items-center justify-between gap-gutter-sm transition-colors duration-micro ${
                          selected
                            ? 'bg-light-primary-container/60'
                            : 'hover:bg-light-surface-container-low/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              dir="ltr"
                              className="font-mono text-mono-sm text-light-primary font-semibold"
                            >
                              {tpl.schemeTypeCode}
                            </span>
                            {tpl.isProtected && (
                              <span className="px-1.5 py-0.5 rounded-xs bg-light-warning-container text-light-on-warning-container font-mono text-[10px]">
                                PROTECTED
                              </span>
                            )}
                          </div>
                          <p
                            dir={textDir(tpl.schemeTypeName)}
                            className="font-body text-body-sm text-light-on-surface-variant truncate mt-0.5"
                          >
                            {tpl.schemeTypeName || `Rows ${tpl.startRow}–${tpl.endRow}`}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-light-on-surface-variant shrink-0">
                          {tpl.stages.length} stages
                        </span>
                      </button>
                    )
                  })}
                </div>

                <div className="lg:col-span-7 max-h-[460px] overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
                  {activeTemplate ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
                        <div>
                          <span className="font-mono text-mono-md text-light-primary font-semibold">
                            Scheme Type {activeTemplate.schemeTypeCode}
                          </span>
                          <p className="font-mono text-[11px] text-light-on-surface-variant">
                            Rows {activeTemplate.startRow}–
                            {activeTemplate.endRow} · Status:{' '}
                            {activeTemplate.diffStatus} (DB stages:{' '}
                            {activeTemplate.existingStageCount})
                          </p>
                        </div>
                        {activeTemplate.isProtected && (
                          <span className="px-2 py-0.5 rounded-xs bg-light-warning-container text-light-on-warning-container font-mono text-[11px]">
                            Protected — Read-Only Preview
                          </span>
                        )}
                      </div>

                      <table className="w-full text-left border-collapse">
                        <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                          <tr>
                            <th className="px-gutter-md py-1.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                              Seq
                            </th>
                            <th className="px-gutter-md py-1.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                              Code
                            </th>
                            <th className="px-gutter-md py-1.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                              Stage Name
                            </th>
                            <th className="px-gutter-md py-1.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                              Row
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-light-outline-variant/60">
                          {activeTemplate.stages.map((st) => (
                            <tr key={`${st.sequenceOrder}-${st.stageCode}`}>
                              <td
                                dir="ltr"
                                className="px-gutter-md py-1.5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums"
                              >
                                {st.sequenceOrder}
                              </td>
                              <td
                                dir="ltr"
                                className="px-gutter-md py-1.5 font-mono text-mono-sm text-light-primary font-semibold"
                              >
                                {st.stageCode}
                              </td>
                              <td
                                dir={textDir(st.stageName)}
                                className={`px-gutter-md py-1.5 font-body text-body-sm text-light-on-surface ${
                                  textDir(st.stageName) === 'rtl'
                                    ? 'text-right'
                                    : 'text-left'
                                }`}
                              >
                                {st.stageName}
                              </td>
                              <td
                                dir="ltr"
                                className="px-gutter-md py-1.5 font-mono text-[11px] text-light-on-surface-variant tabular-nums"
                              >
                                {st.sourceRow}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  ) : (
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      No workflow templates parsed.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Tab 4: Validation & Cleaning Issues */}
            {activeTab === 'issues' && (
              <div className="flex flex-col">
                <div
                  className="px-gutter-lg py-gutter-sm border-b border-light-outline-variant bg-light-surface-container-low/30 flex flex-wrap items-center justify-between gap-gutter-sm"
                  role="group"
                  aria-label="Filter validation issues"
                >
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        {
                          key: 'all',
                          label: `All (${parsed.issues.length})`,
                        },
                        {
                          key: 'errors',
                          label: `Errors Only (${comparison.counts.errors})`,
                        },
                        {
                          key: 'warnings',
                          label: `Warnings Only (${comparison.counts.warnings})`,
                        },
                      ] as const
                    ).map((pill) => (
                      <button
                        key={pill.key}
                        type="button"
                        onClick={() => setIssueFilter(pill.key)}
                        className={`px-2.5 py-1 rounded-xs border font-body text-label-sm transition-colors duration-micro ${
                          issueFilter === pill.key
                            ? pill.key === 'errors'
                              ? 'border-light-error/50 bg-light-error-container text-light-on-error-container'
                              : 'border-brand-blue/40 bg-light-primary-container/50 text-light-primary'
                            : 'border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:bg-light-surface-container-low'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-[11px] text-light-on-surface-variant">
                    Errors sorted first · {sortedFilteredIssues.length} shown
                  </span>
                </div>

                <div className="max-h-[420px] overflow-y-auto divide-y divide-light-outline-variant/70">
                  {sortedFilteredIssues.length === 0 ? (
                    <div className="p-gutter-xl text-center flex flex-col items-center gap-1">
                      <CheckCircle2 className="w-5 h-5 text-light-tertiary" />
                      <p className="font-body text-body-sm text-light-on-surface">
                        No issues match the selected filter.
                      </p>
                    </div>
                  ) : (
                    sortedFilteredIssues.map((iss) => (
                      <div
                        key={iss.id}
                        className={`px-gutter-lg py-gutter-sm flex items-start gap-gutter-sm ${
                          iss.severity === 'error'
                            ? 'bg-light-error-container/35'
                            : ''
                        }`}
                      >
                        {iss.severity === 'error' ? (
                          <AlertCircle className="w-4 h-4 text-light-error shrink-0 mt-0.5" />
                        ) : (
                          <Info className="w-4 h-4 text-light-warning shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`font-mono text-[11px] px-1.5 py-0.5 rounded-xs border ${
                                iss.severity === 'error'
                                  ? 'bg-light-error-container border-light-error/30 text-light-on-error-container font-semibold'
                                  : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface'
                              }`}
                            >
                              {iss.category}
                            </span>
                            {iss.rowNumber && (
                              <span className="font-mono text-[11px] text-light-on-surface-variant">
                                Row {iss.rowNumber}
                              </span>
                            )}
                            {iss.code && (
                              <span className="font-mono text-[11px] text-light-primary">
                                Code {iss.code}
                              </span>
                            )}
                          </div>
                          <p
                            dir="auto"
                            className="font-body text-body-sm text-light-on-surface mt-1"
                          >
                            {iss.message}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
