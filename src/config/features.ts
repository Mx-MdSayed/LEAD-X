/**
 * Feature flags and product capability toggles.
 * Admin system will eventually manage these centrally.
 */

export const FEATURES = {
  multiBusiness: true,
  multiCampaign: true,
  leadExport: true,
  teamManagement: true,
  analytics: true,
  notifications: true,
  adminPanel: true,
  creditSystem: true,
  aiTargeting: true,
  leadVerification: true,
  leadScoring: true,
  paymentCheckout: false,
  whatsappNotifications: false,
  smsNotifications: false,
  emailAutomation: false,
  realtimeScraping: false,
} as const

export type FeatureKey = keyof typeof FEATURES

export function isFeatureEnabled(feature: FeatureKey): boolean {
  return FEATURES[feature]
}
