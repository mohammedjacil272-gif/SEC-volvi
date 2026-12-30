import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import type { UserRole } from '../types/auth'

function SessionLoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-light-background text-light-on-background">
      <div className="flex flex-col items-center gap-gutter-md p-gutter-xl border border-light-outline-variant rounded-sm bg-light-surface">
        <div className="w-40 h-3 rounded skeleton-shimmer" />
        <p className="font-mono text-mono-sm text-light-on-surface-variant">
          Verifying session…
        </p>
      </div>
    </div>
  )
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return <SessionLoadingScreen />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return <SessionLoadingScreen />
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}

export function RoleRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: readonly UserRole[]
  children: ReactNode
}) {
  const { user } = useAuth()

  if (!user || !(allowedRoles as readonly string[]).includes(user.role)) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
