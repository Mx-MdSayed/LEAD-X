/** Shared primitive types */

export type UUID = string
export type ISODateString = string

export type EntityStatus = 'active' | 'paused' | 'archived'

export interface Timestamps {
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface PaginatedResult<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

export interface ApiErrorShape {
  code: string
  message: string
  details?: Record<string, unknown>
}
