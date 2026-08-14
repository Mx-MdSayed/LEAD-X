export class AppError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: Record<string, unknown>

  constructor(
    message: string,
    options?: { code?: string; status?: number; details?: Record<string, unknown> },
  ) {
    super(message)
    this.name = 'AppError'
    this.code = options?.code ?? 'app_error'
    this.status = options?.status ?? 400
    this.details = options?.details
  }
}

export function toUserSafeError(error: unknown): { title: string; message: string } {
  if (error instanceof AppError) {
    return { title: humanizeCode(error.code), message: error.message }
  }
  if (error instanceof Error) {
    return {
      title: 'Something went wrong',
      message: 'Please try again. If the problem continues, contact support.',
    }
  }
  return {
    title: 'Unexpected error',
    message: 'Please refresh the page and try again.',
  }
}

function humanizeCode(code: string): string {
  switch (code) {
    case 'unauthorized':
      return 'Unauthorized'
    case 'forbidden':
      return 'Access denied'
    case 'not_found':
      return 'Not found'
    case 'validation_failed':
      return 'Validation failed'
    case 'network_failure':
      return 'Network failure'
    case 'business_archived':
      return 'Business archived'
    case 'session_expired':
      return 'Session expired'
    case 'campaign_limit':
      return 'Campaign limit reached'
    case 'ai_unavailable':
      return 'AI unavailable'
    case 'insufficient_credits':
      return 'Insufficient credits'
    case 'provider_unavailable':
      return 'Provider unavailable'
    case 'provider_timeout':
      return 'Provider timeout'
    case 'campaign_not_active':
      return 'Campaign not active'
    case 'discovery_in_progress':
      return 'Discovery in progress'
    case 'rate_limited':
      return 'Please wait'
    case 'ai_invalid_response':
      return 'Invalid AI response'
    case 'max_retries':
      return 'Retries exhausted'
    default:
      return 'Error'
  }
}
