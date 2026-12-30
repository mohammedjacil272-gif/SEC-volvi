import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { AlertCircle, Eye, EyeOff, Loader2, LogIn } from 'lucide-react'
import saudiEnergyLogo from '../assets/saudi-energy-logo.jpg'
import { useAuth } from '../context/AuthContext'
import { healthApi } from '../lib/api'

type PortalHint = 'internal' | 'contractor'

interface AuthErrorState {
  title: string
  detail: string
}

export function LoginPage() {
  const navigate = useNavigate()
  const { login } = useAuth()

  const [portalHint, setPortalHint] = useState<PortalHint>('internal')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<AuthErrorState | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedUser = username.trim()
    if (!trimmedUser || !password) {
      setError({
        title: 'Credentials required',
        detail: 'Enter both your username and password to continue.',
      })
      return
    }

    setError(null)
    setIsSubmitting(true)

    try {
      await login(trimmedUser, password)
      navigate('/', { replace: true })
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const status = err.response?.status
        const serverDetail =
          typeof err.response?.data?.detail === 'string'
            ? err.response.data.detail
            : null

        if (status === 401) {
          setError({
            title: 'Invalid credentials (HTTP 401)',
            detail:
              serverDetail ||
              'Verify your username and password. Repeated failures may trigger a rate-limit cooldown.',
          })
        } else if (status === 429) {
          setError({
            title: 'Too many attempts (HTTP 429)',
            detail:
              serverDetail ||
              'Please wait before attempting another sign-in.',
          })
        } else if (status === 422) {
          setError({
            title: 'Validation error (HTTP 422)',
            detail:
              serverDetail ||
              'Check that your username and password meet the required format.',
          })
        } else if (!err.response) {
          let serverAlive = false
          try {
            await healthApi.check()
            serverAlive = true
          } catch {
            serverAlive = false
          }

          if (serverAlive) {
            setError({
              title: 'Sign-in blocked or server error',
              detail:
                'The API server is reachable (/health OK), but the login response could not be read (often an unhandled HTTP 500 or missing CORS header on error). Check backend logs.',
            })
          } else {
            setError({
              title: 'Backend unreachable',
              detail:
                'Could not connect to the Saudi Energy API server. Verify the backend is running.',
            })
          }
        } else {
          setError({
            title: `Sign-in failed (HTTP ${status})`,
            detail: serverDetail || 'An unexpected error occurred.',
          })
        }
      } else {
        setError({
          title: 'Sign-in failed',
          detail: 'An unexpected error occurred while signing in.',
        })
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-light-surface text-light-on-background">
      {/* Left Brand Stage (7 cols) */}
      <section className="hidden lg:flex lg:col-span-7 bg-light-background border-r border-light-outline-variant p-section flex-col justify-between">
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-lg">
          <span className="font-mono text-mono-sm text-light-on-surface uppercase tracking-wider font-semibold">
            Saudi Energy
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            Asia/Riyadh · AST
          </span>
        </div>

        <div className="max-w-xl flex flex-col gap-gutter-xl my-auto py-gutter-xl">
          <div className="animate-logo-reveal w-full max-w-[340px] aspect-[16/9] bg-light-surface border border-light-outline-variant rounded-sm flex items-center justify-center p-gutter-xl">
            <img
              src={saudiEnergyLogo}
              alt="Saudi Energy"
              className="max-h-24 w-auto object-contain"
            />
          </div>

          <div className="animate-reveal-1 flex flex-col gap-gutter-md">
            <span className="font-mono text-[11px] text-light-primary uppercase tracking-wider font-semibold">
              Enterprise Operations Control
            </span>
            <h1 className="font-headline text-headline-xl text-light-on-surface">
              Saudi Energy – Scheme Management
            </h1>
            <p className="font-body text-body-lg text-light-on-surface-variant">
              Operational control platform for internal engineering teams and
              authorized contractors—tracking scheme lifecycles, stage
              execution, and compliance.
            </p>
          </div>

          <div className="animate-reveal-2 grid grid-cols-3 border-t border-light-outline-variant pt-gutter-lg gap-gutter-md">
            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-[11px] text-light-primary uppercase tracking-wider font-semibold">
                01
              </span>
              <span className="font-body text-label-md text-light-on-surface">
                Internal Operations
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-[11px] text-light-primary uppercase tracking-wider font-semibold">
                02
              </span>
              <span className="font-body text-label-md text-light-on-surface">
                Contractor Portal
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-[11px] text-light-primary uppercase tracking-wider font-semibold">
                03
              </span>
              <span className="font-body text-label-md text-light-on-surface">
                Audit-Ready Ledger
              </span>
            </div>
          </div>
        </div>

        <footer className="border-t border-light-outline-variant pt-gutter-lg flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant">
          <span>Saudi Energy · Enterprise Operations Governance</span>
          <span>Phase 1</span>
        </footer>
      </section>

      {/* Right Sign-In Column (5 cols) */}
      <main className="lg:col-span-5 flex items-center justify-center p-gutter-xl bg-light-surface">
        <div className="animate-reveal w-full max-w-md border border-light-outline-variant rounded-sm bg-light-surface overflow-hidden">
          <div
            className="h-1 w-full bg-gradient-to-r from-brand-cobalt via-brand-blue via-brand-cyan to-brand-green"
            aria-hidden="true"
          />

          <div className="p-gutter-xl flex flex-col gap-gutter-xl">
            <header className="flex flex-col gap-gutter-sm">
              <img
                src={saudiEnergyLogo}
                alt="Saudi Energy"
                className="lg:hidden h-10 w-auto object-contain self-start mb-2"
              />
              <h2 className="font-headline text-headline-lg text-light-on-surface">
                Sign in to Saudi Energy
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Enter your assigned operational credentials to access your role
                workspace.
              </p>
            </header>

            {/* Portal context hint switcher (actual role is enforced by backend JWT) */}
            <div
              className="grid grid-cols-2 border border-light-outline-variant rounded-sm bg-light-background p-0.5"
              role="group"
              aria-label="Workspace portal hint"
            >
              <button
                type="button"
                onClick={() => setPortalHint('internal')}
                className={`px-3 py-1.5 rounded-xs font-body text-label-sm transition-colors duration-micro ${
                  portalHint === 'internal'
                    ? 'bg-light-surface border border-light-outline-variant text-light-primary'
                    : 'border border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Internal Operations
              </button>
              <button
                type="button"
                onClick={() => setPortalHint('contractor')}
                className={`px-3 py-1.5 rounded-xs font-body text-label-sm transition-colors duration-micro ${
                  portalHint === 'contractor'
                    ? 'bg-light-surface border border-light-outline-variant text-light-primary'
                    : 'border border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Contractor Portal
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="animate-alert-enter p-gutter-md rounded-sm bg-light-error-container border border-light-error/30 flex items-start gap-gutter-sm"
              >
                <AlertCircle
                  className="w-4 h-4 text-light-on-error-container shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="text-body-sm text-light-on-error-container">
                  <p className="font-semibold">{error.title}</p>
                  <p>{error.detail}</p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg">
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">
                  Username
                </span>
                <input
                  type="text"
                  required
                  maxLength={64}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={
                    portalHint === 'contractor'
                      ? 'e.g. contractor_a_user'
                      : 'e.g. admin'
                  }
                  disabled={isSubmitting}
                  className="w-full rounded-sm border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-muted-slate focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary disabled:opacity-60"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">
                  Password
                </span>
                <div className="relative flex items-center">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    disabled={isSubmitting}
                    className="w-full rounded-sm border border-light-outline-variant bg-light-surface pl-gutter-md pr-10 py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-muted-slate focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary disabled:opacity-60"
                  />
                  <button
                    type="button"
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-micro"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-sm bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-brand-blue transition-colors duration-micro disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <Loader2
                      className="w-4 h-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Signing in…</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    <span>Sign In</span>
                  </>
                )}
              </button>
            </form>

            <footer className="pt-gutter-md border-t border-light-outline-variant flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant">
              <span>Role-based JWT session</span>
              <span>Saudi Energy</span>
            </footer>
          </div>
        </div>
      </main>
    </div>
  )
}
