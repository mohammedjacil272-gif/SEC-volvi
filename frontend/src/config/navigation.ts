import type { LucideIcon } from 'lucide-react'
import {
  BookOpen,
  FileCheck2,
  FolderKanban,
  History,
  Layers,
  LayoutDashboard,
  ListChecks,
  Settings,
  Upload,
} from 'lucide-react'
import { isContractorRole, type UserRole } from '../types/auth'

export interface NavItem {
  id: string
  path: string
  label: string
  contractorLabel?: string
  section: 'primary' | 'secondary'
  icon: LucideIcon
  allowedRoles: readonly UserRole[]
  phase: string
}

const ALL_ROLES: readonly UserRole[] = [
  'ADMIN',
  'IMPORT_OPERATOR',
  'CLIENT_SUPERVISOR',
  'CONTRACTOR_USER',
  'CONTRACTOR_SUPERVISOR',
  'VIEWER',
]

const INTERNAL_READ_ROLES: readonly UserRole[] = [
  'ADMIN',
  'IMPORT_OPERATOR',
  'CLIENT_SUPERVISOR',
  'VIEWER',
]

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'overview',
    path: '/',
    label: 'Overview',
    section: 'primary',
    icon: LayoutDashboard,
    allowedRoles: ALL_ROLES,
    phase: 'P2',
  },
  {
    id: 'schemes',
    path: '/schemes',
    label: 'Schemes',
    contractorLabel: 'My Schemes',
    section: 'primary',
    icon: FolderKanban,
    allowedRoles: ALL_ROLES,
    phase: 'P1',
  },
  {
    id: 'imports',
    path: '/imports',
    label: 'Imports',
    section: 'primary',
    icon: Upload,
    allowedRoles: INTERNAL_READ_ROLES,
    phase: 'P1',
  },
  {
    id: 'stage-master',
    path: '/admin/stages',
    label: 'Stage Master',
    section: 'secondary',
    icon: Layers,
    allowedRoles: INTERNAL_READ_ROLES,
    phase: 'P3',
  },
  {
    id: 'templates',
    path: '/admin/templates',
    label: 'Templates',
    section: 'secondary',
    icon: ListChecks,
    allowedRoles: INTERNAL_READ_ROLES,
    phase: 'P3',
  },
  {
    id: 'uds-reference-import',
    path: '/admin/reference-import',
    label: 'UDS Reference Import',
    section: 'secondary',
    icon: BookOpen,
    allowedRoles: INTERNAL_READ_ROLES,
    phase: 'P1',
  },
  {
    id: 'correction-requests',
    path: '/correction-requests',
    label: 'Correction Requests',
    section: 'secondary',
    icon: FileCheck2,
    allowedRoles: [
      'ADMIN',
      'CLIENT_SUPERVISOR',
      'CONTRACTOR_USER',
      'CONTRACTOR_SUPERVISOR',
    ],
    phase: 'P2',
  },
  {
    id: 'audit-log',
    path: '/admin/audit-log',
    label: 'Audit Log',
    section: 'secondary',
    icon: History,
    allowedRoles: ['ADMIN', 'CLIENT_SUPERVISOR'],
    phase: 'P2',
  },
  {
    id: 'settings',
    path: '/admin/settings',
    label: 'Settings',
    section: 'secondary',
    icon: Settings,
    allowedRoles: ['ADMIN'],
    phase: 'P3',
  },
]

export function getNavItemsForRole(role: string | undefined | null): NavItem[] {
  if (!role) return []
  return NAV_ITEMS.filter((item) =>
    (item.allowedRoles as readonly string[]).includes(role),
  )
}

export function getNavLabel(item: NavItem, role: string | undefined | null): string {
  if (isContractorRole(role) && item.contractorLabel) {
    return item.contractorLabel
  }
  return item.label
}
