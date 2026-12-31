import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { AppShell } from './components/AppShell'
import {
  ProtectedRoute,
  PublicOnlyRoute,
  RoleRoute,
} from './components/RouteGuards'
import { AuthProvider } from './context/AuthContext'
import { ExcelImportsPage } from './pages/ExcelImportsPage'
import { LoginPage } from './pages/LoginPage'
import { SchemeDetailPage } from './pages/SchemeDetailPage'
import { SchemesListPage } from './pages/SchemesListPage'
import { UdsReferenceImportPage } from './pages/UdsReferenceImportPage'

const OverviewPage = lazy(() => import('./pages/OverviewPage'))
const StageMasterPage = lazy(() => import('./pages/admin/StageMasterPage'))
const TemplatesPage = lazy(() => import('./pages/admin/TemplatesPage'))
const CorrectionRequestsPage = lazy(
  () => import('./pages/admin/CorrectionRequestsPage'),
)
const AuditLogPage = lazy(() => import('./pages/admin/AuditLogPage'))
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage'))

function PageFallback() {
  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="h-20 rounded-xs skeleton-shimmer" />
      <div className="h-64 rounded-xs skeleton-shimmer" />
    </div>
  )
}

function LazyPage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />

          <Route
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route
              path="/"
              element={
                <LazyPage>
                  <OverviewPage />
                </LazyPage>
              }
            />
            <Route path="/schemes" element={<SchemesListPage />} />
            <Route path="/schemes/:id" element={<SchemeDetailPage />} />
            <Route
              path="/imports"
              element={
                <RoleRoute
                  allowedRoles={[
                    'ADMIN',
                    'IMPORT_OPERATOR',
                    'CLIENT_SUPERVISOR',
                    'VIEWER',
                  ]}
                >
                  <ExcelImportsPage />
                </RoleRoute>
              }
            />
            <Route
              path="/correction-requests"
              element={
                <RoleRoute
                  allowedRoles={[
                    'ADMIN',
                    'CLIENT_SUPERVISOR',
                    'CONTRACTOR_USER',
                    'CONTRACTOR_SUPERVISOR',
                  ]}
                >
                  <LazyPage>
                    <CorrectionRequestsPage />
                  </LazyPage>
                </RoleRoute>
              }
            />
            <Route
              path="/admin/stages"
              element={
                <RoleRoute
                  allowedRoles={[
                    'ADMIN',
                    'IMPORT_OPERATOR',
                    'CLIENT_SUPERVISOR',
                    'VIEWER',
                  ]}
                >
                  <LazyPage>
                    <StageMasterPage />
                  </LazyPage>
                </RoleRoute>
              }
            />
            <Route
              path="/admin/templates"
              element={
                <RoleRoute
                  allowedRoles={[
                    'ADMIN',
                    'IMPORT_OPERATOR',
                    'CLIENT_SUPERVISOR',
                    'VIEWER',
                  ]}
                >
                  <LazyPage>
                    <TemplatesPage />
                  </LazyPage>
                </RoleRoute>
              }
            />
            <Route
              path="/admin/reference-import"
              element={
                <RoleRoute
                  allowedRoles={[
                    'ADMIN',
                    'IMPORT_OPERATOR',
                    'CLIENT_SUPERVISOR',
                    'VIEWER',
                  ]}
                >
                  <UdsReferenceImportPage />
                </RoleRoute>
              }
            />
            <Route
              path="/admin/audit-log"
              element={
                <RoleRoute allowedRoles={['ADMIN', 'CLIENT_SUPERVISOR']}>
                  <LazyPage>
                    <AuditLogPage />
                  </LazyPage>
                </RoleRoute>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <RoleRoute allowedRoles={['ADMIN']}>
                  <LazyPage>
                    <SettingsPage />
                  </LazyPage>
                </RoleRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </MotionConfig>
  )
}
