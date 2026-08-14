/**
 * LeadX environment & provider configuration.
 * Secrets must NEVER be placed in VITE_* variables.
 */

export type AppEnv = 'development' | 'staging' | 'production'
export type AiProviderName = 'mock' | 'openai'
export type LeadProviderName = 'mock' | 'real-provider'
export type PaymentProviderName = 'mock' | 'stripe' | 'razorpay'
export type AuthProviderName = 'mock' | 'supabase' | 'custom'

function readEnv(key: string, fallback = ''): string {
  const value = import.meta.env[key]
  return typeof value === 'string' && value.length > 0 ? value : fallback
}

export const env = {
  appEnv: (readEnv('VITE_APP_ENV', 'development') as AppEnv),
  appName: readEnv('VITE_APP_NAME', 'LeadX'),
  appTagline: readEnv('VITE_APP_TAGLINE', 'Find Better Leads. Grow Faster.'),
  apiBaseUrl: readEnv('VITE_API_BASE_URL', '/api'),
  aiProvider: (readEnv('VITE_AI_PROVIDER', 'mock') as AiProviderName),
  leadProvider: (readEnv('VITE_LEAD_PROVIDER', 'mock') as LeadProviderName),
  paymentProvider: (readEnv('VITE_PAYMENT_PROVIDER', 'mock') as PaymentProviderName),
  authProvider: (readEnv('VITE_AUTH_PROVIDER', 'mock') as AuthProviderName),
  enableMockSeed: readEnv('VITE_ENABLE_MOCK_SEED', 'true') === 'true',
  isDevelopment: readEnv('VITE_APP_ENV', 'development') !== 'production',
} as const

/**
 * Server-side secrets live only in backend process env (see .env.example).
 * Listed here for documentation of the architecture — never imported into client runtime.
 */
export const SERVER_SECRET_KEYS = [
  'DATABASE_URL',
  'AUTH_SECRET',
  'AI_API_KEY',
  'LEAD_PROVIDER_API_KEY',
  'PAYMENT_PROVIDER_SECRET',
  'EMAIL_PROVIDER_KEY',
] as const
