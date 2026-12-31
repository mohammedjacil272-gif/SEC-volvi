import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { LogOut, Menu, ShieldCheck, X } from 'lucide-react'
import saudiEnergyLogo from '../assets/saudi-energy-logo.jpg'
import {
  getNavItemsForRole,
  getNavLabel,
  NAV_ITEMS,
} from '../config/navigation'
import { useAuth } from '../context/AuthContext'
import { healthApi } from '../lib/api'
import { formatRoleLabel, isContractorRole } from '../types/auth'

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'SE'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function formatRiyadhClock(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

export function AppShell() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [riyadhTime, setRiyadhTime] = useState(() =>
    formatRiyadhClock(new Date()),
  )
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRiyadhTime(formatRiyadhClock(new Date()))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let cancelled = false
    healthApi
      .check()
      .then((res) => {
        if (!cancelled) {
          setBackendHealthy(res.status === 'ok')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBackendHealthy(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!user) return null

  const contractor = isContractorRole(user.role)
  const navItems = getNavItemsForRole(user.role)
  const primaryItems = navItems.filter((item) => item.section === 'primary')
  const secondaryItems = navItems.filter((item) => item.section === 'secondary')

  const activeNav = NAV_ITEMS.find((item) => item.path === location.pathname)
  const pageTitle = activeNav ? getNavLabel(activeNav, user.role) : 'Overview'

  const portalTitle = contractor ? 'Contractor Portal' : 'Scheme Management'
  const portalContextLabel = contractor
    ? user.contractor_code || 'Contractor'
    : 'Internal Ops'
  const accentBg = contractor ? 'bg-brand-green' : 'bg-brand-blue'

  const sidebarContent = (onNavigate?: () => void) => (
    <>
      <div className="h-16 px-gutter-lg flex items-center gap-gutter-md border-b border-light-outline-variant">
        <img
          src={saudiEnergyLogo}
          alt="Saudi Energy"
          className="h-8 w-auto object-contain"
        />
        <div className="flex flex-col min-w-0">
          <span className="font-headline text-headline-sm text-light-on-surface leading-tight truncate">
            Saudi Energy
          </span>
          <span className="font-mono text-label-sm text-light-on-surface-variant tracking-tight truncate">
            {portalTitle}
          </span>
        </div>
      </div>

      {/* Role Context Strip */}
      <div
        className={`mx-gutter-md mt-gutter-md px-gutter-md py-2 rounded border flex items-center justify-between gap-2 ${
          contractor
            ? 'bg-light-tertiary-container/60 border-brand-green/30'
            : 'bg-light-primary-container/60 border-brand-blue/20'
        }`}
      >
        <span
          className={`font-body text-label-sm uppercase tracking-wider truncate ${
            contractor
              ? 'text-light-on-tertiary-container'
              : 'text-light-on-primary-container'
          }`}
        >
          {portalContextLabel}
        </span>
        <span
          className={`inline-flex items-center gap-1 font-mono text-mono-sm shrink-0 ${
            contractor ? 'text-light-tertiary' : 'text-light-primary'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${accentBg}`} />
          {formatRoleLabel(user.role)}
        </span>
      </div>

      <nav
        aria-label="Primary Navigation"
        className="flex-1 p-gutter-md flex flex-col gap-1 overflow-y-auto"
      >
        <span className="px-gutter-md py-gutter-xs font-body text-label-sm text-light-on-surface-variant uppercase tracking-wider">
          {contractor ? 'Company Workspace' : 'Operations'}
        </span>
        {primaryItems.map((item) => {
          const Icon = item.icon
          const label = getNavLabel(item, user.role)
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              onClick={onNavigate}
              className={({ isActive }) =>
                isActive
                  ? 'relative flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded bg-light-primary-container text-light-on-primary-container font-body text-label-lg transition-all duration-micro'
                  : 'flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface hover:translate-x-0.5 font-body text-body-md transition-all duration-micro'
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      className={`animate-active-bar absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r ${accentBg}`}
                    />
                  )}
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </>
              )}
            </NavLink>
          )
        })}

        {secondaryItems.length > 0 && (
          <>
            <div className="my-gutter-sm border-t border-light-outline-variant/70" />
            <span className="px-gutter-md py-gutter-xs font-body text-label-sm text-light-on-surface-variant uppercase tracking-wider">
              {contractor ? 'Governance' : 'Administration'}
            </span>
            {secondaryItems.map((item) => {
              const Icon = item.icon
              const label = getNavLabel(item, user.role)
              return (
                <NavLink
                  key={item.id}
                  to={item.path}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    isActive
                      ? 'relative flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded bg-light-primary-container text-light-on-primary-container font-body text-label-lg transition-all duration-micro'
                      : 'flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface hover:translate-x-0.5 font-body text-body-md transition-all duration-micro'
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span
                          className={`absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r ${accentBg}`}
                        />
                      )}
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{label}</span>
                    </>
                  )}
                </NavLink>
              )
            })}
          </>
        )}
      </nav>

      {/* User Footer */}
      <div className="p-gutter-md border-t border-light-outline-variant bg-light-surface-container-low/40">
        <div className="flex items-center gap-gutter-md">
          <div className="w-9 h-9 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-body text-label-md shrink-0">
            {getInitials(user.full_name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-body text-label-md text-light-on-surface truncate">
              {user.full_name}
            </p>
            <p className="font-body text-label-sm text-light-on-surface-variant truncate">
              {formatRoleLabel(user.role)}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            title="Sign out"
            className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface transition-colors duration-micro"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  )

  return (
    <div className="min-h-screen flex bg-light-background text-light-on-background">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-[260px] shrink-0 min-h-screen bg-light-surface border-r border-light-outline-variant">
        {sidebarContent()}
      </aside>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden flex"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-deep-slate/40"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-72 max-w-[85vw] bg-light-surface h-full border-r border-light-outline-variant flex flex-col z-10"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="absolute top-4 right-3 p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
              {sidebarContent(() => setMobileOpen(false))}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-light-surface border-b border-light-outline-variant px-gutter-xl flex items-center justify-between gap-gutter-lg">
          <div className="flex items-center gap-gutter-md min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Toggle navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-gutter-sm min-w-0">
              <span className="hidden sm:inline font-body text-label-md text-light-on-surface-variant">
                {contractor ? 'Contractor Portal' : 'Internal Operations'}
              </span>
              <span className="hidden sm:inline text-light-outline-variant">
                /
              </span>
              <h1 className="font-headline text-headline-md text-light-on-surface truncate">
                {pageTitle}
              </h1>
            </div>
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-light-primary-container border border-brand-blue/30 text-light-on-primary-container font-body text-label-sm">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {contractor
                ? `Scope: ${user.contractor_code || 'Assigned'}`
                : 'Global Scope'}
            </span>
          </div>

          <div className="flex items-center gap-gutter-md">
            <div className="hidden md:flex items-center gap-gutter-sm px-gutter-md py-1 rounded bg-light-surface-container-low border border-light-outline-variant text-light-on-surface">
              <span
                className={`w-2 h-2 rounded-full ${
                  backendHealthy === true
                    ? 'bg-brand-green'
                    : backendHealthy === false
                      ? 'bg-light-error'
                      : 'bg-muted-slate'
                }`}
                aria-hidden="true"
              />
              <span className="font-mono text-[11px] uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {backendHealthy === true
                  ? 'API Connected'
                  : backendHealthy === false
                    ? 'API Offline'
                    : 'Checking'}
              </span>
              <span className="text-light-outline-variant" aria-hidden="true">
                |
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {riyadhTime} AST
              </span>
            </div>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-gutter-md h-9 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm transition-colors duration-micro"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-page-margin">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}
