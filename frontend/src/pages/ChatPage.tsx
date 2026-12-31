import { useEffect, useRef, type KeyboardEvent } from 'react'
import { ChefHat, Send, Trash2, X } from 'lucide-react'
import { Button, ErrorBanner, LoadingIndicator } from '../components/common/Controls'
import RichText from '../components/chat/RichText'
import { useChat } from '../hooks/useChat'
import type { Recipe } from '../types/recipe'

function Question({ text }: { text: string }) {
  return <p className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-control bg-action px-4 py-3 text-white">
    <span className="sr-only">내 질문: </span>{text}
  </p>
}

const starters = [
  '양파, 대파, 두부로 만들 수 있는 요리를 알려줘.',
  '맛술이 없을 때 대신 쓸 양념과 비율을 알려줘.',
  '무침에 두루 쓰는 황금 양념 비율을 알려줘.',
  '애매하게 남은 채소를 한 번에 쓰는 방법을 알려줘.',
  '고수나 깻잎 같은 향채는 무엇으로 대신할 수 있어?',
]
const followUps = [
  '더 간단한 대체 양념을 알려줘.',
  '맵기를 조절하는 방법을 알려줘.',
  '남은 재료는 어떻게 보관하면 좋아?',
]

interface ChatPageProps {
  active: boolean
  /** The recipe being asked about. It is sent with every question until it is cleared. */
  recipe?: Recipe | null
  onClearRecipe?: () => void
  /** A question chosen on the home screen. Each new object is asked once. */
  idea?: { question: string } | null
}

export default function ChatPage({ active, recipe, onClearRecipe, idea }: ChatPageProps) {
  const { messages, draft, setDraft, pending, error, wait, unsaved, canAsk, ask, askIdea, send, clear } = useChat(recipe)
  const input = useRef<HTMLTextAreaElement>(null)
  const started = messages.length > 0 || !!pending
  const latest = useRef<HTMLLIElement>(null)
  const lastQuestion = pending ? messages.length : messages.length - 2

  useEffect(() => {
    if (!idea) return
    onClearRecipe?.()
    askIdea(idea.question)
  }, [idea])

  // Keep the newest question at the top so that a long answer is read from its start.
  useEffect(() => {
    if (active && pending) latest.current?.scrollIntoView?.({ block: 'start' })
  }, [pending])
  useEffect(() => {
    if (active) latest.current?.scrollIntoView?.({ block: 'start' })
  }, [messages, active])

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter also confirms a Korean character that is still being composed.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing
      || event.keyCode === 229) return
    event.preventDefault()
    send()
  }

  return <section className="surface grid gap-5" aria-label="AI 셰프 대화">
    {!started && <div className="grid justify-items-center gap-2 py-6 text-center">
      <ChefHat className="text-action" size={36} aria-hidden />
      <strong className="text-xl">무엇을 요리할지 물어보세요</strong>
      <p className="text-sm text-muted">남은 재료 활용법, 대체 양념, 양념 비율을 내 입맛에 맞게 알려드려요.</p>
    </div>}
    <div role="log" aria-label="대화 내용"><ol className="grid gap-4">
      {messages.map((message, index) => <li key={message.id} className="grid"
        ref={index === lastQuestion ? latest : undefined}>
        {message.role === 'user' ? <Question text={message.text} />
          : <div className="mr-auto max-w-full rounded-control bg-cream px-4 py-3 sm:max-w-[85%]">
            <span className="sr-only">AI 셰프 답변: </span><RichText text={message.text} />
            {message.profileName && <p className="mt-2 text-xs text-muted">{message.profileName} 기준</p>}
          </div>}
      </li>)}
      {pending && <li key="pending" className="grid gap-4" ref={latest}>
        <Question text={pending} />
        <div className="text-sm text-muted"><LoadingIndicator label="AI 셰프가 답변을 준비하고 있습니다" /></div>
      </li>}
    </ol></div>
    {error && <ErrorBanner>{error}</ErrorBanner>}
    {unsaved && <ErrorBanner>저장소를 사용할 수 없어 새로고침하면 최근 대화가 사라집니다.</ErrorBanner>}
    {recipe && <div role="group" aria-label="질문 중인 요리"
      className="flex items-center justify-between gap-3 rounded-control bg-cream px-4 py-2">
      <p className="min-w-0 text-sm"><strong className="text-action">{recipe.title}</strong>에 대해 질문합니다.</p>
      {onClearRecipe && <Button aria-label="요리 선택 해제" disabled={!!pending} onClick={onClearRecipe}>
        <X size={17} aria-hidden />해제
      </Button>}
    </div>}
    <div role="group" aria-label="추천 질문" className="flex flex-wrap gap-2">
      {(started || recipe ? followUps : starters).map(question =>
        <Button key={question} className="!shrink text-left" disabled={!canAsk}
          onClick={() => void ask(question)}>{question}</Button>)}
    </div>
    <form className="grid gap-2" onSubmit={event => {
      event.preventDefault()
      send()
    }}>
      <label htmlFor="chat-question" className="font-bold">질문</label>
      <div className="flex items-end gap-2">
        <textarea ref={input} id="chat-question" className="field min-h-20 flex-1 resize-none" rows={2} maxLength={8000}
          placeholder={recipe ? '예: 간장이 떨어졌는데 뭘 넣지?' : '예: 두부랑 대파로 뭘 만들 수 있을까?'} value={draft} readOnly={!!pending}
          onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown} />
        <Button type="submit" variant="primary" disabled={!canAsk || !draft.trim()}>
          <Send size={18} aria-hidden />{wait > 0 ? `${wait}초 후` : '보내기'}
        </Button>
      </div>
      <p className="text-xs text-muted">Enter로 보내고 Shift+Enter로 줄을 바꿉니다.</p>
    </form>
    {messages.length > 0 && <div className="border-t border-line pt-4">
      <Button variant="danger" disabled={!!pending} onClick={() => {
        if (!window.confirm('대화를 모두 지울까요? 지운 대화는 되돌릴 수 없습니다.')) return
        clear()
        input.current?.focus()
      }}><Trash2 size={17} aria-hidden />대화 지우기</Button>
    </div>}
  </section>
}
