import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import App from '../App'
import { recommendation } from './fixture'

vi.mock('../services/imageProcessing', () => ({
  prepareImage: vi.fn(async () => ({ imageBase64: 'YWJj', mimeType: 'image/jpeg', width: 1, height: 1, bytes: 3 })),
}))

it('실제 앱에서 사진 인식, 추천, 선택한 요리 질문, 해제와 홈 아이디어를 연결한다', async () => {
  const user = userEvent.setup()
  const requests: Record<string, unknown>[] = []
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) => {
    if (url === '/api/health') return Response.json({ status: 'ok' })
    if (url === '/api/scan/ingredients') return Response.json({ recognizedIngredients: ['두부', '대파'] })
    if (url === '/api/scan') return Response.json(recommendation)
    if (url === '/api/chef/chat') {
      requests.push(JSON.parse(String(options?.body)))
      return Response.json({ reply: `답변 ${requests.length}` })
    }
    return { ok: true, blob: async () => new Blob(['photo'], { type: 'image/jpeg' }) } as Response
  }))
  render(<App />)
  const menu = within(screen.getByRole('navigation', { name: '주요 메뉴' }))
  expect(screen.getByRole('region', { name: '오늘의 냉털 아이디어' })).toBeVisible()
  await user.click(menu.getByRole('button', { name: '재료 스캔' }))
  await user.click(screen.getByRole('button', { name: '냉장고 선반' }))
  await user.click(await screen.findByRole('button', { name: '식재료 인식하기' }))
  await user.click(await screen.findByRole('button', { name: '이 재료로 추천받기' }))
  const selected = recommendation.recipes[1]
  await user.click(await screen.findByRole('button', { name: new RegExp(selected.title) }))
  await user.click(screen.getByRole('button', { name: '이 요리 AI 셰프에 물어보기' }))
  expect(screen.getByRole('group', { name: '질문 중인 요리' })).toHaveTextContent(selected.title)
  await user.type(screen.getByLabelText('질문'), '양념을 바꾸려면?')
  await user.click(screen.getByRole('button', { name: '보내기' }))
  await screen.findByText('답변 1')
  expect(requests[0].recipeContext).toEqual(selected)
  await user.click(screen.getByRole('button', { name: '요리 선택 해제' }))
  await user.type(screen.getByLabelText('질문'), '새 질문')
  await user.click(screen.getByRole('button', { name: '보내기' }))
  await screen.findByText('답변 2')
  expect(requests[1]).not.toHaveProperty('recipeContext')
  await user.click(menu.getByRole('button', { name: '홈' }))
  await user.click(screen.getByRole('button', { name: /자투리 채소로 한 끼/ }))
  await screen.findByText('답변 3')
  expect(requests[2]).not.toHaveProperty('recipeContext')
})
