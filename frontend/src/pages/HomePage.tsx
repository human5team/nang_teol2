import { Carrot, ChevronRight, CookingPot, MessageCircle, ScanLine, SlidersHorizontal } from 'lucide-react'
import type { Tab } from '../components/common/AppShell'

const features = [
  { tab: '재료 스캔', icon: ScanLine, text: '사진 속 재료를 확인하고 요리 3가지를 추천받아요.' },
  { tab: 'AI 셰프', icon: MessageCircle, text: '대체 재료와 양념 비율을 물어봐요.' },
  { tab: '입맛 프로필', icon: SlidersHorizontal, text: '알레르기와 맵기, 조리기구를 설정해요.' },
] as const

const ideas = [
  { title: '자투리 채소로 한 끼', icon: Carrot, text: '조금씩 남은 채소를 한 번에 써요.',
    question: '냉장고에 조금씩 남은 채소로 한 끼를 만드는 방법을 알려줘.' },
  { title: '집에 있는 걸로 만능 양념', icon: CookingPot, text: '볶음과 무침에 두루 어울려요.',
    question: '집에 흔히 있는 재료로 만드는 만능 양념 비율을 알려줘.' },
]

interface HomePageProps {
  navigate: (tab: Tab) => void
  /** Opens the chat and asks this question. */
  onIdea: (question: string) => void
}

/** Cards shown below the introduction on the home screen. */
export default function HomePage({ navigate, onIdea }: HomePageProps) {
  const card = 'flex items-center gap-3 rounded-panel border border-line bg-surface p-4 text-left hover:border-accent'
  return <>
    <section aria-labelledby="home-features">
      <h2 id="home-features" className="mb-3 text-lg font-bold">주요 기능</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {features.map(({ tab, icon: Icon, text }) =>
          <button key={tab} className={card} onClick={() => navigate(tab)}>
            <Icon className="text-action" size={24} aria-hidden />
            <span className="min-w-0 flex-1"><strong className="block">{tab}</strong>
              <span className="text-sm text-muted">{text}</span></span>
            <ChevronRight className="text-muted" size={18} aria-hidden />
          </button>)}
      </div>
    </section>
    <section aria-labelledby="home-ideas">
      <h2 id="home-ideas" className="text-lg font-bold">오늘의 냉털 아이디어</h2>
      <p className="mb-3 text-sm text-muted">누르면 AI 셰프에게 바로 물어봐요.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {ideas.map(({ title, icon: Icon, text, question }) =>
          <button key={title} className={card} onClick={() => onIdea(question)}>
            <Icon className="text-action" size={24} aria-hidden />
            <span className="min-w-0 flex-1"><strong className="block">{title}</strong>
              <span className="text-sm text-muted">{text}</span></span>
            <ChevronRight className="text-muted" size={18} aria-hidden />
          </button>)}
      </div>
    </section>
  </>
}
