import type { ChatMessage } from '../types/chat'

const KEY = 'fridgechef_chat_messages_v1'
const LIMIT = 40
// The server rejects the whole request if any message is longer than this.
const MAX_TEXT = 8000

function isMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== 'object') return false
  const m = value as Record<string, unknown>
  return typeof m.id === 'string' && !!m.id
    && (m.role === 'user' || m.role === 'assistant')
    && typeof m.text === 'string' && !!m.text.trim() && [...m.text].length <= MAX_TEXT
    && typeof m.createdAt === 'string'
    && (m.profileName === undefined || typeof m.profileName === 'string')
}

/** Damaged entries are skipped so that the rest of the conversation can still be used. */
export function restoreMessages(): ChatMessage[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(data)) return []
    const messages = data.filter(isMessage)
    return messages.filter((m, i) => messages.findIndex(other => other.id === m.id) === i).slice(-LIMIT)
  } catch {
    return []
  }
}

export function clearMessages(): boolean {
  try {
    localStorage.removeItem(KEY)
    return true
  } catch {
    return false
  }
}

export function persistMessages(all: ChatMessage[]): { messages: ChatMessage[]; saved: boolean } {
  const messages = all.slice(-LIMIT)
  try {
    localStorage.setItem(KEY, JSON.stringify(messages))
    return { messages, saved: true }
  } catch {
    return { messages, saved: false }
  }
}
