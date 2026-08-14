import { KEYWORD_SYNONYM_MAP } from '@/config/discovery'
import { normalizeKeyword } from './keywordNormalize'

/**
 * Controlled synonym suggestions — never auto-applied to live discovery
 * unless the campaign/user explicitly configures them.
 */
export const keywordSynonymService = {
  suggest(keywords: string[]): Array<{ from: string; suggestion: string }> {
    const out: Array<{ from: string; suggestion: string }> = []
    const normalized = keywords.map(normalizeKeyword)
    for (const kw of keywords) {
      const lower = normalizeKeyword(kw)
      for (const [key, synonyms] of Object.entries(KEYWORD_SYNONYM_MAP)) {
        if (lower.includes(normalizeKeyword(key)) || normalizeKeyword(key).includes(lower)) {
          for (const s of synonyms) {
            const ns = normalizeKeyword(s)
            if (!normalized.some((k) => k.includes(ns) || ns.includes(k))) {
              out.push({ from: kw, suggestion: s })
            }
          }
        }
      }
    }
    // Unique by suggestion
    const seen = new Set<string>()
    return out.filter((row) => {
      const key = normalizeKeyword(row.suggestion)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  },

  listDictionary(): Record<string, string[]> {
    return { ...KEYWORD_SYNONYM_MAP }
  },
}
