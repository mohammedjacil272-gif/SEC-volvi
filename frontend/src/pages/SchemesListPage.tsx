import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { flexRender, type SortingState } from '@tanstack/react-table'
import {
  getCoreRowModel,
  getSortedRowModel,
  legacyCreateColumnHelper,
  useLegacyTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy'
import {
  AlertCircle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  FilterX,
  GitBranch,
  RefreshCw,
  Search,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { schemesApi } from '../lib/schemesApi'
import { isContractorRole } from '../types/auth'
import type { SchemeListItemResponse } from '../types/schemes'

const columnHelper = legacyCreateColumnHelper<SchemeListItemResponse>()

const LIFECYCLE_FILTERS = [
  { value: '', label: 'All', dotClass: '' },
  { value: 'OPEN', label: 'OPEN', dotClass: 'bg-brand-green' },
  { value: 'CLOSED', label: 'CLOSED', dotClass: 'bg-muted-slate' },
  { value: 'CANCELLED', label: 'CANCELLED', dotClass: 'bg-light-error' },
] as const

function LifecycleStatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase()
  if (normalized === 'OPEN') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-xs bg-light-tertiary-container text-light-on-tertiary-container font-mono text-label-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-brand-green" />
        OPEN
      </span>
    )
  }
  if (normalized === 'CANCELLED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-xs bg-light-error-container text-light-on-error-container font-mono text-label-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-light-error" />
        CANCELLED
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-xs bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant font-mono text-label-sm">
      <span className="w-1.5 h-1.5 rounded-full bg-muted-slate" />
      {normalized}
    </span>
  )
}

