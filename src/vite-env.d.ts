/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_ENV: string
  readonly VITE_APP_NAME: string
  readonly VITE_APP_TAGLINE: string
  readonly VITE_API_BASE_URL: string
  readonly VITE_AI_PROVIDER: string
  readonly VITE_LEAD_PROVIDER: string
  readonly VITE_PAYMENT_PROVIDER: string
  readonly VITE_AUTH_PROVIDER: string
  readonly VITE_ENABLE_MOCK_SEED: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
