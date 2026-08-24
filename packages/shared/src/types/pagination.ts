export type CursorPage<T> = {
  items: T[]
  nextCursor: string | null
}

export type ListEnvelope<T> = {
  items: T[]
}

export type PageEnvelope<T> = {
  items: T[]
  total: number
  page: number
  pageSize: number
}
