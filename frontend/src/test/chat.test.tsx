import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import App from '../App'
import RichText from '../components/chat/RichText'
import { persistMessages, restoreMessages } from '../services/chatStorage'

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const input = () => screen.getByLabelText('질문')
const log = () => screen.getByRole('log')
const reply = (text: string) => Response.json({ reply: text })

async function openChat() {
  const user = userEvent.setup()
  const chat = vi.fn<(options: RequestInit) => Promise<Response>>()
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) =>
    url === '/api/chef/chat' ? chat(options) : Response.json({ status: 'ok' }))
  render(<App />)
  await user.click(button('AI 셰프'))
  const body = (call: number) => JSON.parse(String(chat.mock.calls[call][0].body))
  return { user, chat, body }
}

it('Enter로 전송하고 이어지는 질문에 이전 대화와 프로필을 보낸다', async () => {
  const { user, chat, body } = await openChat()
  chat.mockResolvedValueOnce(reply('## 양념\n- 간장 1큰술')).mockResolvedValueOnce(reply('두 번째 답변'))
  expect(button('보내기')).toBeDisabled()
  await user.type(input(), '   {Enter}')
  expect(chat).not.toHaveBeenCalled()
  await user.clear(input())
  await user.type(input(), '첫 줄{Shift>}{Enter}{/Shift}둘째 줄{Enter}')
  expect(await screen.findByRole('heading', { name: '양념' })).toBeVisible()
  expect(input()).toHaveValue('')
  await user.type(input(), '다음 질문')
  await user.click(button('보내기'))
  await screen.findByText('두 번째 답변')
  expect(body(1)).toEqual({
    profile: expect.objectContaining({ id: 'profile-solo', spiceLevel: '매운맛' }),
    messages: [
      { role: 'user', text: '첫 줄\n둘째 줄' },
      { role: 'assistant', text: '## 양념\n- 간장 1큰술' },
      { role: 'user', text: '다음 질문' },
    ],
  })
})

it('한글 조합 중 Enter와 응답 대기 중 중복 전송을 막는다', async () => {
  const { user, chat } = await openChat()
  let finish!: (response: Response) => void
  chat.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await user.type(input(), '두부')
  fireEvent.keyDown(input(), { key: 'Enter', isComposing: true })
  expect(chat).not.toHaveBeenCalled()
  fireEvent.keyDown(input(), { key: 'Enter' })
  fireEvent.keyDown(input(), { key: 'Enter' })
  expect(screen.getByText(/답변을 준비/)).toBeVisible()
  await user.type(input(), '또{Enter}')
  expect(chat).toHaveBeenCalledTimes(1)
  finish(reply('완료'))
  expect(await screen.findByText('완료')).toBeVisible()
})

it('실패하면 질문을 입력창에 되돌리고 재시도해도 중복하지 않는다', async () => {
  const { user, chat, body } = await openChat()
  chat.mockResolvedValueOnce(Response.json({ error: { message: '서버의 AI 설정이 필요합니다.' } }, { status: 500 }))
    .mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ reply: ' ' }))
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(reply('성공'))
  await user.type(input(), '두부 요리{Enter}')
  for (const message of ['AI 설정', 'HTTP 502', '답변을 확인할 수 없습니다', '서버 연결']) {
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message))
    expect(input()).toHaveValue('두부 요리')
    await user.click(button('보내기'))
  }
  await screen.findByText('성공')
  expect(body(4).messages).toEqual([{ role: 'user', text: '두부 요리' }])
  expect(screen.getAllByText('두부 요리')).toHaveLength(1)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('호출 제한이 끝날 때까지 전송을 막는다', async () => {
  const { user, chat } = await openChat()
  chat.mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '1' } }))
  await user.type(input(), '질문{Enter}')
  expect(await screen.findByRole('button', { name: '1초 후' })).toBeDisabled()
  await user.type(input(), '{Enter}')
  expect(chat).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(button('보내기')).toBeEnabled(), { timeout: 2500 })
})

