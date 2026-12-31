import { expect, it, vi } from 'vitest'
import { scan } from '../services/scan'
import { blankProfile } from '../types/profile'

const photo = { imageBase64: 'YWJj', mimeType: 'image/jpeg', width: 1, height: 1, bytes: 3 } as const

it.each(['-1', '0.5', 'Infinity', 'invalid'])('잘못된 대기 시간 %s에 60초를 적용한다', async delay => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 429, headers: { 'Retry-After': delay } }))
  expect(await scan(photo, blankProfile('test'), new AbortController().signal))
    .toMatchObject({ kind: 'error', retryAfter: 60 })
})

it('중복 인식 결과는 연결 실패와 구분한다', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ recognizedIngredients: ['두부', ' 두부 '] }))
  expect(await scan(photo, blankProfile('test'), new AbortController().signal))
    .toMatchObject({ kind: 'error', message: expect.stringContaining('재료 목록') })
})
