import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Download,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AnimatedNumber } from '../components/motion/AnimatedNumber'
import { useAuth } from '../context/AuthContext'
import { dashboardApi } from '../lib/dashboardApi'
import { isContractorRole } from '../types/auth'
import type { DashboardFilters, DashboardSnapshot } from '../types/dashboard'

const AUTO_REFRESH_MS = 60_000

const BRAND = {
  blue: '#0076FF',
  cobalt: '#0044CC',
  cyan: '#32C2FF',
  green: '#00D68F',
  amber: '#B45309',
  red: '#BA1A1A',
  slate: '#64748B',
  grid: '#E2E8F0',
}

export default function OverviewPage() {
  const { user } = useAuth()
  const contractor = isContractorRole(user?.role)

  const [thresholdHours, setThresholdHours] = useState(48)
  const [filters, setFilters] = useState<DashboardFilters>({})
  const [data, setData] = useState<DashboardSnapshot | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)

  const loadSnapshot = useCallback(
    async (opts?: { background?: boolean; signal?: AbortSignal }) => {
      if (opts?.background) {
        setIsRefreshing(true)
      } else {
        setIsLoading(true)
      }
      setError(null)
      try {
        const snapshot = await dashboardApi.fetchAll(
          thresholdHours,
          opts?.signal,
          filters,
        )
        setData(snapshot)
      } catch (err) {
        if (axios.isCancel(err)) return
        if (axios.isAxiosError(err)) {
          const detail =
            typeof err.response?.data?.detail === 'string'
              ? err.response.data.detail
              : null
          setError(
            detail ||
              (err.response
                ? `Failed to load dashboard metrics (HTTP ${err.response.status}).`
                : 'Backend unreachable while loading dashboard metrics.'),
          )
        } else {
          setError('Unexpected error loading dashboard metrics.')
        }
      } finally {
        if (!opts?.signal?.aborted) {
          setIsLoading(false)
          setIsRefreshing(false)
        }
      }
    },
    [thresholdHours, filters],
  )

  useEffect(() => {
    const controller = new AbortController()
    void loadSnapshot({ signal: controller.signal })
    return () => controller.abort()
  }, [loadSnapshot])

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadSnapshot({ background: true })
    }, AUTO_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [loadSnapshot])

  async function handleExport() {
    setExportError(null)
    setIsExporting(true)
    try {
      await dashboardApi.exportXlsx(thresholdHours, filters)
    } catch {
      setExportError('Failed to export dashboard metrics (.xlsx).')
    } finally {
      setIsExporting(false)
    }
  }

  const maxContractorTotal = Math.max(
    1,
    ...(data?.contractorComparison.map((c) => c.total_schemes) ?? [1]),
  )

  const avgSumHours = data
    ? data.kpis.avg_active_hours + data.kpis.avg_idle_hours
    : 0
  const activePct =
    avgSumHours > 0 && data
      ? Math.round((data.kpis.avg_active_hours / avgSumHours) * 100)
      : 0
  const idlePct = avgSumHours > 0 ? 100 - activePct : 0

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      {/* Global Filter Bar (applies to every dashboard widget) */}
      <section className="border border-light-outline-variant rounded-xs bg-light-surface p-gutter-md flex flex-wrap items-center gap-gutter-sm">
        <input
          type="text"
          value={filters.scheme_type ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, scheme_type: e.target.value }))}
          placeholder="Scheme type"
          className="h-8 w-32 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm"
        />
        {!contractor && (
          <input
            type="text"
            value={filters.contractor_code ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, contractor_code: e.target.value }))}
            placeholder="Contractor code"
            className="h-8 w-36 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm"
          />
        )}
        <input
          type="text"
          value={filters.district ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, district: e.target.value }))}
          placeholder="District / area"
          className="h-8 w-36 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm"
        />
        <input
          type="text"
          value={filters.current_stage ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, current_stage: e.target.value }))}
          placeholder="Stage code"
          className="h-8 w-28 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm"
        />
        <select
          value={filters.scheme_status ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, scheme_status: e.target.value }))}
          className="h-8 rounded-xs border border-light-outline-variant bg-light-surface px-2 font-mono text-mono-sm"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="CLOSED">CLOSED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
        <label className="inline-flex items-center gap-1 font-mono text-[10px] text-light-on-surface-variant">
          Created
          <input
            type="date"
            value={filters.created_from ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, created_from: e.target.value }))}
            className="h-8 rounded-xs border border-light-outline-variant px-1.5 font-mono text-mono-sm text-light-on-surface"
          />
          <span>–</span>
          <input
            type="date"
            value={filters.created_to ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, created_to: e.target.value }))}
            className="h-8 rounded-xs border border-light-outline-variant px-1.5 font-mono text-mono-sm text-light-on-surface"
          />
        </label>
        <label className="inline-flex items-center gap-1 font-mono text-[10px] text-light-on-surface-variant">
          Stage start
          <input
            type="date"
            value={filters.stage_start_from ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, stage_start_from: e.target.value }))}
            className="h-8 rounded-xs border border-light-outline-variant px-1.5 font-mono text-mono-sm text-light-on-surface"
          />
          <span>–</span>
          <input
            type="date"
            value={filters.stage_start_to ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, stage_start_to: e.target.value }))}
            className="h-8 rounded-xs border border-light-outline-variant px-1.5 font-mono text-mono-sm text-light-on-surface"
          />
        </label>
        {Object.values(filters).some(Boolean) && (
          <button
            type="button"
            onClick={() => setFilters({})}
            className="h-8 px-2.5 rounded-xs border border-light-outline-variant font-mono text-[11px] text-light-on-surface hover:bg-light-surface-container-low"
          >
            Clear
          </button>
        )}
      </section>

      {/* Page Title, Context & Actions */}
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            {contractor ? 'Company Overview' : 'Operations Overview'}
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            {contractor
              ? `Live FR-4/FR-5 metrics scoped to ${user?.contractor_code || 'your contractor'}.`
              : 'Enterprise scheme lifecycle monitoring across all contractors (Asia/Riyadh).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xs border border-light-outline-variant bg-light-surface text-[12px] text-light-on-surface-variant">
            <span>Idle threshold:</span>
            <select
              value={thresholdHours}
              onChange={(e) => setThresholdHours(Number(e.target.value))}
              aria-label="Idle exception threshold hours"
              className="bg-transparent font-mono text-mono-sm text-light-on-surface focus:outline-none"
            >
              <option value={24}>24h</option>
              <option value={48}>48h</option>
              <option value={72}>72h</option>
              <option value={120}>120h</option>
            </select>
          </label>

          {data?.kpis.as_of_riyadh && (
            <span
              dir="ltr"
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xs border border-light-outline-variant bg-light-surface-container-low/50 font-mono text-[11px] text-light-on-surface-variant tabular-nums"
            >
              <Clock className="w-3 h-3" aria-hidden="true" />
              Last updated: {data.kpis.as_of_riyadh}
            </span>
          )}

          <button
            type="button"
            onClick={() => void loadSnapshot({ background: true })}
            disabled={isLoading || isRefreshing}
            className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm transition-colors duration-micro disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={isExporting || isLoading}
            className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs bg-brand-blue text-light-on-primary hover:bg-brand-cobalt font-body text-label-sm transition-colors duration-micro disabled:opacity-60"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Export .xlsx</span>
          </button>
        </div>
      </header>

      {(error || exportError) && (
        <div
          role="alert"
          className="animate-alert-enter p-gutter-md rounded-xs bg-light-error-container border border-light-error/30 flex items-center justify-between gap-gutter-md text-body-sm text-light-on-error-container"
        >
          <span className="inline-flex items-center gap-gutter-sm">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error || exportError}</span>
          </span>
          {error && (
            <button
              type="button"
              onClick={() => void loadSnapshot()}
              className="px-2.5 py-1 rounded-xs bg-light-surface border border-light-error/30 font-body text-label-sm"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {isLoading && !data ? (
        <div className="flex flex-col gap-gutter-lg">
          <div className="h-24 rounded-xs skeleton-shimmer" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
            <div className="lg:col-span-7 h-72 rounded-xs skeleton-shimmer" />
            <div className="lg:col-span-5 h-72 rounded-xs skeleton-shimmer" />
          </div>
        </div>
      ) : data ? (
        <>
          {/* Band 1: 5-Metric Enterprise KPI Ledger */}
          <section
            aria-label="Key performance indicators"
            className="border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant">
              <Link
                to="/schemes"
                className="group p-gutter-lg hover:bg-light-surface-container-low/50 transition-colors duration-hover flex flex-col gap-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                    Total Schemes
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-muted-slate group-hover:text-brand-blue transition-colors" />
                </div>
                <div className="font-mono text-[28px] leading-tight font-semibold text-light-on-surface tabular-nums">
                  <AnimatedNumber value={data.kpis.total_schemes} />
                </div>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  Avg lifecycle: {data.kpis.avg_lifecycle_days}d
                </span>
              </Link>

              <Link
                to="/schemes"
                className="group p-gutter-lg hover:bg-light-surface-container-low/50 transition-colors duration-hover flex flex-col gap-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                    Open Schemes
                  </span>
                  <span className="w-2 h-2 rounded-full bg-brand-blue" />
                </div>
                <div className="font-mono text-[28px] leading-tight font-semibold text-light-primary tabular-nums">
                  <AnimatedNumber value={data.kpis.open_schemes} />
                </div>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  {data.kpis.in_progress_stages} stage(s) active
                </span>
              </Link>

              <Link
                to="/schemes"
                className="group p-gutter-lg hover:bg-light-surface-container-low/50 transition-colors duration-hover flex flex-col gap-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                    Closed Schemes
                  </span>
                  <span className="w-2 h-2 rounded-full bg-brand-green" />
                </div>
                <div className="font-mono text-[28px] leading-tight font-semibold text-light-tertiary tabular-nums">
                  <AnimatedNumber value={data.kpis.closed_schemes} />
                </div>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  Completed lifecycle
                </span>
              </Link>

              <Link
                to="/schemes"
                className="group p-gutter-lg hover:bg-light-surface-container-low/50 transition-colors duration-hover flex flex-col gap-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                    Cancelled Schemes
                  </span>
                  <span className="w-2 h-2 rounded-full bg-light-error" />
                </div>
                <div className="font-mono text-[28px] leading-tight font-semibold text-light-error tabular-nums">
                  <AnimatedNumber value={data.kpis.cancelled_schemes} />
                </div>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  Read-only closed
                </span>
              </Link>

              {!contractor ? (
                <Link
                  to="/schemes"
                  className="group p-gutter-lg hover:bg-light-surface-container-low/50 transition-colors duration-hover flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                      Reassigned Schemes
                    </span>
                    <span className="w-2 h-2 rounded-full bg-brand-cyan" />
                  </div>
                  <div className="font-mono text-[28px] leading-tight font-semibold text-light-on-surface tabular-nums">
                    <AnimatedNumber value={data.kpis.reassigned_schemes} />
                  </div>
                  <span className="font-mono text-[11px] text-light-on-surface-variant">
                    CON-11 · {data.contractorComparison.length} active contractor(s)
                  </span>
                </Link>
              ) : (
                <Link
                  to="/schemes"
                  className="group p-gutter-lg hover:bg-light-surface-container-low/50 transition-colors duration-hover flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                      Idle Exceptions
                    </span>
                    <span className="w-2 h-2 rounded-full bg-light-warning" />
                  </div>
                  <div className="font-mono text-[28px] leading-tight font-semibold text-light-warning tabular-nums">
                    <AnimatedNumber
                      value={data.kpis.idle_exception_scheme_count}
                    />
                  </div>
                  <span className="font-mono text-[11px] text-light-on-surface-variant">
                    ≥ {data.kpis.idle_exception_threshold_hours}h gap
                  </span>
                </Link>
              )}
            </div>
          </section>

          {/* Band 1.5: Minimalist Scheme Lifecycle Pipeline */}
          <section className="border border-light-outline-variant rounded-xs bg-light-surface px-gutter-lg py-gutter-md flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Scheme Lifecycle
              </h3>
              <span className="font-mono text-[11px] text-light-on-surface-variant">
                FR-4 interval-union pipeline (live counts)
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm items-center">
              <div className="flex items-center gap-2 border border-light-outline-variant rounded-xs px-gutter-md py-gutter-sm bg-light-surface-container-low/40">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-light-on-surface-variant">
                    01 · Intake
                  </div>
                  <div className="font-mono text-mono-lg font-semibold text-light-on-surface tabular-nums">
                    {data.kpis.total_schemes}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-muted-slate shrink-0" />
              </div>

              <div className="flex items-center gap-2 border border-brand-blue/30 rounded-xs px-gutter-md py-gutter-sm bg-light-primary-container/40">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-light-primary">
                    02 · Open / Active
                  </div>
                  <div className="font-mono text-mono-lg font-semibold text-light-primary tabular-nums">
                    {data.kpis.open_schemes}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-brand-blue shrink-0" />
              </div>

              <div className="flex items-center gap-2 border border-light-warning/30 rounded-xs px-gutter-md py-gutter-sm bg-light-warning-container/40">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-light-on-warning-container">
                    03 · Idle Exceptions
                  </div>
                  <div className="font-mono text-mono-lg font-semibold text-light-warning tabular-nums">
                    {data.kpis.idle_exception_scheme_count}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-light-warning shrink-0" />
              </div>

              <div className="flex items-center gap-2 border border-brand-green/40 rounded-xs px-gutter-md py-gutter-sm bg-light-tertiary-container/50">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-light-on-tertiary-container">
                    04 · Closed / Cancelled
                  </div>
                  <div className="font-mono text-mono-lg font-semibold text-light-tertiary tabular-nums">
                    {data.kpis.closed_schemes + data.kpis.cancelled_schemes}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Band 2: Operational Lifecycle Spectrum (7 cols) + Live Activity / Status Summary (5 cols) */}
          <section className="border border-light-outline-variant rounded-xs bg-light-surface grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-light-outline-variant overflow-hidden">
            <article className="lg:col-span-7 p-gutter-lg flex flex-col gap-gutter-md">
              <header className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-xs">
                <div>
                  <h3 className="font-headline text-headline-sm text-light-on-surface">
                    Operational Lifecycle Spectrum
                  </h3>
                  <p className="font-body text-[12px] text-light-on-surface-variant">
                    Avg Active vs. Idle split &amp; daily scheme intake (Asia/Riyadh)
                  </p>
                </div>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-xs bg-light-primary-container text-light-on-primary-container">
                  {data.dailyIntake.length} intake day(s)
                </span>
              </header>

              {/* Segmented Lifecycle Anatomy Bar */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-light-primary">
                    Active: {data.kpis.avg_active_hours}h ({activePct}%)
                  </span>
                  <span className="text-light-warning">
                    Idle: {data.kpis.avg_idle_hours}h ({idlePct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-xs bg-light-surface-container overflow-hidden flex">
                  <div
                    className="h-full bg-brand-blue transition-all duration-300"
                    style={{ width: `${activePct}%` }}
                  />
                  <div
                    className="h-full idle-hatch transition-all duration-300"
                    style={{ width: `${idlePct}%` }}
                  />
                </div>
              </div>

              {data.dailyIntake.length === 0 ? (
                <p className="py-12 text-center font-body text-body-sm text-light-on-surface-variant">
                  No scheme intake recorded yet.
                </p>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={data.dailyIntake}
                      margin={{ top: 10, right: 16, left: -16, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="intakeGradient"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor={BRAND.blue}
                            stopOpacity={0.25}
                          />
                          <stop
                            offset="95%"
                            stopColor={BRAND.blue}
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={BRAND.grid}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date_riyadh"
                        tick={{ fontSize: 11, fill: BRAND.slate }}
                        axisLine={{ stroke: BRAND.grid }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: BRAND.slate }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '4px',
                          border: `1px solid ${BRAND.grid}`,
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="count"
                        name="Schemes Created"
                        stroke={BRAND.blue}
                        strokeWidth={2}
                        fill="url(#intakeGradient)"
                        dot={{ r: 4, fill: BRAND.cobalt, strokeWidth: 0 }}
                        activeDot={{ r: 6, fill: BRAND.blue }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </article>

            <article className="lg:col-span-5 p-gutter-lg flex flex-col gap-gutter-md">
              <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-xs">
                <h3 className="font-headline text-headline-sm text-light-on-surface inline-flex items-center gap-1.5">
                  <Activity
                    className="w-4 h-4 text-brand-blue"
                    aria-hidden="true"
                  />
                  Live Activity Stream
                </h3>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-light-tertiary">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-green" />
                  Live
                </span>
              </header>

              <div className="flex flex-col divide-y divide-light-outline-variant/60 text-body-sm">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-light-on-surface">
                    <span className="w-2 h-2 rounded-full bg-brand-blue" />
                    Open Schemes
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {data.kpis.open_schemes}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-light-on-surface">
                    <span className="w-2 h-2 rounded-full bg-brand-green" />
                    Closed Schemes
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {data.kpis.closed_schemes}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-light-on-surface">
                    <span className="w-2 h-2 rounded-full bg-light-error" />
                    Cancelled Schemes
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {data.kpis.cancelled_schemes}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-light-on-surface">
                    <span className="w-2 h-2 rounded-full bg-brand-cyan" />
                    In-Progress Stages
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {data.kpis.in_progress_stages}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-light-on-surface">
                    <span className="w-2 h-2 rounded-full bg-light-warning" />
                    Pending Corrections
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {data.kpis.pending_correction_requests}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-light-on-surface">
                    <span className="w-2 h-2 rounded-full bg-muted-slate" />
                    Reassigned Schemes (CON-11)
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {data.kpis.reassigned_schemes}
                  </span>
                </div>
              </div>
            </article>
          </section>

          {/* SEC-06: Three-Column Analytical Matrix (Hairline-Divided) */}
          <section className="border border-light-outline-variant rounded-xs bg-light-surface grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-light-outline-variant overflow-hidden">
            {/* Status Summary: Engineering Proportion Bar + Tabular Readout */}
            <article className="p-gutter-lg flex flex-col gap-gutter-md">
              <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-xs">
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Status Summary
                </h3>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  {data.kpis.total_schemes} total
                </span>
              </header>

              {(() => {
                const statusRows = [
                  { name: 'Open', value: data.kpis.open_schemes, color: BRAND.blue },
                  { name: 'Closed', value: data.kpis.closed_schemes, color: BRAND.green },
                  { name: 'Cancelled', value: data.kpis.cancelled_schemes, color: BRAND.red },
                ]
                const denom = Math.max(1, data.kpis.total_schemes)
                return (
                  <div className="flex flex-col gap-gutter-md">
                    <div className="h-3 w-full rounded-xs bg-light-surface-container overflow-hidden flex">
                      {statusRows.map((s) => (
                        <div
                          key={s.name}
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${(s.value / denom) * 100}%`,
                            backgroundColor: s.color,
                          }}
                          title={`${s.name}: ${s.value}`}
                        />
                      ))}
                    </div>
                    <div className="w-full divide-y divide-light-outline-variant/60 text-[12px]">
                      {statusRows.map((s) => (
                        <div key={s.name} className="py-2 flex items-center justify-between">
                          <span className="inline-flex items-center gap-2 text-light-on-surface">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: s.color }}
                            />
                            {s.name}
                          </span>
                          <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                            <strong className="text-light-on-surface">{s.value}</strong> ({((s.value / denom) * 100).toFixed(1)}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}
            </article>

            {/* Stage Distribution */}
            <article className="p-gutter-lg flex flex-col gap-gutter-md">
              <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-xs">
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Stage Distribution
                </h3>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  Active stages
                </span>
              </header>

              {data.schemesByStage.length === 0 ? (
                <p className="py-16 text-center font-body text-body-sm text-light-on-surface-variant">
                  No open schemes in active stages.
                </p>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.schemesByStage}
                      margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={BRAND.grid}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="stage_code"
                        tick={{ fontSize: 11, fill: BRAND.slate }}
                        axisLine={{ stroke: BRAND.grid }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: BRAND.slate }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '4px',
                          border: `1px solid ${BRAND.grid}`,
                          fontSize: '12px',
                        }}
                      />
                      <Bar
                        dataKey="scheme_count"
                        name="Schemes"
                        fill={BRAND.blue}
                        radius={[2, 2, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </article>

            {/* Contractor Ledger (Internal Roles) or Idle Transitions (Contractors) */}
            {!contractor ? (
              <article className="p-gutter-lg flex flex-col gap-gutter-md">
                <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-xs">
                  <h3 className="font-headline text-headline-sm text-light-on-surface">
                    Contractor Ledger
                  </h3>
                  <span className="font-mono text-[11px] text-light-on-surface-variant">
                    {data.contractorComparison.length} active
                  </span>
                </header>

                {data.contractorComparison.length === 0 ? (
                  <p className="py-12 text-center font-body text-body-sm text-light-on-surface-variant">
                    No contractor metrics available yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3 max-h-56 overflow-y-auto pr-1">
                    {data.contractorComparison.map((c) => (
                      <div
                        key={c.contractor_code}
                        className="flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-medium text-light-on-surface truncate">
                            {c.contractor_name}
                            <span className="font-mono text-[10px] text-light-on-surface-variant ml-1">
                              {c.contractor_code}
                            </span>
                          </span>
                          <span className="font-mono text-mono-sm font-semibold tabular-nums shrink-0 ml-2">
                            {c.total_schemes}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-xs bg-light-surface-container overflow-hidden">
                          <div
                            className="animate-bar h-full bg-brand-cobalt"
                            style={{
                              width: `${(c.total_schemes / maxContractorTotal) * 100}%`,
                            }}
                          />
                        </div>
                        <div className="flex items-center justify-between font-mono text-[10px] text-light-on-surface-variant">
                          <span>
                            Open: {c.open_schemes} · Closed: {c.closed_schemes}
                          </span>
                          <span>
                            Act: {c.avg_active_hours}h · Idle: {c.avg_idle_hours}h
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ) : (
              <article className="p-gutter-lg flex flex-col gap-gutter-md">
                <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-xs">
                  <h3 className="font-headline text-headline-sm text-light-on-surface">
                    Idle Gaps by Transition
                  </h3>
                  <span className="font-mono text-[11px] text-light-on-surface-variant">
                    Avg hours
                  </span>
                </header>
                {data.idleGaps.length === 0 ? (
                  <p className="py-12 text-center font-body text-body-sm text-light-on-surface-variant">
                    No inter-stage idle gaps recorded yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2.5 max-h-56 overflow-y-auto">
                    {data.idleGaps.map((g) => (
                      <div
                        key={g.transition}
                        className="flex items-center justify-between text-[12px] border-b border-light-outline-variant/50 pb-1.5"
                      >
                        <span className="font-mono text-light-on-surface">
                          {g.transition}
                        </span>
                        <span className="font-mono text-light-warning font-semibold tabular-nums">
                          {g.avg_hours}h ({g.count}×)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            )}
          </section>

          {/* Band 4: Idle Exceptions Requiring Attention */}
          <section className="border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden">
            <header className="px-gutter-lg py-gutter-sm border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <h3 className="font-headline text-headline-sm text-light-on-surface inline-flex items-center gap-1.5">
                <AlertTriangle
                  className="w-4 h-4 text-light-warning"
                  aria-hidden="true"
                />
                Idle Exceptions Requiring Attention ({data.idleExceptions.length})
              </h3>
              <span className="font-mono text-[11px] text-light-on-surface-variant">
                Sorted by excess time (≥ {thresholdHours}h)
              </span>
            </header>

            {data.idleExceptions.length === 0 ? (
              <p className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
                No idle exceptions exceeding {thresholdHours}h.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-[340px]">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Scheme
                      </th>
                      <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Type
                      </th>
                      <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Contractor
                      </th>
                      <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Transition
                      </th>
                      <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                        Gap Window (AST)
                      </th>
                      <th className="px-gutter-lg py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant text-right">
                        Idle Gap
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant/70">
                    {data.idleExceptions.map((ex, idx) => (
                      <tr
                        key={`${ex.scheme_id}-${ex.transition}-${idx}`}
                        className="hover:bg-light-surface-container-low/40 transition-colors duration-micro"
                      >
                        <td className="px-gutter-lg py-2">
                          <Link
                            to={`/schemes/${ex.scheme_id}`}
                            className="font-mono text-mono-sm text-light-primary font-semibold hover:underline"
                          >
                            {ex.scheme_no}
                          </Link>
                        </td>
                        <td className="px-gutter-md py-2 font-mono text-[11px] text-light-on-surface-variant">
                          {ex.scheme_type}
                        </td>
                        <td className="px-gutter-md py-2 font-mono text-mono-sm text-light-on-surface-variant">
                          {ex.contractor_code}
                        </td>
                        <td className="px-gutter-md py-2 font-mono text-mono-sm text-light-on-surface">
                          {ex.transition}
                        </td>
                        <td
                          dir="ltr"
                          className="px-gutter-md py-2 font-mono text-[11px] text-light-on-surface-variant whitespace-nowrap"
                        >
                          {ex.gap_start_riyadh} → {ex.gap_end_riyadh}
                        </td>
                        <td className="px-gutter-lg py-2 text-right font-mono text-mono-sm text-light-warning font-semibold tabular-nums">
                          {ex.gap_days}d ({ex.gap_hours}h)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
