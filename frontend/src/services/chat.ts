import type { Turn } from '../types/chat'
import type { TasteProfile } from '../types/profile'
import type { Recipe } from '../types/recipe'

type ChatResult =
  | { kind: 'reply'; text: string }
  | { kind: 'error'; message: string; retryAfter?: number }

const RECENT_TURNS = 14

export async function sendChat(turns: Turn[], profile: TasteProfile,
  signal: AbortSignal, recipeContext?: Recipe | null): Promise<ChatResult> {
  const messages = turns.slice(-RECENT_TURNS).map(({ role, text }) => ({ role, text }))
  const response = await fetch('/api/chef/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // The server rejects null, so the key is left out when no recipe is selected.
    body: JSON.stringify({ profile, messages, ...(recipeContext && { recipeContext }) }),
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
      : `답변을 받지 못했습니다. 잠시 후 다시 시도해 주세요. (HTTP ${response.status})`
    const delay = response.headers.get('Retry-After') ?? ''
    return {
      kind: 'error',
      message: typeof message === 'string' && message.trim() ? message : fallback,
      retryAfter: limited ? (/^\d{1,8}$/.test(delay) ? Number(delay) : 60) : undefined,
    }
  }
  return typeof data?.reply === 'string' && data.reply.trim()
    ? { kind: 'reply', text: data.reply.trim() }
    : { kind: 'error', message: '답변을 확인할 수 없습니다. 다시 시도해 주세요.' }
}
