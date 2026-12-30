import { useAuth } from '../context/AuthContext'
import { formatRoleLabel, isContractorRole } from '../types/auth'

interface WorkspacePlaceholderPageProps {
  title: string
  phase: string
  description: string
}

export function WorkspacePlaceholderPage({
  title,
  phase,
  description,
}: WorkspacePlaceholderPageProps) {
  const { user, expiresAtRiyadh } = useAuth()

  if (!user) return null

  return (
    <div className="animate-reveal max-w-4xl flex flex-col gap-gutter-xl">
      <section className="border border-light-outline-variant rounded-sm bg-light-surface p-gutter-xl flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-md border-b border-light-outline-variant pb-gutter-md">
          <div>
            <span className="font-mono text-label-sm text-light-primary uppercase tracking-wider">
              {phase} · Scaffold Ready
            </span>
            <h2 className="font-headline text-headline-lg text-light-on-surface mt-1">
              {title}
            </h2>
          </div>
          <span className="px-2.5 py-1 rounded-sm bg-light-primary-container border border-brand-blue/20 font-mono text-mono-sm text-light-on-primary-container">
            {isContractorRole(user.role)
              ? 'Contractor Workspace'
              : 'Internal Workspace'}
          </span>
        </div>

        <p className="font-body text-body-md text-light-on-surface-variant">
          {description}
        </p>
      </section>

      <section className="animate-reveal-1 border border-light-outline-variant rounded-sm bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg">
        <h3 className="font-headline text-headline-sm text-light-on-surface border-b border-light-outline-variant pb-gutter-sm">
          Verified Session (GET /auth/me)
        </h3>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-lg">
          <div>
            <dt className="font-body text-label-sm text-light-on-surface-variant uppercase tracking-wider">
              Full Name
            </dt>
            <dd className="font-body text-body-lg text-light-on-surface mt-1">
              {user.full_name}
            </dd>
          </div>

          <div>
            <dt className="font-body text-label-sm text-light-on-surface-variant uppercase tracking-wider">
              Username
            </dt>
            <dd className="font-mono text-mono-md text-light-on-surface mt-1">
              {user.username}
            </dd>
          </div>

          <div>
            <dt className="font-body text-label-sm text-light-on-surface-variant uppercase tracking-wider">
              Role
            </dt>
            <dd className="font-mono text-mono-md text-light-primary mt-1">
              {formatRoleLabel(user.role)} ({user.role})
            </dd>
          </div>

          <div>
            <dt className="font-body text-label-sm text-light-on-surface-variant uppercase tracking-wider">
              Contractor Scope
            </dt>
            <dd className="font-mono text-mono-md text-light-on-surface mt-1">
              {user.contractor_code || 'Global (All Contractors)'}
            </dd>
          </div>

          <div>
            <dt className="font-body text-label-sm text-light-on-surface-variant uppercase tracking-wider">
              Account Status
            </dt>
            <dd className="font-mono text-mono-md text-light-tertiary mt-1">
              {user.is_active ? 'Active' : 'Inactive'}
            </dd>
          </div>

          <div>
            <dt className="font-body text-label-sm text-light-on-surface-variant uppercase tracking-wider">
              Session Expires (AST)
            </dt>
            <dd className="font-mono text-mono-sm text-light-on-surface-variant mt-1">
              {expiresAtRiyadh || 'Active JWT'}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
