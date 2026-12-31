import { useEffect, useState, type ReactNode } from 'react'
import { ChefHat, ChevronRight, CircleUserRound, House, MessageCircle, ScanLine, SlidersHorizontal } from 'lucide-react'
import { LoadingIndicator, SafetyNotice } from './Controls'

export const tabs = ['홈', 'AI 셰프', '재료 스캔', '입맛 프로필'] as const
export type Tab = typeof tabs[number]
const icons = [House, MessageCircle, ScanLine, SlidersHorizontal]

function ServerStatus() {
  const [status, setStatus] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/health', { signal: controller.signal })
      .then(response => response.json())
      .then(data => setStatus(data.status === 'ok' ? '서버 연결됨' : '서버 응답 오류'))
      .catch(() => { if (!controller.signal.aborted) setStatus('서버 연결을 확인해 주세요') })
    return () => controller.abort()
  }, [])
  return <div className="text-center text-xs text-muted">
    {status ? <span role="status">{status}</span> : <LoadingIndicator label="서버 연결 확인 중" />}
  </div>
}

interface ShellProps {
  active: Tab
  navigate: (tab: Tab) => void
  profileName: string
  children: ReactNode
}

export function AppShell({ active, navigate, profileName, children }: ShellProps) {
  return <>
    <header className="mast">
      <div className="wrap flex h-14 items-center justify-between gap-3">
        <button className="brand" onClick={() => navigate('홈')}>
          <ChefHat aria-hidden size={26} />냉털셰프 <span>AI</span>
        </button>
        <button className="user-link" onClick={() => navigate('입맛 프로필')}>
          <CircleUserRound aria-hidden size={19} />
          <span className="truncate">{profileName}</span><ChevronRight aria-hidden size={16} />
        </button>
      </div>
    </header>
    <main className="wrap">
      {children}
      <SafetyNotice />
      <ServerStatus />
    </main>
    <nav className="dock" aria-label="주요 메뉴">
      <div className="mx-auto grid h-16 max-w-2xl grid-cols-4">
        {tabs.map((tab, index) => {
          const Icon = icons[index]
          return <button key={tab} aria-current={active === tab ? 'page' : undefined}
            onClick={() => navigate(tab)}>
            <Icon aria-hidden size={22} />{tab}
          </button>
        })}
      </div>
    </nav>
  </>
}
