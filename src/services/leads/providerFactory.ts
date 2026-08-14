import { env } from '@/config/env'
import type { LeadDataProvider } from './types'
import { MockLeadDataProvider } from './mock'
import { GenericExternalProviderAdapter } from './external'

export function createLeadDataProvider(): LeadDataProvider {
  switch (env.leadProvider) {
    case 'real-provider':
      return new GenericExternalProviderAdapter()
    case 'mock':
    default:
      return new MockLeadDataProvider()
  }
}

let singleton: LeadDataProvider | null = null

export function getLeadDataProvider(): LeadDataProvider {
  if (!singleton) singleton = createLeadDataProvider()
  return singleton
}