export function SchemesListPage() {
  const { user } = useAuth()
  const contractorUser = isContractorRole(user?.role)

  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [lifecycleStatus, setLifecycleStatus] = useState('')
  const [contractorCode, setContractorCode] = useState('')
  const [schemeType, setSchemeType] = useState('')
  const [currentStageCode, setCurrentStageCode] = useState('')
  const [reassignedOnly, setReassignedOnly] = useState(false)

  const [limit, setLimit] = useState(50)
  const [offset, setOffset] = useState(0)
  const [sorting, setSorting] = useState<SortingState>([])

  const [items, setItems] = useState<SchemeListItemResponse[]>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const requestSeqRef = useRef(0)

  // Debounce search input to avoid firing a request on every keystroke
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput)
      setOffset(0)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const fetchSchemes = useCallback(
    async (signal?: AbortSignal) => {
      const reqId = ++requestSeqRef.current
      setIsLoading(true)
      setError(null)
      try {
        const normalizedStatus =
          lifecycleStatus && lifecycleStatus !== 'ALL'
            ? lifecycleStatus
            : undefined

        const res = await schemesApi.list(
          {
            search: debouncedSearch || undefined,
            lifecycle_status: normalizedStatus,
            contractor_code: contractorUser
              ? undefined
              : contractorCode || undefined,
            scheme_type: schemeType || undefined,
            current_stage_code: currentStageCode || undefined,
            reassigned_only: reassignedOnly ? true : undefined,
            limit,
            offset,
          },
          signal,
        )
        if (reqId !== requestSeqRef.current || signal?.aborted) return
        setItems(res.items)
        setTotal(res.total)
      } catch (err) {
        if (
          axios.isCancel(err) ||
          reqId !== requestSeqRef.current ||
          signal?.aborted
        ) {
          return
        }
        if (axios.isAxiosError(err)) {
          const status = err.response?.status
          const detail =
            typeof err.response?.data?.detail === 'string'
              ? err.response.data.detail
              : null
          if (status === 403) {
            setError(detail || 'You do not have permission to view these schemes.')
          } else if (!err.response) {
            setError('Backend unreachable. Verify the API server is running.')
          } else {
            setError(detail || `Failed to load schemes (HTTP ${status}).`)
          }
        } else {
          setError('Unexpected error loading schemes.')
        }
      } finally {
        if (reqId === requestSeqRef.current && !signal?.aborted) {
          setIsLoading(false)
        }
      }
    },
    [
      debouncedSearch,
      lifecycleStatus,
      contractorUser,
      contractorCode,
      schemeType,
      currentStageCode,
      reassignedOnly,
      limit,
      offset,
    ],
  )

  useEffect(() => {
    const controller = new AbortController()
    fetchSchemes(controller.signal)
    return () => controller.abort()
  }, [fetchSchemes, reloadTick])

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      lifecycleStatus ||
      (!contractorUser && contractorCode.trim()) ||
      schemeType.trim() ||
      currentStageCode.trim() ||
      reassignedOnly,
  )

  function handleResetFilters() {
    setSearchInput('')
    setDebouncedSearch('')
    setLifecycleStatus('')
    setContractorCode('')
    setSchemeType('')
    setCurrentStageCode('')
    setReassignedOnly(false)
    setOffset(0)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const columns = useMemo<LegacyColumnDef<SchemeListItemResponse, any>[]>(
    () => [
      columnHelper.accessor('scheme_no', {
        header: 'Scheme Number',
        cell: (info) => {
          const row = info.row.original
          return (
            <div className="flex flex-col min-w-0">
              <Link
                to={`/schemes/${row.id}`}
                className="font-mono text-mono-md text-light-primary font-semibold hover:underline"
              >
                {row.scheme_no}
              </Link>
              {(row.title || row.location) && (
                <span className="font-body text-body-sm text-light-on-surface-variant truncate max-w-[260px]">
                  {row.title || row.location}
                </span>
              )}
            </div>
          )
        },
      }),
      columnHelper.accessor('scheme_type', {
        header: 'Scheme Type',
        cell: (info) => {
          const row = info.row.original
          return (
            <div className="flex flex-col gap-0.5">
              <span className="inline-flex self-start px-2 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container font-mono text-label-sm">
                {row.scheme_type}
              </span>
              {row.uds_status && (
                <span className="font-body text-label-sm text-light-on-surface-variant truncate max-w-[140px]">
                  {row.uds_status}
                </span>
              )}
            </div>
          )
        },
      }),
      columnHelper.accessor('current_contractor_name', {
        header: 'Contractor',
        cell: (info) => {
          const row = info.row.original
          if (!row.current_contractor_name && !row.current_contractor_code) {
            return (
              <span className="font-mono text-mono-sm text-muted-slate">—</span>
            )
          }
          return (
            <div className="flex flex-col min-w-0">
              <span className="font-body text-body-sm text-light-on-surface truncate max-w-[200px]">
                {row.current_contractor_name || row.current_contractor_code}
              </span>
              {row.current_contractor_code && (
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  {row.current_contractor_code}
                </span>
              )}
            </div>
          )
        },
      }),
      columnHelper.accessor('current_stages', {
        header: 'Current Stage',
        enableSorting: false,
        cell: (info) => {
          const stages = info.getValue() as string[]
          if (!stages || stages.length === 0) {
            return (
              <span className="font-mono text-mono-sm text-muted-slate">—</span>
            )
          }
          return (
            <div className="flex flex-wrap gap-1">
              {stages.map((code: string) => (
                <span
                  key={code}
                  className="px-2 py-0.5 rounded-xs bg-light-secondary-container text-light-on-secondary-container font-mono text-label-sm"
                >
                  {code}
                </span>
              ))}
            </div>
          )
        },
      }),
      columnHelper.accessor('lifecycle_status', {
        header: 'Status',
        cell: (info) => <LifecycleStatusBadge status={info.getValue()} />,
      }),
      columnHelper.accessor((row) => row.metrics?.lifecycle_hours ?? -1, {
        id: 'duration',
        header: 'Duration',
        cell: (info) => {
          const metrics = info.row.original.metrics
          if (!metrics) {
            return (
              <span className="font-mono text-mono-sm text-muted-slate">—</span>
            )
          }
          return (
            <div className="flex flex-col">
              <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                {metrics.lifecycle_formatted}
              </span>
              <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                A: {metrics.active_formatted} · I: {metrics.idle_formatted}
              </span>
            </div>
          )
        },
      }),
      columnHelper.accessor('reassignment_count', {
        header: 'Reassignment',
        cell: (info) => {
          const row = info.row.original
          if (!row.is_reassigned) {
            return (
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {row.assignment_count > 0
                  ? `${row.assignment_count} asgn`
                  : 'Initial'}
              </span>
            )
          }
          return (
            <span
              title={
                row.reassignment_marker ||
                `Reassigned ${row.reassignment_count} time(s)`
              }
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-light-warning-container text-light-on-warning-container border border-light-warning/30 font-mono text-label-sm tabular-nums"
            >
              <GitBranch className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>
                {row.reassignment_marker ||
                  `Reassigned (${row.reassignment_count}× · ${row.assignment_count} asgn)`}
              </span>
            </span>
          )
        },
      }),
      columnHelper.accessor('updated_at_riyadh', {
        header: 'Updated (AST)',
        cell: (info) => (
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
            {info.getValue() || info.row.original.updated_at}
          </span>
        ),
      }),
    ],
    [],
  )

  const table = useLegacyTable({
    data: items,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + items.length, total)
  const canPrev = offset > 0
  const canNext = offset + limit < total

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            {contractorUser ? 'My Schemes' : 'Schemes Registry'}
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            {contractorUser
              ? `Authorized schemes assigned to ${user?.contractor_code || 'your contractor scope'}.`
              : 'All tracked schemes across contractors with CON-11 reassignment markers.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReloadTick((t) => t + 1)}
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

      {/* Filter Card */}
      <section
        aria-label="Scheme Portfolio Filter Strip"
        className="border border-light-outline-variant rounded-sm bg-light-surface px-gutter-lg py-gutter-md flex flex-col gap-gutter-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div
            className="flex flex-wrap items-center gap-1"
            role="group"
            aria-label="Lifecycle status filters"
          >
            {LIFECYCLE_FILTERS.map((f) => {
              const active = lifecycleStatus === f.value
              return (
                <button
                  key={f.label}
                  type="button"
                  onClick={() => {
                    if (f.value === '') {
                      handleResetFilters()
                    } else {
                      setLifecycleStatus(f.value)
                      setReassignedOnly(false)
                      setOffset(0)
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs border font-body text-label-sm transition-colors duration-micro ${
                    active
                      ? 'border-brand-blue/40 bg-light-primary-container/50 text-light-primary'
                      : 'border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  {f.dotClass && (
                    <span className={`w-1.5 h-1.5 rounded-full ${f.dotClass}`} />
                  )}
                  <span>{f.label}</span>
                </button>
              )
            })}

            <button
              type="button"
              onClick={() => {
                setReassignedOnly((prev) => !prev)
                setOffset(0)
              }}
              aria-pressed={reassignedOnly}
              className={`ml-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs border font-body text-label-sm transition-colors duration-micro ${
                reassignedOnly
                  ? 'border-light-warning/50 bg-light-warning-container text-light-on-warning-container'
                  : 'border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:bg-light-surface-container-low'
              }`}
            >
              <GitBranch className="w-3 h-3" aria-hidden="true" />
              <span>Reassigned Only</span>
            </button>
          </div>

          <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
            Showing {rangeStart}–{rangeEnd} of {total} schemes
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search schemes"
              placeholder="Search scheme no, title, location…"
              className="w-full h-8 rounded-xs border border-light-outline-variant bg-light-surface pl-8 pr-3 font-body text-body-sm text-light-on-surface placeholder:text-muted-slate focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary/20"
            />
          </div>

          {!contractorUser && (
            <input
              type="text"
              value={contractorCode}
              onChange={(e) => {
                setContractorCode(e.target.value)
                setOffset(0)
              }}
              aria-label="Filter by contractor code"
              placeholder="Contractor code (e.g. C-ALPHA)"
              className="h-8 w-44 rounded-xs border border-light-outline-variant bg-light-surface px-2.5 font-mono text-mono-sm text-light-on-surface placeholder:text-muted-slate focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary/20"
            />
          )}

          <input
            type="text"
            value={schemeType}
            onChange={(e) => {
              setSchemeType(e.target.value)
              setOffset(0)
            }}
            aria-label="Filter by scheme type"
            placeholder="Scheme type (e.g. 801)"
            className="h-8 w-40 rounded-xs border border-light-outline-variant bg-light-surface px-2.5 font-mono text-mono-sm text-light-on-surface placeholder:text-muted-slate focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary/20"
          />

          <input
            type="text"
            value={currentStageCode}
            onChange={(e) => {
              setCurrentStageCode(e.target.value)
              setOffset(0)
            }}
            aria-label="Filter by current stage code"
            placeholder="Stage code (e.g. S01)"
            className="h-8 w-40 rounded-xs border border-light-outline-variant bg-light-surface px-2.5 font-mono text-mono-sm text-light-on-surface placeholder:text-muted-slate focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary/20"
          />

          <select
            value={lifecycleStatus}
            onChange={(e) => {
              setLifecycleStatus(e.target.value)
              setOffset(0)
            }}
            aria-label="Filter by lifecycle status"
            className="h-8 rounded-xs border border-light-outline-variant bg-light-surface px-2.5 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary/20"
          >
            <option value="">All Statuses</option>
            <option value="OPEN">OPEN</option>
            <option value="CLOSED">CLOSED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="ml-auto inline-flex items-center gap-1 h-8 px-2.5 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface font-body text-label-sm transition-colors duration-micro"
            >
              <FilterX className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="animate-alert-enter p-gutter-md rounded-sm bg-light-error-container border border-light-error/30 flex items-center justify-between gap-gutter-md"
        >
          <div className="flex items-center gap-gutter-sm text-body-sm text-light-on-error-container">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="px-2.5 py-1 rounded-xs bg-light-surface border border-light-error/30 text-light-on-error-container font-body text-label-sm hover:bg-light-error-container/50"
          >
            Retry
          </button>
        </div>
      )}

      {/* Data Table */}
      <section className="border border-light-outline-variant rounded-sm bg-light-surface overflow-hidden flex flex-col">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low/60 border-b border-light-outline-variant">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const canSort = header.column.getCanSort()
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap"
                      >
                        {header.isPlaceholder ? null : canSort ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className="inline-flex items-center gap-1 hover:text-light-on-surface transition-colors duration-micro"
                          >
                            <span>
                              {flexRender(
                                header.column.columnDef.header,
                                header.getContext(),
                              )}
                            </span>
                            <ArrowUpDown
                              className="w-3 h-3 opacity-60"
                              aria-hidden="true"
                            />
                          </button>
                        ) : (
                          flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )
                        )}
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>

            <tbody className="divide-y divide-light-outline-variant/70">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    {columns.map((__, cIdx) => (
                      <td key={cIdx} className="px-gutter-lg py-3">
                        <div className="h-4 w-24 rounded-xs skeleton-shimmer" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-gutter-xl py-12 text-center"
                  >
                    <p className="font-headline text-headline-sm text-light-on-surface">
                      No schemes found
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                      {hasActiveFilters
                        ? 'Try adjusting or resetting your active filters.'
                        : 'No schemes are currently available in your scope.'}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="mt-gutter-md inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm"
                      >
                        <FilterX className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reset Filters</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-light-surface-container-low/50 transition-colors duration-micro"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td
                        key={cell.id}
                        className="px-gutter-lg py-2.5 align-middle"
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-gutter-lg py-2.5 border-t border-light-outline-variant bg-light-surface-container-low/40 flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <label className="font-body text-body-sm text-light-on-surface-variant flex items-center gap-1.5">
              <span>Rows per page:</span>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value))
                  setOffset(0)
                }}
                className="h-7 rounded-xs border border-light-outline-variant bg-light-surface px-2 font-mono text-mono-sm text-light-on-surface"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-gutter-sm">
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {rangeStart}–{rangeEnd} of {total}
            </span>
            <button
              type="button"
              disabled={!canPrev || isLoading}
              onClick={() => setOffset((o) => Math.max(0, o - limit))}
              aria-label="Previous page"
              className="inline-flex items-center gap-1 h-7 px-2 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={!canNext || isLoading}
              onClick={() => setOffset((o) => o + limit)}
              aria-label="Next page"
              className="inline-flex items-center gap-1 h-7 px-2 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
