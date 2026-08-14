import type { Timestamps, UUID } from './common'

export interface SystemSetting extends Timestamps {
  id: UUID
  key: string
  value: unknown
  description: string | null
  isSecret: boolean
}

export interface FeatureFlag extends Timestamps {
  id: UUID
  key: string
  enabled: boolean
  description: string | null
}
