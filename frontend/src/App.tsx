import { useState } from 'react'
import { Camera, MessageCircle, Timer } from 'lucide-react'
import { ProfileProvider, useProfileState } from './hooks/useProfile'
import ProfileSummaryBar from './components/profile/ProfileSummaryBar'
import ProfilePage from './pages/ProfilePage'
import ScanPage from './pages/ScanPage'
import { AppShell, type Tab } from './components/common/AppShell'
import { Button, ErrorBanner } from './components/common/Controls'
import kitchen from './kitchen.jpg'
import './components/profile/profile.css'

export default function App() {
  const profile = useProfileState()
  const [active, setActive] = useState<Tab>('홈')
  function navigate(tab: Tab) {
    setActive(tab)
    window.scrollTo(0, 0)
  }

  return <ProfileProvider value={profile}>
    <AppShell active={active} navigate={navigate} profileName={profile.activeProfile.name}>
      {active === '홈' ? <section className="hero">
        <div>
          <h1>냉장고에 뭐가 남았나요?</h1>
          <p>남은 재료로 내 입맛에 맞는 한 끼를 찾아보세요.</p>
          <div className="actions">
            <Button variant="primary" onClick={() => navigate('재료 스캔')}>
              <Camera size={19} aria-hidden />재료 사진 스캔하기
            </Button>
            <Button onClick={() => navigate('AI 셰프')}>
              <MessageCircle size={19} aria-hidden />AI 셰프와 대화하기
            </Button>
          </div>
        </div>
        <img src={kitchen} alt="" width="320" height="320" />
      </section> : <h1>{active}</h1>}
      {profile.warning && <ErrorBanner>{profile.warning}</ErrorBanner>}
      {profile.needsSelection && <ErrorBanner>사용할 프로필을 다시 선택해 주세요.</ErrorBanner>}
      <ProfileSummaryBar />
      {active === '홈' && profile.welcome && !profile.needsSelection &&
        <ProfilePage key={profile.activeId} welcome />}
      {active === '입맛 프로필' && <ProfilePage key={profile.activeId} />}
      <div hidden={active !== '재료 스캔'}><ScanPage /></div>
      {active === 'AI 셰프' &&
        <section className="surface grid justify-items-center gap-3 py-14 text-muted">
          <Timer aria-hidden />이 기능은 준비 중입니다.
          <Button onClick={() => navigate('홈')}>홈으로 돌아가기</Button>
        </section>}
    </AppShell>
  </ProfileProvider>
}
