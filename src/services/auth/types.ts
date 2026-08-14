import type { AuthSession, User } from '@/types'

export interface LoginCredentials {
  email: string
  password: string
}

export interface RegisterInput {
  fullName: string
  email: string
  phone?: string
  password: string
  acceptTerms: boolean
}

export interface ResetPasswordInput {
  token: string
  password: string
}

export interface UpdateProfileInput {
  fullName?: string
  phone?: string | null
  avatarUrl?: string | null
  timezone?: string
}

/**
 * Auth provider adapter. UI talks to authService, not provider internals.
 */
export interface AuthProvider {
  login(credentials: LoginCredentials): Promise<AuthSession>
  register(input: RegisterInput): Promise<AuthSession>
  logout(): Promise<void>
  getSession(): Promise<AuthSession | null>
  getCurrentUser(): Promise<User | null>
  refreshSession(): Promise<AuthSession | null>
  requestPasswordReset(email: string): Promise<{ ok: true; message: string }>
  resetPassword(input: ResetPasswordInput): Promise<{ ok: true }>
  updateProfile(input: UpdateProfileInput): Promise<User>
  changePassword(input: {
    currentPassword: string
    newPassword: string
  }): Promise<{ ok: true }>
}
