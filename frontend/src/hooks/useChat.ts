import { useEffect, useRef, useState } from 'react'
import { sendChat } from '../services/chat'
import { clearMessages, persistMessages, restoreMessages } from '../services/chatStorage'
import type { ChatMessage } from '../types/chat'
import type { Recipe } from '../types/recipe'
import { useProfile } from './useProfile'

function newMessage(role: ChatMessage['role'], text: string, profileName: string): ChatMessage {
  // crypto.randomUUID is unavailable when a phone opens the dev server over plain HTTP.
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  return { id, role, text, createdAt: new Date().toISOString(), profileName }
}

export function useChat(recipe?: Recipe | null) {
  const { activeProfile, needsSelection } = useProfile()
  const profileKey = JSON.stringify(activeProfile)
  const request = useRef<{ controller: AbortController; question: string } | null>(null)
  const retryAt = useRef(0)
  const [messages, setMessages] = useState(restoreMessages)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const [unsaved, setUnsaved] = useState(false)
  const waiting = wait > 0
  const canAsk = !pending && !waiting && !needsSelection

  // A suggested question can fail while another question is being written. Keep that one.
  function restoreDraft(question: string) {
    setDraft(written => written.trim() ? written : question)
  }

  // A reply made for the previous profile must not appear after a change.
  useEffect(() => () => {
    if (!request.current) return
    request.current.controller.abort()
    restoreDraft(request.current.question)
    setPending('')
    setError('프로필이 변경되어 요청을 취소했습니다. 다시 보내 주세요.')
    request.current = null
  }, [profileKey])

  useEffect(() => {
    if (!waiting) return
    const update = () => setWait(Math.max(0, Math.ceil((retryAt.current - Date.now()) / 1000)))
    const timer = window.setInterval(update, 1000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [waiting])

  async function ask(text: string, context = recipe) {
    // The ref also blocks a second call made before the next render.
    const question = text.trim()
    if (request.current || !canAsk || !question) return
    const next = [...messages, newMessage('user', question, activeProfile.name)]
    const current = { controller: new AbortController(), question }
    request.current = current
    const timeout = window.setTimeout(() => current.controller.abort(), 55000)
    setPending(question)
    setError('')
    let failure = ''
    try {
      const result = await sendChat(next, activeProfile, current.controller.signal, context)
      if (request.current !== current) return
      if (result.kind === 'reply') {
        const stored = persistMessages([...next, newMessage('assistant', result.text, activeProfile.name)])
        setMessages(stored.messages)
        setUnsaved(!stored.saved)
      } else {
        failure = result.message
        const delay = result.retryAfter ?? 0
        retryAt.current = Date.now() + delay * 1000
        setWait(delay)
      }
    } catch {
      failure = current.controller.signal.aborted ? '답변 시간이 초과되었습니다. 다시 시도해 주세요.'
        : '서버 연결을 확인해 주세요.'
    } finally {
      window.clearTimeout(timeout)
      if (request.current === current) {
        request.current = null
        setPending('')
        if (failure) {
          // Put the question back so that a retry does not add it twice.
          restoreDraft(question)
          setError(failure)
        }
      }
    }
  }

  /** Asks about something new, so the selected recipe is not sent. */
  function askIdea(question: string) {
    if (canAsk) void ask(question, null)
    else restoreDraft(question)
  }

  function send() {
    if (!canAsk || !draft.trim()) return
    setDraft('')
    void ask(draft)
  }

  function clear() {
    if (request.current) return
    if (!clearMessages()) {
      setError('저장된 대화를 지우지 못했습니다. 다시 시도해 주세요.')
      return
    }
    setMessages([])
    setError('')
    setUnsaved(false)
  }

  return { messages, draft, setDraft, pending, error, wait, unsaved, canAsk, ask, askIdea, send, clear }
}
