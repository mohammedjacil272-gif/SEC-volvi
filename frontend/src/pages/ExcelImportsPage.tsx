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
  CheckCircle2,
  CloudUpload,
  FileSpreadsheet,
  Info,
  Loader2,
  Play,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import { BatchResultsPanel } from '../components/imports/BatchResultsPanel'
import { ImportBatchHistory } from '../components/imports/ImportBatchHistory'
import { ImportLockBanner } from '../components/imports/ImportLockBanner'
import { useAuth } from '../context/AuthContext'
import { importsApi } from '../lib/importsApi'
import type {
  ImportBatchDetailResponse,
  ImportLockResponse,
  ImportMappingProfileResponse,
} from '../types/imports'

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // 10 MiB (matches backend config)
const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/

interface PreviewContext {
  fileSignature: string
  profileId: string
}

function getFileSignature(file: File | null): string | null {
  if (!file) return null
  return `${file.name}:${file.size}:${file.lastModified}`
}

function containsArabic(text: string): boolean {
  return ARABIC_CHAR_RE.test(text)
}

function getProfileHeaderLanguage(
  profile: ImportMappingProfileResponse,
): 'Arabic' | 'English' | 'Mixed' {
  const headers = Object.values(profile.column_map).map((v) => String(v))
  const hasAr = headers.some(containsArabic)
  const hasEn = headers.some((h) => /[A-Za-z]/.test(h))
  if (hasAr && hasEn) return 'Mixed'
  if (hasAr) return 'Arabic'
  return 'English'
}

function getImportableCount(batch: ImportBatchDetailResponse): number {
  return batch.created_count + batch.updated_count + batch.reassigned_count
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
}

function formatAstTime(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

function extractApiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status
    const detail =
      typeof err.response?.data?.detail === 'string'
        ? err.response.data.detail
        : null
    if (status === 409) {
      return detail || 'Import pipeline is currently locked by another operator (HTTP 409).'
    }
    if (status === 403) {
      return detail || 'You do not have permission to perform this import action (HTTP 403).'
    }
    if (status === 422) {
      return detail || 'The workbook or mapping profile failed validation (HTTP 422).'
    }
    if (!err.response) {
      return 'Backend unreachable. Verify the API server is running.'
    }
    return detail || `${fallback} (HTTP ${status}).`
  }
  return fallback
}

