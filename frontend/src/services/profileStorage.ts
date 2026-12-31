import { blankProfile, cleanList, validateProfile, type TasteProfile } from '../types/profile'

const PROFILES = 'fridgechef_profiles_v1'
const ACTIVE = 'fridgechef_active_profile_v1'
const WELCOME = 'fridgechef_welcome_v1'

export interface ProfileState {
  profiles: TasteProfile[]
  activeId: string
  welcome: boolean
  warning: string
  needsSelection: boolean
}

function initial(): ProfileState {
  return {
    profiles: [
      { ...blankProfile('profile-solo'), name: '자취생 모드', spiceLevel: '매운맛',
        appliances: ['에어프라이어', '전자레인지'] },
      { ...blankProfile('profile-weekend'), name: '주말 홈쿡', servings: 2,
        spiceLevel: '순한맛', appliances: ['가스레인지', '오븐'] },
    ],
    activeId: 'profile-solo', welcome: true, warning: '', needsSelection: false,
  }
}

export function restoreProfiles(): ProfileState {
  const base = initial()
  try {
    const raw = localStorage.getItem(PROFILES)
    base.welcome = !localStorage.getItem(WELCOME)
    if (raw === null) return base
    const entries: unknown = JSON.parse(raw)
    if (!Array.isArray(entries)) throw new Error()
    const profiles: TasteProfile[] = []
    let warning = ''
    for (const entry of entries) {
      try {
        // 기존 통합 목록은 확인 전까지 더 엄격한 제외 규칙으로 유지한다.
        if (entry && 'allergiesAndDislikes' in entry) {
          const old = cleanList(entry.allergiesAndDislikes)
          const combined = [...new Set([...(entry.allergies ?? []), ...old])]
          entry.allergies = combined.length ? combined : entry.allergies ?? null
          entry.dislikes ??= null
          warning = '이전 제외 항목을 임시로 알레르기 목록에 보관했습니다. 분류를 확인해 주세요.'
        }
        const profile = validateProfile(entry)
        if (profiles.some(p => p.id === profile.id)) throw new Error()
        profiles.push(profile)
      } catch {
        warning = '일부 프로필을 복원하지 못했습니다. 제외 식품을 확인해 주세요.'
      }
    }
    if (!profiles.length) throw new Error()
    const id = localStorage.getItem(ACTIVE)
    const active = profiles.find(p => p.id === id)
    return { profiles, activeId: active?.id ?? profiles[0].id, needsSelection: !active,
      welcome: false, warning }
  } catch {
    return { ...base, needsSelection: true,
      warning: '저장된 설정을 읽지 못했습니다. 프로필을 다시 확인해 주세요.' }
  }
}

export function persistProfiles(state: ProfileState): ProfileState {
  try {
    localStorage.setItem(PROFILES, JSON.stringify(state.profiles))
    localStorage.setItem(ACTIVE, state.activeId)
    localStorage.setItem(WELCOME, 'done')
    return { ...state, warning: '' }
  } catch {
    return { ...state, warning: '저장소를 사용할 수 없어 현재 탭에서만 변경을 유지합니다.' }
  }
}
