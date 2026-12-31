import { createContext, useContext, useState } from 'react'
import { restoreProfiles, persistProfiles } from '../services/profileStorage'
import { validateProfile, type TasteProfile } from '../types/profile'

export function useProfileState() {
  const [state, setState] = useState(restoreProfiles)
  const activeProfile = state.profiles.find(p => p.id === state.activeId)!
  function commit(profiles: TasteProfile[], activeId: string) {
    setState(persistProfiles({ ...state, profiles, activeId, welcome: false, needsSelection: false }))
  }
  function select(id: string) {
    if (state.profiles.some(p => p.id === id)) commit(state.profiles, id)
  }
  function save(input: TasteProfile) {
    const profile = validateProfile(input)
    const profiles = state.profiles.some(p => p.id === profile.id)
      ? state.profiles.map(p => p.id === profile.id ? profile : p)
      : [...state.profiles, profile]
    commit(profiles, profile.id)
  }
  function remove() {
    if (state.profiles.length < 2) return
    const remaining = state.profiles.filter(p => p.id !== state.activeId)
    commit(remaining, remaining[0].id)
  }
  return { ...state, activeProfile, select, save, remove }
}

const ProfileContext = createContext<ReturnType<typeof useProfileState> | null>(null)
export const ProfileProvider = ProfileContext.Provider

export function useProfile() {
  const value = useContext(ProfileContext)
  if (!value) throw new Error('ProfileProvider가 필요합니다.')
  return value
}
