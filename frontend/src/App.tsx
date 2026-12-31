import { useEffect, useState } from 'react'
import { ProfileProvider, useProfileState } from './hooks/useProfile'
import ProfileSummaryBar from './components/profile/ProfileSummaryBar'
import ProfilePage from './pages/ProfilePage'
import './components/profile/profile.css'

const tabs = ['홈', 'AI 셰프', '재료 스캔', '입맛 프로필']

export default function App() {
  const profile = useProfileState()
  const [active, setActive] = useState(0)
  const [status, setStatus] = useState('서버 연결 확인 중')

  useEffect(() => {
    fetch('/api/health')
      .then(response => response.json())
      .then(data => setStatus(data.status === 'ok' ? '서버 연결됨' : '서버 응답 오류'))
      .catch(() => setStatus('서버 연결을 확인해 주세요'))
  }, [])

  return (
    <ProfileProvider value={profile}>
      <header className="sticky top-0 border-b border-[#e6ddd0] bg-[#fffdf9]">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-5">
          <strong>냉털셰프 <span className="text-[#b44823]">AI</span></strong>
          <button className="min-h-11 max-w-[48%] truncate font-bold text-[#a63f1d]"
            onClick={() => setActive(3)}>{profile.activeProfile.name} ›</button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 pt-14 pb-24">
        <h1 className="text-3xl font-bold">{active === 0 ? '냉장고에 뭐가 남았나요?' : tabs[active]}</h1>
        {profile.warning && <p role="alert">{profile.warning}</p>}
        {profile.needsSelection && <p role="alert">사용할 프로필을 다시 선택해 주세요.</p>}
        <ProfileSummaryBar />
        {active === 0 && profile.welcome && !profile.needsSelection &&
          <ProfilePage key={profile.activeId} welcome />}
        {active === 3 ? <ProfilePage key={profile.activeId} /> : active === 0 ? (
          <div className="mt-7 flex flex-wrap gap-3">
            <button onClick={() => setActive(2)} className="rounded-xl bg-[#af431e] px-5 py-3 text-white">재료 사진 스캔하기</button>
            <button onClick={() => setActive(1)} className="rounded-xl border border-[#e6ddd0] bg-[#fffdf9] px-5 py-3">AI 셰프와 대화하기</button>
          </div>
        ) : <p className="mt-5">이 기능은 준비 중입니다.</p>}
        <p role="note" className="mt-12 text-sm leading-6 text-stone-600">
          AI 레시피는 참고용입니다. 조리 전 식재료의 신선도와 양념·가공품의 알레르기 유발 성분을 직접 확인해 주세요.
        </p>
        <small role="status">{status}</small>
      </main>
      <nav aria-label="주요 메뉴" className="fixed inset-x-0 bottom-0 border-t border-[#e6ddd0] bg-[#fffdf9]">
        <div className="mx-auto grid h-16 max-w-3xl grid-cols-4 text-sm">
          {tabs.map((tab, i) => (
            <button key={tab} aria-current={active === i ? 'page' : undefined}
              onClick={() => setActive(i)}>{tab}</button>
          ))}
        </div>
      </nav>
    </ProfileProvider>
  )
}
