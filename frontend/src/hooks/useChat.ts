import { useEffect, useRef, useState } from 'react'
import { sendChat } from '../services/chat'
import type { Turn } from '../types/chat'
import { useProfile } from './useProfile'

export function useChat() {
  const { activeProfile, needsSelection } = useProfile()
  const profileKey = JSON.stringify(activeProfile)
  const request = useRef<{ controller: AbortController; question: string } | null>(null)
  const retryAt = useRef(0)
  const [messages, setMessages] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const waiting = wait > 0
  const canSend = !pending && !waiting && !needsSelection && !!draft.trim()

  // A reply made for the previous profile must not appear after a change.
  useEffect(() => () => {
    if (!request.current) return
    request.current.controller.abort()
    setDraft(request.current.question)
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

  async function send() {
    // The ref also blocks a second call made before the next render.
    if (request.current || !canSend) return
    const question = draft.trim()
    const next: Turn[] = [...messages, { role: 'user', text: question }]
    const current = { controller: new AbortController(), question }
    request.current = current
    const timeout = window.setTimeout(() => current.controller.abort(), 55000)
    setPending(question)
    setDraft('')
    setError('')
    let failure = ''
    try {
      const result = await sendChat(next, activeProfile, current.controller.signal)
      if (request.current !== current) return
      if (result.kind === 'reply') {
        setMessages([...next, { role: 'assistant', text: result.text }])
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
          setDraft(question)
          setError(failure)
        }
      }
    }
  }

  return { messages, draft, setDraft, pending, error, wait, canSend, send }
}
