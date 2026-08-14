import type { AuthProvider } from './types'
import { MockAuthProvider } from './mock'
import { env } from '@/config/env'

function createProvider(): AuthProvider {
  switch (env.authProvider) {
    case 'mock':
    default:
      return new MockAuthProvider()
  }
}

const provider = createProvider()

/**
 * Application auth service — UI should use this, not the provider directly.
 */
export const authService = {
  register: provider.register.bind(provider),
  login: provider.login.bind(provider),
  logout: provider.logout.bind(provider),
  getCurrentUser: provider.getCurrentUser.bind(provider),
  getSession: provider.getSession.bind(provider),
  refreshSession: provider.refreshSession.bind(provider),
  requestPasswordReset: provider.requestPasswordReset.bind(provider),
  resetPassword: provider.resetPassword.bind(provider),
  updateProfile: provider.updateProfile.bind(provider),
  changePassword: provider.changePassword.bind(provider),
}

export type { AuthProvider, LoginCredentials, RegisterInput } from './types'
