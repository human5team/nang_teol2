import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import ProfileSummaryBar from '../components/profile/ProfileSummaryBar'
import IngredientRecognition from '../components/scan/IngredientRecognition'
import { ProfileProvider, useProfileState } from '../hooks/useProfile'
import { recommendation } from './fixture'

function ScanHarness() {
  const state = useProfileState()
  return <ProfileProvider value={state}>
    <ProfileSummaryBar />
    <IngredientRecognition photo={{ imageBase64: 'YWJj', mimeType: 'image/jpeg', width: 1, height: 1, bytes: 3 }} />
  </ProfileProvider>
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })

async function recognize() {
  const user = userEvent.setup()
  const api = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ recognizedIngredients: ['두부', '대파'] }))
  vi.stubGlobal('fetch', api)
  render(<ScanHarness />)
  await user.click(button('식재료 인식하기'))
  await screen.findByRole('button', { name: '두부 삭제' })
  expect(api.mock.calls[0][0]).toBe('/api/scan/ingredients')
  return { user, api }
}

it('빈 목록과 중복 입력을 차단하고 편집한 재료와 프로필만 전송한다', async () => {
  const { user, api } = await recognize()
  await user.click(button('두부 삭제'))
  await user.click(button('대파 삭제'))
  expect(button(/이 재료로/)).toBeDisabled()
  const input = screen.getByLabelText('재료 직접 입력')
  await user.type(input, ' 달걀 {Enter}달걀{Enter}')
  expect(screen.getByRole('alert')).toHaveTextContent('이미 선택')
  expect(button(/이 재료로/)).toBeDisabled()
  await user.clear(input)
  await user.type(input, '양파')
  await user.click(button('추가'))
  await user.click(button('주말 홈쿡'))
  expect(screen.getByText(/프로필이 변경/)).toBeVisible()
  api.mockResolvedValueOnce(Response.json({ error: { message: '재료 부족' } }, { status: 422 }))
  await user.click(button(/이 재료로/))
  expect(await screen.findByRole('alert')).toHaveTextContent('재료 부족')
  expect(button('달걀 삭제')).toBeEnabled()
  expect(api).toHaveBeenCalledTimes(2)
  const [url, options] = api.mock.calls[1]
  expect(url).toBe('/api/scan')
  expect(options?.method).toBe('POST')
  expect(JSON.parse(String(options?.body))).toEqual({
    ingredientsOverride: ['달걀', '양파'],
    profile: expect.objectContaining({ servings: 2, spiceLevel: '순한맛' }),
  })
})

it('레시피별 진행 상태를 유지하고 초기화와 재추천을 구분한다', async () => {
  const { user, api } = await recognize()
  api.mockImplementation(async () => Response.json(recommendation))
  await user.click(button(/이 재료로/))
  const boxes = () => screen.getAllByRole('checkbox')
  await screen.findByRole('progressbar')
  for (const box of boxes()) await user.click(box)
  expect(screen.getByText(/조리 완료/)).toBeVisible()
  const [first, second] = recommendation.recipes
  await user.click(button(new RegExp(second.title)))
  expect(boxes()[0]).not.toBeChecked()
  await user.click(boxes()[0])
  await user.click(button('체크 초기화'))
  expect(screen.getByRole('progressbar')).toHaveValue(0)
  await user.click(button(new RegExp(first.title)))
  expect(screen.getByRole('progressbar')).toHaveValue(first.steps.length)
  await user.click(button(/다시 추천받기/))
  await waitFor(() => expect(screen.getByRole('progressbar')).toHaveValue(0))
  expect(boxes()[0]).not.toBeChecked()
})

it('불완전한 추천을 표시하지 않고 같은 재료로 재시도한다', async () => {
  const { user, api } = await recognize()
  api.mockResolvedValueOnce(Response.json({ ...recommendation, recipes: [] }))
    .mockResolvedValueOnce(Response.json(recommendation))
  await user.click(button(/이 재료로/))
  expect(await screen.findByRole('alert')).toHaveTextContent('추천 요리 3종')
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
  await user.click(button(/이 재료로/))
  expect(await screen.findByRole('article')).toBeVisible()
  expect(api.mock.calls[1][1]?.body).toBe(api.mock.calls[2][1]?.body)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('빈 오류 응답에서도 HTTP 상태를 표시하고 재시도를 허용한다', async () => {
  const { user, api } = await recognize()
  api.mockResolvedValueOnce(new Response(null, { status: 502 }))
  await user.click(button(/이 재료로/))
  expect(await screen.findByRole('alert')).toHaveTextContent('HTTP 502')
  expect(button(/이 재료로/)).toBeEnabled()
})

it('네트워크 오류가 발생해도 선택한 재료를 유지한다', async () => {
  const { user, api } = await recognize()
  api.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await user.click(button(/이 재료로/))
  expect(await screen.findByRole('alert')).toHaveTextContent('서버 연결')
  expect(button('두부 삭제')).toBeEnabled()
})

it('호출 제한이 끝나면 재추천 버튼을 다시 활성화한다', async () => {
  const { user, api } = await recognize()
  api.mockResolvedValueOnce(new Response('busy', { status: 429, headers: { 'Retry-After': '1' } }))
  await user.click(button(/이 재료로/))
  expect(await screen.findByRole('alert')).toHaveTextContent('요청이 많습니다')
  await waitFor(() => expect(button(/이 재료로/)).toBeEnabled(), { timeout: 2500 })
})

it('프로필 전환 시 이전 요청을 취소하고 늦게 도착한 결과를 무시한다', async () => {
  const { user, api } = await recognize()
  let finish!: (response: Response) => void
  api.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await user.click(button(/이 재료로/))
  await user.click(button('주말 홈쿡'))
  expect(api.mock.calls[1][1]?.signal?.aborted).toBe(true)
  finish(Response.json(recommendation))
  await user.click(button('자취생 모드'))
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
})
