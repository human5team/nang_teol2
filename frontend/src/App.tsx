import { useState } from 'react'
import { Camera, MessageCircle } from 'lucide-react'
import { ProfileProvider, useProfileState } from './hooks/useProfile'
import ProfileSummaryBar from './components/profile/ProfileSummaryBar'
import ProfilePage from './pages/ProfilePage'
import ScanPage from './pages/ScanPage'
import ChatPage from './pages/ChatPage'
import HomePage from './pages/HomePage'
import type { Recipe } from './types/recipe'
import { AppShell, type Tab } from './components/common/AppShell'
import { Button, ErrorBanner } from './components/common/Controls'
import kitchen from './kitchen.jpg'
import './components/profile/profile.css'

export default function App() {
  const profile = useProfileState()
  const [active, setActive] = useState<Tab>('홈')
  const [idea, setIdea] = useState<{ question: string } | null>(null)
  const [recipe, setRecipe] = useState<Recipe | null>(null)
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
      {active === '홈' && <HomePage navigate={navigate} onIdea={question => {
        setRecipe(null)
        setIdea({ question })
        navigate('AI 셰프')
      }} />}
      {active === '입맛 프로필' && <ProfilePage key={profile.activeId} />}
      <div hidden={active !== '재료 스캔'}><ScanPage onAskRecipe={selected => {
        setRecipe(selected)
        navigate('AI 셰프')
      }} /></div>
      <div hidden={active !== 'AI 셰프'}><ChatPage active={active === 'AI 셰프'}
        recipe={recipe} onClearRecipe={() => setRecipe(null)} idea={idea} /></div>
    </AppShell>
  </ProfileProvider>
}
