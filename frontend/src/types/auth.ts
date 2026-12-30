export type UserRole =
  | 'ADMIN'
  | 'IMPORT_OPERATOR'
  | 'CLIENT_SUPERVISOR'
  | 'CONTRACTOR_USER'
  | 'CONTRACTOR_SUPERVISOR'
  | 'VIEWER'

export interface LoginRequest {
  username: string
  password: string
}

export interface UserResponse {
  id: string
  username: string
  email: string
  full_name: string
  role: UserRole | string
  contractor_id: string | null
  contractor_code: string | null
  is_active: boolean
}

export interface TokenResponse {
  access_token: string
  token_type: string
  expires_at: string
  expires_at_riyadh: string
  user: UserResponse
}

export const CONTRACTOR_ROLES: ReadonlySet<string> = new Set<UserRole>([
  'CONTRACTOR_USER',
  'CONTRACTOR_SUPERVISOR',
])

export function isContractorRole(role: string | undefined | null): boolean {
  return Boolean(role && CONTRACTOR_ROLES.has(role))
}

export function formatRoleLabel(role: string): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin'
    case 'IMPORT_OPERATOR':
      return 'Import Operator'
    case 'CLIENT_SUPERVISOR':
      return 'Client Supervisor'
    case 'CONTRACTOR_SUPERVISOR':
      return 'Contractor Supervisor'
    case 'CONTRACTOR_USER':
      return 'Contractor User'
    case 'VIEWER':
      return 'Viewer'
    default:
      return role
  }
}
