import { act, renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { useProfileState } from '../hooks/useProfile'
import { restoreProfiles } from '../services/profileStorage'

it('초기 프로필은 알레르기와 비선호 식품을 미선택 상태로 둔다', () => {
  const { activeProfile } = renderHook(useProfileState).result.current
  expect(activeProfile).toMatchObject({ id: 'profile-solo', allergies: null, dislikes: null })
})

it('저장한 프로필의 제외 조건과 활성 상태를 복원하고 마지막 프로필은 유지한다', () => {
  const { result } = renderHook(useProfileState)
  const profile = { ...result.current.activeProfile, id: 'custom', allergies: ['우유'], dislikes: ['오이'] }
  act(() => result.current.save(profile))
  expect(restoreProfiles().activeId).toBe(profile.id)
  expect(restoreProfiles().profiles).toContainEqual(profile)
  act(() => result.current.remove())
  act(() => result.current.remove())
  const last = result.current.activeProfile
  act(() => result.current.remove())
  expect(restoreProfiles().profiles).toEqual([last])
})

it('저장 데이터가 손상되면 다시 선택하도록 안내한다', () => {
  localStorage.setItem('fridgechef_profiles_v1', '{')
  const state = restoreProfiles()
  expect(state.needsSelection).toBe(true)
  expect(state.warning).not.toBe('')
})
