import { useEffect, useRef, type KeyboardEvent } from 'react'
import { ChefHat, Send } from 'lucide-react'
import { Button, ErrorBanner, LoadingIndicator } from '../components/common/Controls'
import RichText from '../components/chat/RichText'
import { useChat } from '../hooks/useChat'

function Question({ text }: { text: string }) {
  return <p className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-control bg-action px-4 py-3 text-white">
    <span className="sr-only">내 질문: </span>{text}
  </p>
}

export default function ChatPage() {
  const { messages, draft, setDraft, pending, error, wait, canSend, send } = useChat()
  const latest = useRef<HTMLLIElement>(null)
  const lastQuestion = pending ? messages.length : messages.length - 2

  // Keep the newest question at the top so that a long answer is read from its start.
  useEffect(() => {
    if (pending) latest.current?.scrollIntoView?.({ block: 'start' })
  }, [pending])
  useEffect(() => {
    if (!latest.current?.closest('[hidden]')) latest.current?.scrollIntoView?.({ block: 'start' })
  }, [messages])

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter also confirms a Korean character that is still being composed.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing
      || event.keyCode === 229) return
    event.preventDefault()
    void send()
  }

  return <section className="surface grid gap-5" aria-label="AI 셰프 대화">
    {!messages.length && !pending && <div className="grid justify-items-center gap-2 py-6 text-center">
      <ChefHat className="text-action" size={36} aria-hidden />
      <strong className="text-xl">무엇을 요리할지 물어보세요</strong>
      <p className="text-sm text-muted">남은 재료 활용법, 대체 양념, 양념 비율을 내 입맛에 맞게 알려드려요.</p>
    </div>}
    <div role="log" aria-label="대화 내용"><ol className="grid gap-4">
      {messages.map((message, index) => <li key={index} className="grid"
        ref={index === lastQuestion ? latest : undefined}>
        {message.role === 'user' ? <Question text={message.text} />
          : <div className="mr-auto max-w-full rounded-control bg-cream px-4 py-3 sm:max-w-[85%]">
            <span className="sr-only">AI 셰프 답변: </span><RichText text={message.text} />
          </div>}
      </li>)}
      {pending && <li key={messages.length} className="grid gap-4" ref={latest}>
        <Question text={pending} />
        <div className="text-sm text-muted"><LoadingIndicator label="AI 셰프가 답변을 준비하고 있습니다" /></div>
      </li>}
    </ol></div>
    {error && <ErrorBanner>{error}</ErrorBanner>}
    <form className="grid gap-2" onSubmit={event => {
      event.preventDefault()
      void send()
    }}>
      <label htmlFor="chat-question" className="font-bold">질문</label>
      <div className="flex items-end gap-2">
        <textarea id="chat-question" className="field min-h-20 flex-1 resize-none" rows={2} maxLength={8000}
          placeholder="예: 두부랑 대파로 뭘 만들 수 있을까?" value={draft} readOnly={!!pending}
          onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown} />
        <Button type="submit" variant="primary" disabled={!canSend}>
          <Send size={18} aria-hidden />{wait > 0 ? `${wait}초 후` : '보내기'}
        </Button>
      </div>
      <p className="text-xs text-muted">Enter로 보내고 Shift+Enter로 줄을 바꿉니다.</p>
    </form>
  </section>
}