export function ExcelImportsPage() {
  const { user } = useAuth()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const canOperateImport =
    user?.role === 'ADMIN' || user?.role === 'IMPORT_OPERATOR'
  const isAdmin = user?.role === 'ADMIN'
  const canReadProfiles =
    user?.role === 'ADMIN' ||
    user?.role === 'IMPORT_OPERATOR' ||
    user?.role === 'CLIENT_SUPERVISOR'

  // Lock state (ADMIN & IMPORT_OPERATOR)
  const [lockState, setLockState] = useState<ImportLockResponse | null>(null)
  const [lockLoading, setLockLoading] = useState(canOperateImport)
  const [lockError, setLockError] = useState<string | null>(null)
  const [lockLastChecked, setLockLastChecked] = useState<string | null>(null)

  // Mapping profiles
  const [profiles, setProfiles] = useState<ImportMappingProfileResponse[]>([])
  const [profilesLoading, setProfilesLoading] = useState(canReadProfiles)
  const [profilesError, setProfilesError] = useState<string | null>(null)
  const [selectedProfileId, setSelectedProfileId] = useState('')

  // File upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  // Preview & Commit state
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewResult, setPreviewResult] =
    useState<ImportBatchDetailResponse | null>(null)
  const [previewContext, setPreviewContext] = useState<PreviewContext | null>(
    null,
  )

  const [showCommitModal, setShowCommitModal] = useState(false)
  const [isCommitting, setIsCommitting] = useState(false)
  const [commitError, setCommitError] = useState<string | null>(null)
  const [commitResult, setCommitResult] =
    useState<ImportBatchDetailResponse | null>(null)

  // History refresh trigger
  const [historyRefreshTick, setHistoryRefreshTick] = useState(0)

  const fetchLock = useCallback(
    async (signal?: AbortSignal) => {
      if (!canOperateImport) return
      setLockLoading(true)
      setLockError(null)
      try {
        const res = await importsApi.getLock(signal)
        setLockState(res)
        setLockLastChecked(formatAstTime(new Date()))
      } catch (err) {
        if (axios.isCancel(err)) return
        setLockError(extractApiError(err, 'Failed to check import lock status'))
      } finally {
        if (!signal?.aborted) setLockLoading(false)
      }
    },
    [canOperateImport],
  )

  const fetchProfiles = useCallback(
    async (signal?: AbortSignal) => {
      if (!canReadProfiles) return
      setProfilesLoading(true)
      setProfilesError(null)
      try {
        const data = await importsApi.listProfiles(signal)
        setProfiles(data)
      } catch (err) {
        if (axios.isCancel(err)) return
        setProfilesError(
          extractApiError(err, 'Failed to load mapping profiles'),
        )
      } finally {
        if (!signal?.aborted) setProfilesLoading(false)
      }
    },
    [canReadProfiles],
  )

  useEffect(() => {
    const controller = new AbortController()
    fetchLock(controller.signal)
    fetchProfiles(controller.signal)
    return () => controller.abort()
  }, [fetchLock, fetchProfiles])

  async function handleUnlock(reason: string) {
    try {
      const updated = await importsApi.unlock({ reason })
      setLockState(updated)
      setLockLastChecked(formatAstTime(new Date()))
    } catch (err) {
      throw new Error(extractApiError(err, 'Failed to unlock import pipeline'))
    }
  }

  function validateAndSetFile(file: File | null) {
    setPreviewError(null)
    setCommitError(null)
    setCommitResult(null)
    setPreviewResult(null)
    setPreviewContext(null)

    if (!file) {
      setSelectedFile(null)
      setFileError(null)
      return
    }

    const lowerName = file.name.toLowerCase()
    if (!lowerName.endsWith('.xlsx')) {
      setSelectedFile(null)
      setFileError(
        `Unsupported file type "${file.name}". Only .xlsx workbooks are accepted.`,
      )
      return
    }

    if (file.size === 0) {
      setSelectedFile(null)
      setFileError('Selected file is empty (0 bytes).')
      return
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setSelectedFile(null)
      setFileError(
        `File exceeds the 10 MiB limit (${formatBytes(file.size)}).`,
      )
      return
    }

    setFileError(null)
    setSelectedFile(file)
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null
    validateAndSetFile(file)
    e.target.value = ''
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0] ?? null
    validateAndSetFile(file)
  }

  const selectedProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) ?? null,
    [profiles, selectedProfileId],
  )

  const profileNamesById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const p of profiles) {
      map[p.id] = `${p.name} (v${p.version})`
    }
    return map
  }, [profiles])

  const activeProfiles = useMemo(
    () => profiles.filter((p) => p.is_active),
    [profiles],
  )

  const onlyPlaceholderProfile =
    activeProfiles.length > 0 &&
    activeProfiles.every((p) => p.name === 'Default UDS Excel Profile')

  const currentFileSignature = getFileSignature(selectedFile)

  const previewMatchesCurrentSelection = Boolean(
    previewResult &&
      previewContext &&
      currentFileSignature &&
      selectedProfile &&
      previewContext.fileSignature === currentFileSignature &&
      previewContext.profileId === selectedProfile.id,
  )

  const importableChangesCount = previewResult
    ? getImportableCount(previewResult)
    : 0

  const canPreview = Boolean(
    canOperateImport &&
      selectedFile &&
      selectedProfile &&
      selectedProfile.is_active &&
      !isPreviewing &&
      !isCommitting,
  )

  const canCommit = Boolean(
    canOperateImport &&
      selectedFile &&
      selectedProfile &&
      selectedProfile.is_active &&
      previewMatchesCurrentSelection &&
      previewResult &&
      importableChangesCount > 0 &&
      !lockState?.locked &&
      !lockLoading &&
      !lockError &&
      !isPreviewing &&
      !isCommitting,
  )

  async function handlePreview() {
    if (!selectedFile || !selectedProfile || isPreviewing || isCommitting) return
    const fileSig = getFileSignature(selectedFile)
    if (!fileSig) return

    setIsPreviewing(true)
    setPreviewError(null)
    setCommitError(null)
    setCommitResult(null)
    setPreviewResult(null)
    setPreviewContext(null)

    try {
      const result = await importsApi.preview(selectedFile, selectedProfile.id)
      setPreviewResult(result)
      setPreviewContext({
        fileSignature: fileSig,
        profileId: selectedProfile.id,
      })
      setHistoryRefreshTick((t) => t + 1)
    } catch (err) {
      setPreviewResult(null)
      setPreviewContext(null)
      setPreviewError(extractApiError(err, 'Preview import failed'))
    } finally {
      setIsPreviewing(false)
    }
  }

  async function handleConfirmCommit() {
    if (!canCommit || !selectedFile || !selectedProfile || !previewResult) {
      return
    }
    setIsCommitting(true)
    setCommitError(null)
    try {
      const result = await importsApi.commit(selectedFile, selectedProfile.id)
      setCommitResult(result)
      setShowCommitModal(false)
      setSelectedFile(null)
      setPreviewResult(null)
      setPreviewContext(null)
      await fetchLock()
      setHistoryRefreshTick((t) => t + 1)
    } catch (err) {
      setCommitError(extractApiError(err, 'Commit import failed'))
      setShowCommitModal(false)
      await fetchLock()
    } finally {
      setIsCommitting(false)
    }
  }

  if (!user) return null

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      {/* Page Header */}
      <header className="flex flex-wrap items-baseline justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            Excel Imports
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Import and validate UDS scheme data before committing it to the
            system.
          </p>
        </div>
      </header>

      {/* Section A: Import Status Header */}
      {canOperateImport ? (
        <ImportLockBanner
          lockState={lockState}
          isLoading={lockLoading}
          error={lockError}
          lastRefreshedAst={lockLastChecked}
          userFullName={user.full_name}
          userRole={user.role}
          canUnlock={isAdmin}
          onRefresh={() => fetchLock()}
          onUnlock={handleUnlock}
        />
      ) : (
        <div
          role="status"
          className="p-gutter-lg rounded-sm bg-light-primary-container/50 border border-brand-blue/20 flex items-start gap-gutter-md"
        >
          <Info
            className="w-5 h-5 text-light-primary shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <h3 className="font-headline text-headline-sm text-light-on-surface">
              Read-Only Batch History Access
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Workbook preview and commit operations require{' '}
              <span className="font-mono">ADMIN</span> or{' '}
              <span className="font-mono">IMPORT_OPERATOR</span> permissions. You
              can inspect recorded import batches and download .xlsx reports
              below.
            </p>
          </div>
        </div>
      )}

      {/* Commit Success Banner */}
      {commitResult && (
        <section
          role="status"
          className="animate-alert-enter p-gutter-lg rounded-sm bg-light-tertiary-container border border-brand-green/40 flex flex-col gap-gutter-sm"
        >
          <div className="flex items-center gap-gutter-sm text-light-on-tertiary-container">
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h3 className="font-headline text-headline-sm">
              Import Committed Successfully
            </h3>
          </div>
          <p className="font-body text-body-sm text-light-on-tertiary-container">
            Batch{' '}
            <span className="font-mono font-semibold">{commitResult.id}</span>{' '}
            ({commitResult.file_name}) finished with status{' '}
            <span className="font-mono font-semibold">
              {commitResult.status}
            </span>
            : {commitResult.total_rows} total rows ·{' '}
            {commitResult.created_count} created · {commitResult.updated_count}{' '}
            updated · {commitResult.reassigned_count} reassigned ·{' '}
            {commitResult.rejected_count} rejected.
          </p>
        </section>
      )}

      {/* Unified 12-Col Enterprise Operations Workspace (ADMIN & IMPORT_OPERATOR) */}
      {canOperateImport && (
        <section className="border border-light-outline-variant rounded-xs bg-light-surface grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-light-outline-variant">
          {/* Left 5 cols: Workbook Selection + Mapping Configuration + Actions */}
          <div className="lg:col-span-5 p-gutter-lg flex flex-col gap-gutter-lg">
            {/* Workbook Selection */}
            <div className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  1. Workbook Selection
                </h3>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  .xlsx · max 10 MiB
                </span>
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
                    ? 'border-brand-blue bg-light-primary-container/50 scale-[1.005]'
                    : 'border-light-outline-variant bg-light-surface-container-low/40 hover:border-brand-blue/50'
                }`}
              >
                <CloudUpload
                  className={`w-6 h-6 transition-colors duration-micro ${
                    isDragging ? 'text-brand-cobalt' : 'text-brand-blue'
                  }`}
                  aria-hidden="true"
                />
                <p className="font-body text-label-md text-light-on-surface">
                  Drop Saudi Energy .xlsx workbook here
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Dry-run validation runs before any database write
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleFileChange}
                  className="sr-only"
                  aria-label="Browse .xlsx workbook"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-1 px-3 py-1 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-label-sm hover:bg-light-surface-container-low transition-colors duration-micro"
                >
                  Browse File
                </button>
              </div>

              {fileError && (
                <div
                  role="alert"
                  className="animate-alert-enter p-gutter-sm rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-start gap-gutter-sm"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{fileError}</span>
                </div>
              )}

              {selectedFile && (
                <div className="animate-alert-enter px-gutter-md py-gutter-sm rounded-xs border border-light-outline-variant bg-light-surface-container-low/40 flex items-center justify-between gap-gutter-md">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <FileSpreadsheet
                      className="w-4 h-4 text-light-tertiary shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="font-mono text-mono-sm text-light-on-surface truncate">
                        {selectedFile.name}
                      </p>
                      <p className="font-mono text-[11px] text-light-on-surface-variant">
                        {formatBytes(selectedFile.size)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2 py-1 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm transition-colors duration-micro"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => validateAndSetFile(null)}
                      aria-label="Remove selected file"
                      className="p-1 rounded-xs border border-light-outline-variant bg-light-surface text-light-error hover:bg-light-error-container/50 transition-colors duration-micro"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-light-outline-variant" />

            {/* Compact Mapping Configuration Panel */}
            <div className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  2. Mapping Configuration
                </h3>
                {selectedProfile && (
                  <span className="font-mono text-[11px] text-light-primary">
                    v{selectedProfile.version} · Row{' '}
                    {selectedProfile.header_row_index}
                  </span>
                )}
              </div>

              {profilesLoading ? (
                <div className="h-9 rounded-xs skeleton-shimmer" />
              ) : profilesError ? (
                <div
                  role="alert"
                  className="p-gutter-sm rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-center justify-between gap-gutter-sm"
                >
                  <span>{profilesError}</span>
                  <button
                    type="button"
                    onClick={() => fetchProfiles()}
                    className="px-2 py-0.5 rounded-xs bg-light-surface border border-light-error/30 font-body text-label-sm"
                  >
                    Retry
                  </button>
                </div>
              ) : profiles.length === 0 ? (
                <div
                  role="status"
                  className="p-gutter-sm rounded-xs bg-light-warning-container/60 border border-light-warning/30 text-body-sm text-light-on-warning-container"
                >
                  No mapping profiles configured in{' '}
                  <span className="font-mono">/admin/import-profiles</span>.
                </div>
              ) : (
                <>
                  <select
                    value={selectedProfileId}
                    onChange={(e) => {
                      setSelectedProfileId(e.target.value)
                      setPreviewResult(null)
                      setPreviewContext(null)
                      setPreviewError(null)
                      setCommitError(null)
                    }}
                    aria-label="Mapping Profile"
                    className="w-full h-9 rounded-xs border border-light-outline-variant bg-light-surface px-gutter-md font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary transition-colors duration-micro"
                  >
                    <option value="">Select a mapping profile…</option>
                    {profiles.map((p) => (
                      <option
                        key={p.id}
                        value={p.id}
                        disabled={!p.is_active}
                      >
                        {p.name} (v{p.version}) ·{' '}
                        {getProfileHeaderLanguage(p)} Headers
                        {p.is_default ? ' · Default' : ''}
                        {!p.is_active ? ' · Inactive' : ''}
                      </option>
                    ))}
                  </select>

                  {onlyPlaceholderProfile && (
                    <div
                      role="status"
                      className="px-gutter-sm py-gutter-xs rounded-xs bg-light-warning-container/50 border border-light-warning/30 flex items-start gap-gutter-xs text-[12px] leading-snug text-light-on-warning-container"
                    >
                      <AlertTriangle
                        className="w-3.5 h-3.5 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>
                        Placeholder{' '}
                        <span className="font-mono font-semibold">
                          Default UDS Excel Profile
                        </span>{' '}
                        only — configure real UDS headers before production
                        imports.
                      </span>
                    </div>
                  )}

                  {selectedProfile && (
                    <div className="px-gutter-md py-gutter-sm rounded-xs border border-light-outline-variant bg-light-surface-container-low/40 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-body text-label-sm text-light-on-surface">
                          {selectedProfile.name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container font-mono text-[10px]">
                          {getProfileHeaderLanguage(selectedProfile)} Headers
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-0.5 border-t border-light-outline-variant/60 pt-1.5">
                        {Object.entries(selectedProfile.column_map).map(
                          ([backendField, excelHeader]) => {
                            const headerStr = String(excelHeader)
                            const isAr = containsArabic(headerStr)
                            return (
                              <div
                                key={backendField}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span
                                  dir="ltr"
                                  className="font-mono text-light-on-surface-variant"
                                >
                                  {backendField}
                                </span>
                                <span
                                  dir={isAr ? 'rtl' : 'ltr'}
                                  className={`font-body text-light-on-surface truncate ${
                                    isAr ? 'text-right' : 'text-left'
                                  }`}
                                >
                                  {headerStr}
                                </span>
                              </div>
                            )
                          },
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Primary Actions */}
            <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center gap-gutter-sm mt-auto">
              <button
                type="button"
                disabled={!canPreview}
                onClick={handlePreview}
                className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-gutter-md rounded-xs bg-brand-blue text-light-on-primary hover:bg-brand-cobalt font-body text-label-md transition-colors duration-micro disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isPreviewing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Validating…</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" aria-hidden="true" />
                    <span>Preview Import</span>
                  </>
                )}
              </button>

              {previewResult && (
                <button
                  type="button"
                  disabled={!canCommit}
                  title={
                    importableChangesCount === 0
                      ? 'Commit disabled: preview contains 0 importable changes.'
                      : lockState?.locked
                        ? 'Commit disabled: IMP-09 import lock is active.'
                        : undefined
                  }
                  onClick={() => {
                    if (!canCommit) return
                    setCommitError(null)
                    setShowCommitModal(true)
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-gutter-md rounded-xs bg-light-tertiary text-light-on-tertiary hover:opacity-90 font-body text-label-md transition-opacity duration-micro disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isCommitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Committing…</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Commit Import</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {previewResult && importableChangesCount === 0 && (
              <div
                role="status"
                className="animate-alert-enter px-gutter-sm py-gutter-xs rounded-xs bg-light-error-container/70 border border-light-error/30 text-[12px] text-light-on-error-container"
              >
                Commit blocked: preview contains{' '}
                <span className="font-mono font-semibold">0</span> importable
                changes ({previewResult.rejected_count} rejected,{' '}
                {previewResult.unchanged_count} unchanged).
              </div>
            )}
          </div>

          {/* Right 7 cols: Validation & Dry-Run Preview Workspace */}
          <div className="lg:col-span-7 p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
              <div>
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  3. Dry-Run Preview &amp; Validation
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {previewResult
                    ? `${previewResult.file_name} · ${previewResult.total_rows} rows parsed`
                    : 'Select a workbook and mapping profile, then run Preview Import.'}
                </p>
              </div>
            </header>

            {(previewError || commitError) && (
              <div
                role="alert"
                className="animate-alert-enter p-gutter-md rounded-xs bg-light-error-container border border-light-error/30 flex items-start gap-gutter-sm text-body-sm text-light-on-error-container"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold">
                    {commitError ? 'Commit Failed' : 'Preview Failed'}
                  </p>
                  <p>{commitError || previewError}</p>
                </div>
              </div>
            )}

            {isPreviewing ? (
              <div className="flex flex-col gap-gutter-md py-gutter-sm">
                <div className="h-14 rounded-xs skeleton-shimmer" />
                <div className="h-48 rounded-xs skeleton-shimmer" />
              </div>
            ) : previewResult ? (
              <BatchResultsPanel batch={previewResult} />
            ) : (
              <div className="flex-1 min-h-[240px] border border-dashed border-light-outline-variant rounded-xs bg-light-surface-container-low/25 p-gutter-xl flex flex-col items-center justify-center text-center gap-gutter-xs">
                <FileSpreadsheet
                  className="w-7 h-7 text-muted-slate"
                  aria-hidden="true"
                />
                <p className="font-body text-label-md text-light-on-surface">
                  No preview results yet
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
                  Dry-run validation inspects every row for schema errors,
                  warnings, and CON-11 reassignments without modifying live
                  schemes.
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Section G: Import Batch History */}
      <ImportBatchHistory
        refreshTrigger={historyRefreshTick}
        profileNamesById={profileNamesById}
      />

      {/* Explicit Commit Confirmation Modal */}
      {showCommitModal && previewResult && selectedFile && selectedProfile && (
        <div
          className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-gutter-lg bg-deep-slate/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="commit-confirm-title"
        >
          <div className="animate-modal-enter w-full max-w-lg border border-light-outline-variant rounded-sm bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg">
            <div className="flex items-start gap-gutter-md">
              <ShieldAlert
                className="w-6 h-6 text-light-warning shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <h3
                  id="commit-confirm-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  Confirm Import Commit
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  This operation will write scheme and assignment records to the
                  database under the IMP-09 commit lock and record an audit
                  entry.
                </p>
              </div>
            </div>

            <dl className="p-gutter-md rounded-xs border border-light-outline-variant bg-light-surface-container-low/40 grid grid-cols-2 gap-gutter-sm text-body-sm">
              <div>
                <dt className="text-label-sm text-light-on-surface-variant">
                  Workbook
                </dt>
                <dd className="font-mono text-mono-sm text-light-on-surface truncate">
                  {selectedFile.name}
                </dd>
              </div>
              <div>
                <dt className="text-label-sm text-light-on-surface-variant">
                  Mapping Profile
                </dt>
                <dd className="font-mono text-mono-sm text-light-on-surface truncate">
                  {selectedProfile.name} (v{selectedProfile.version})
                </dd>
              </div>
              <div>
                <dt className="text-label-sm text-light-on-surface-variant">
                  Preview Summary
                </dt>
                <dd className="font-mono text-mono-sm text-light-on-surface">
                  {previewResult.total_rows} rows ({previewResult.created_count}{' '}
                  create · {previewResult.updated_count} update ·{' '}
                  {previewResult.reassigned_count} reassign)
                </dd>
              </div>
              <div>
                <dt className="text-label-sm text-light-on-surface-variant">
                  Rejected Rows
                </dt>
                <dd
                  className={`font-mono text-mono-sm ${
                    previewResult.rejected_count > 0
                      ? 'text-light-error font-semibold'
                      : 'text-light-tertiary'
                  }`}
                >
                  {previewResult.rejected_count}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                disabled={isCommitting}
                onClick={() => setShowCommitModal(false)}
                className="h-9 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isCommitting}
                onClick={handleConfirmCommit}
                className="inline-flex items-center gap-1.5 h-9 px-gutter-lg rounded-xs bg-light-primary text-light-on-primary hover:bg-brand-blue font-body text-label-sm disabled:opacity-60"
              >
                {isCommitting && (
                  <Loader2 className="w-4 h-4 animate-spin" />
                )}
                <span>Confirm &amp; Commit Import</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
