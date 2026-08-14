import type { AuthSession, User } from '@/types'

export interface LoginCredentials {
  email: string
  password: string
}

export interface RegisterInput {
  fullName: string
  email: string
  password: string
  companyName: string
}

export interface AuthProvider {
  login(credentials: LoginCredentials): Promise<AuthSession>
  register(input: RegisterInput): Promise<AuthSession>
  logout(): Promise<void>
  getSession(): Promise<AuthSession | null>
  getCurrentUser(): Promise<User | null>
  requestPasswordReset(email: string): Promise<{ ok: true }>
}
