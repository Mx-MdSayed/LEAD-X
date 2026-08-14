/** Keyword normalization — preserves meaningful terms. */

export function normalizeKeyword(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[-_/]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function keywordsEquivalent(a: string, b: string): boolean {
  return normalizeKeyword(a) === normalizeKeyword(b)
}