it('프로필을 바꾸면 이전 요청을 취소하고 새 프로필로 다시 보낸다', async () => {
  const { user, chat, body } = await openChat()
  let finish!: (response: Response) => void
  chat.mockReturnValueOnce(new Promise(resolve => { finish = resolve })).mockResolvedValueOnce(reply('새 답변'))
  await user.type(input(), '질문{Enter}')
  await user.click(button('주말 홈쿡'))
  expect(chat.mock.calls[0][0].signal?.aborted).toBe(true)
  finish(reply('이전 답변'))
  expect(screen.getByRole('alert')).toHaveTextContent('프로필이 변경')
  expect(input()).toHaveValue('질문')
  await user.click(button('보내기'))
  await screen.findByText('새 답변')
  expect(body(1).profile).toMatchObject({ servings: 2, spiceLevel: '순한맛' })
  expect(log()).not.toHaveTextContent('이전 답변')
})

it('최근 14개만 보내고 다른 탭에 다녀와도 대화를 유지한다', async () => {
  const { user, chat, body } = await openChat()
  chat.mockImplementation(async () => reply('답변'))
  for (let i = 1; i <= 8; i++) {
    await user.type(input(), `질문${i}{Enter}`)
    await waitFor(() => expect(screen.getAllByText('답변')).toHaveLength(i))
  }
  expect(body(7).messages).toHaveLength(14)
  expect(body(7).messages.at(-1)).toEqual({ role: 'user', text: '질문8' })
  await user.click(button('홈'))
  expect(screen.queryByRole('log')).not.toBeInTheDocument()
  await user.click(button('AI 셰프'))
  expect(screen.getByText('질문1')).toBeVisible()
})

it('서식만 변환하고 HTML은 글자로 표시한다', () => {
  const { container } = render(<RichText text={
    '## 제목\n**굵게** <img src=x onerror=alert(1)>\n- 하나\n- 둘\n1. 첫째\n설명\n2. 둘째\n2 * 3 * 4'} />)
  expect(screen.getByRole('heading')).toHaveTextContent('제목')
  expect(container.querySelector('strong')).toHaveTextContent('굵게')
  expect(container.querySelector('img')).toBeNull()
  expect(container).toHaveTextContent('<img src=x onerror=alert(1)>')
  expect(container.querySelectorAll('ul li')).toHaveLength(2)
  expect(container.querySelectorAll('ol')[1]).toHaveAttribute('start', '2')
  expect(container).toHaveTextContent('2 * 3 * 4')
})

const KEY = 'fridgechef_chat_messages_v1'
const stored = (id: string, role = 'user', text = id) =>
  ({ id, role, text, createdAt: '2026-12-31T00:00:00.000Z' })

it('대화를 저장하고 새로고침 뒤에도 이어서 질문한다', async () => {
  const { user, chat } = await openChat()
  chat.mockResolvedValueOnce(reply('저장할 답변'))
  await user.type(input(), '첫 질문{Enter}')
  await screen.findByText('저장할 답변')
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([
    { id: expect.any(String), role: 'user', text: '첫 질문', createdAt: expect.any(String), profileName: '자취생 모드' },
    { id: expect.any(String), role: 'assistant', text: '저장할 답변', createdAt: expect.any(String), profileName: '자취생 모드' },
  ])
  cleanup()
  const next = await openChat()
  expect(screen.getByText('저장할 답변')).toBeVisible()
  expect(screen.getByText('자취생 모드 기준')).toBeVisible()
  next.chat.mockResolvedValueOnce(reply('이어진 답변'))
  await next.user.type(input(), '둘째 질문{Enter}')
  await screen.findByText('이어진 답변')
  expect(next.body(0).messages).toEqual([
    { role: 'user', text: '첫 질문' }, { role: 'assistant', text: '저장할 답변' }, { role: 'user', text: '둘째 질문' },
  ])
})

