import { cleanList, type TasteProfile } from '../types/profile'
import { isRecommendation, type Recommendation } from '../types/recipe'
import type { PreparedImage } from './imageProcessing'

type ScanResult =
  | { kind: 'ingredients'; items: string[] }
  | { kind: 'recipes'; recommendation: Recommendation }
  | { kind: 'error'; message: string; retryAfter?: number }

function retrySeconds(header: string | null) {
  const value = header?.trim() ?? ''
  if (/^\d{1,8}$/.test(value)) return Number(value)
  const date = value.endsWith('GMT') ? Date.parse(value) : NaN
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : 60
}

export async function scan(source: PreparedImage | string[], profile: TasteProfile,
  signal: AbortSignal): Promise<ScanResult> {
  const recipe = Array.isArray(source)
  const payload = recipe ? { ingredientsOverride: source }
    : { imageBase64: source.imageBase64, mimeType: source.mimeType }
  const response = await fetch(recipe ? '/api/scan' : '/api/scan/ingredients', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, profile }),
    signal,
  })
  const data = await response.json().catch((error: unknown) => {
    if (!(error instanceof SyntaxError)) throw error
    return null
  })
  if (!response.ok) {
    const limited = response.status === 429
    const message = data?.error?.message
    const fallback = limited ? '요청이 많습니다. 잠시 후 다시 시도해 주세요.'
      : `요청에 실패했습니다. 잠시 후 다시 시도해 주세요. (HTTP ${response.status})`
    return {
      kind: 'error',
      message: typeof message === 'string' && message.trim() ? message : fallback,
      retryAfter: limited ? retrySeconds(response.headers.get('Retry-After')) : undefined,
    }
  }
  if (recipe) {
    return isRecommendation(data)
      ? { kind: 'recipes', recommendation: data }
      : { kind: 'error', message: '추천 요리 3종을 확인할 수 없습니다. 다시 시도해 주세요.' }
  }
  const invalid = { kind: 'error', message: '재료 목록을 확인할 수 없습니다. 다시 시도해 주세요.' } as const
  try {
    const items = cleanList(data?.recognizedIngredients)
    return items.length ? { kind: 'ingredients', items } : invalid
  } catch {
    return invalid
  }
}
