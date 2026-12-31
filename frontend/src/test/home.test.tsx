import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import type { Tab } from '../components/common/AppShell'
import ProfileSummaryBar from '../components/profile/ProfileSummaryBar'
import { ProfileProvider, useProfileState } from '../hooks/useProfile'
import ChatPage from '../pages/ChatPage'
import HomePage from '../pages/HomePage'
import type { Recipe } from '../types/recipe'
import { recommendation } from './fixture'

const region = (name: string) => within(screen.getByRole('region', { name }))
const reply = (text: string) => Response.json({ reply: text })

// Connects the home cards and the chat the way the app is expected to.
function Screens() {
  const [active, setActive] = useState<Tab>('홈')
  const [idea, setIdea] = useState<{ question: string } | null>(null)
  return <ProfileProvider value={useProfileState()}>
    <nav>{(['홈', 'AI 셰프'] as const).map(tab =>
      <button key={tab} onClick={() => setActive(tab)}>{tab}</button>)}</nav>
    <h1>{active}</h1>
    <ProfileSummaryBar />
    {active === '홈' && <HomePage navigate={setActive} onIdea={question => {
      setIdea({ question })
      setActive('AI 셰프')
    }} />}
    <div hidden={active !== 'AI 셰프'}><ChatPage active={active === 'AI 셰프'} idea={idea} /></div>
  </ProfileProvider>
}

function openHome() {
  const chat = vi.fn<(options: RequestInit) => Promise<Response>>().mockImplementation(async () => reply('답변'))
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) =>
    url === '/api/chef/chat' ? chat(options) : Response.json({ status: 'ok' }))
  render(<Screens />)
  const body = (call: number) => JSON.parse(String(chat.mock.calls[call][0].body))
  return { user: userEvent.setup(), chat, body }
}

it('기능 카드 3개로 각 화면에 이동한다', async () => {
  const { user, chat } = openHome()
  expect(region('주요 기능').getAllByRole('button')).toHaveLength(3)
  for (const tab of ['재료 스캔', 'AI 셰프', '입맛 프로필']) {
    await user.click(region('주요 기능').getByRole('button', { name: new RegExp(tab) }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tab)
    expect(screen.queryByRole('region', { name: '주요 기능' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '홈' }))
  }
  expect(chat).not.toHaveBeenCalled()
})

it('아이디어를 누르면 채팅으로 이동해 질문을 한 번만 보내고 바꾼 프로필을 적용한다', async () => {
  const { user, chat, body } = openHome()
  const ideas = () => region('오늘의 냉털 아이디어').getAllByRole('button')
  expect(ideas()).toHaveLength(2)
  await user.click(ideas()[0])
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AI 셰프')
  await screen.findByText('답변')
  expect(body(0).messages).toEqual([{ role: 'user', text: expect.stringContaining('남은 채소') }])
  expect(body(0).profile.servings).toBe(1)

  await user.click(screen.getByRole('button', { name: '홈' }))
  await user.click(screen.getByRole('button', { name: '주말 홈쿡' }))
  await user.click(screen.getByRole('button', { name: 'AI 셰프' }))
  expect(chat).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('button', { name: '홈' }))
  await user.click(ideas()[0])
  await waitFor(() => expect(screen.getAllByText('답변')).toHaveLength(2))
  expect(chat).toHaveBeenCalledTimes(2)
  expect(body(1).profile).toMatchObject({ servings: 2, spiceLevel: '순한맛' })
})

it('답변을 기다리는 중에 고른 아이디어는 입력창에 남긴다', async () => {
  const { user, chat } = openHome()
  let finish!: (response: Response) => void
  chat.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await user.click(region('오늘의 냉털 아이디어').getAllByRole('button')[0])
  await user.click(screen.getByRole('button', { name: '홈' }))
  await user.click(region('오늘의 냉털 아이디어').getAllByRole('button')[1])
  expect(chat).toHaveBeenCalledTimes(1)
  expect(screen.getByLabelText('질문')).toHaveValue('집에 흔히 있는 재료로 만드는 만능 양념 비율을 알려줘.')
  finish(reply('첫 답변'))
  expect(await screen.findByText('첫 답변')).toBeVisible()
})

it('아이디어를 물을 때는 선택했던 레시피를 보내지 않는다', async () => {
  function Harness() {
    const [recipe, setRecipe] = useState<Recipe | null>(recommendation.recipes[0])
    const [idea, setIdea] = useState<{ question: string } | null>(null)
    return <ProfileProvider value={useProfileState()}>
      <button onClick={() => setIdea({ question: '새 질문' })}>아이디어</button>
      <ChatPage active recipe={recipe} onClearRecipe={() => setRecipe(null)} idea={idea} />
    </ProfileProvider>
  }
  const api = vi.fn<typeof fetch>().mockImplementation(async () => reply('답변'))
  vi.stubGlobal('fetch', api)
  render(<Harness />)
  await userEvent.click(screen.getByRole('button', { name: '아이디어' }))
  await screen.findByText('답변')
  expect(JSON.parse(String(api.mock.calls[0][1]?.body))).not.toHaveProperty('recipeContext')
  expect(screen.queryByRole('group', { name: '질문 중인 요리' })).not.toBeInTheDocument()
})