it('실패한 질문은 저장하지 않는다', async () => {
  const { user, chat } = await openChat()
  chat.mockResolvedValueOnce(new Response(null, { status: 502 }))
  await user.type(input(), '질문{Enter}')
  await screen.findByRole('alert')
  expect(localStorage.getItem(KEY)).toBeNull()
})

it('최근 40개만 보관하고 손상된 항목은 건너뛴다', () => {
  const all = Array.from({ length: 42 }, (_, i) => stored(`m${i}`, i % 2 ? 'assistant' : 'user'))
  persistMessages(all as Parameters<typeof persistMessages>[0])
  expect(restoreMessages().map(m => m.id)).toEqual(all.slice(-40).map(m => m.id))
  localStorage.setItem(KEY, JSON.stringify([null, stored('a'), stored('a'), stored('b', 'system'),
    stored('c', 'user', ' '), stored('d', 'assistant', '가'.repeat(8001)), stored('e', 'assistant')]))
  expect(restoreMessages().map(m => m.id)).toEqual(['a', 'e'])
  for (const broken of ['{', '{}', 'null']) {
    localStorage.setItem(KEY, broken)
    expect(restoreMessages()).toEqual([])
  }
})

it('저장할 수 없으면 알리고 대화는 계속한다', async () => {
  const { user, chat } = await openChat()
  const save = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  chat.mockResolvedValueOnce(reply('답변'))
  await user.type(input(), '질문{Enter}')
  expect(await screen.findByText('답변')).toBeVisible()
  expect(screen.getByRole('alert')).toHaveTextContent('새로고침하면')
  save.mockRestore()
})

it('추천 질문을 바로 보내고 쓰던 글은 유지한다', async () => {
  const { user, chat, body } = await openChat()
  const suggestions = () => within(screen.getByRole('group', { name: '추천 질문' })).getAllByRole('button')
  expect(suggestions()).toHaveLength(5)
  const first = suggestions()[0].textContent
  chat.mockResolvedValueOnce(reply('답변')).mockResolvedValueOnce(new Response(null, { status: 502 }))
  await user.click(suggestions()[0])
  await screen.findByText('답변')
  expect(body(0).messages).toEqual([{ role: 'user', text: first }])
  expect(suggestions()).toHaveLength(3)
  await user.type(input(), '쓰던 글')
  await user.click(suggestions()[1])
  expect(await screen.findByRole('alert')).toHaveTextContent('HTTP 502')
  expect(input()).toHaveValue('쓰던 글')
  expect(suggestions()[1]).toBeEnabled()
})

it('확인한 뒤에만 대화를 지우고 첫 화면으로 돌아간다', async () => {
  const { user, chat, body } = await openChat()
  expect(screen.queryByRole('button', { name: '대화 지우기' })).not.toBeInTheDocument()
  let finish!: (response: Response) => void
  chat.mockResolvedValueOnce(reply('첫 답변'))
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve })).mockResolvedValueOnce(reply('새 답변'))
  await user.type(input(), '첫 질문{Enter}')
  await screen.findByText('첫 답변')
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  vi.stubGlobal('confirm', confirm)
  await user.click(button('대화 지우기'))
  expect(screen.getByText('첫 답변')).toBeVisible()
  await user.type(input(), '둘째 질문{Enter}')
  expect(button('대화 지우기')).toBeDisabled()
  finish(reply('둘째 답변'))
  await screen.findByText('둘째 답변')
  await user.type(input(), '쓰던 글')
  await user.click(button('대화 지우기'))
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('첫 답변')).not.toBeInTheDocument()
  expect(screen.getByText('무엇을 요리할지 물어보세요')).toBeVisible()
  expect(localStorage.getItem(KEY)).toBeNull()
  expect(input()).toHaveValue('쓰던 글')
  expect(input()).toHaveFocus()
  await user.type(input(), '{Enter}')
  await screen.findByText('새 답변')
  expect(body(2).messages).toEqual([{ role: 'user', text: '쓰던 글' }])
})
