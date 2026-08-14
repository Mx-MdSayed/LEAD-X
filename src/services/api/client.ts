import { env } from '@/config/env'
import { AppError } from '@/lib/errors'

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  token?: string | null
}

/**
 * Thin API client stub. All protected calls must be authorized server-side.
 * Never trust tenantId / businessId / role from the client alone.
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`)
  }

  let response: Response
  try {
    response = await fetch(`${env.apiBaseUrl}${path}`, {
      ...options,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new AppError('Unable to reach the server', {
      code: 'network_failure',
      status: 0,
    })
  }

  if (!response.ok) {
    const code =
      response.status === 401
        ? 'unauthorized'
        : response.status === 403
          ? 'forbidden'
          : response.status === 404
            ? 'not_found'
            : 'app_error'
    throw new AppError('Request failed', { code, status: response.status })
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}
