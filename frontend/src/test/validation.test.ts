import { expect, it } from 'vitest'
import { cleanList } from '../types/profile'
import { isRecommendation } from '../types/recipe'
import { recommendation } from './fixture'

it('재료 30개와 이름 40자까지 허용한다', () => {
  const items = Array.from({ length: 30 }, (_, i) => String(i))
  items[0] = '가'.repeat(40)
  expect(cleanList(items)).toEqual(items)
  expect(() => cleanList([...items, '두부'])).toThrow(/30개/)
})

it.each([' ', '가'.repeat(41), ' 두부 '])('잘못된 재료 입력을 거부한다: %s', input => {
  expect(() => cleanList(['두부', input])).toThrow()
})

it('OpenAPI 추천 예시를 허용하고 중복 ID와 누락된 조리 단계를 거부한다', () => {
  expect(isRecommendation(recommendation)).toBe(true)
  const [first, second, third] = recommendation.recipes
  expect(isRecommendation({ ...recommendation, recipes: [first, first, third] })).toBe(false)
  expect(isRecommendation({ ...recommendation, recipes: [first, second, { ...third, steps: [] }] })).toBe(false)
})
