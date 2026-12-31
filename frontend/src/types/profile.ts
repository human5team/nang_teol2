export const spiceLevels = ['순한맛', '보통맛', '매운맛', '아주 매운맛'] as const
export type SpiceLevel = typeof spiceLevels[number]

export interface TasteProfile {
  id: string
  name: string
  servings: number
  allergies: string[] | null
  dislikes: string[] | null
  appliances: string[]
  spiceLevel: SpiceLevel
  memo?: string
}

export function blankProfile(id: string): TasteProfile {
  return { id, name: '', servings: 1, allergies: null, dislikes: null,
    appliances: [], spiceLevel: '보통맛' }
}

function clean(value: unknown, limit: number, label: string) {
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > limit) {
    throw new Error(label + ' 항목을 1~' + limit + '자로 입력해 주세요.')
  }
  return value.trim()
}

export function cleanList(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 30) throw new Error('최대 30개까지 선택해 주세요.')
  const items = value.map(item => clean(item, 40, '직접 입력'))
  if (new Set(items).size !== items.length) throw new Error('이미 선택한 항목입니다.')
  return items
}

export function validateProfile(value: unknown): TasteProfile {
  if (!value || typeof value !== 'object') throw new Error('프로필 형식 오류')
  const p = value as Record<string, unknown>
  const { servings, spiceLevel } = p
  if (typeof servings !== 'number' || !Number.isInteger(servings) || servings < 1 || servings > 8) {
    throw new Error('인원수는 1~8명입니다.')
  }
  const level = spiceLevels.find(item => item === spiceLevel)
  if (!level) throw new Error('맵기를 선택해 주세요.')
  return {
    id: clean(p.id, 64, 'ID'), name: clean(p.name, 30, '이름'), servings,
    allergies: p.allergies === null ? null : cleanList(p.allergies),
    dislikes: p.dislikes === null ? null : cleanList(p.dislikes),
    appliances: cleanList(p.appliances), spiceLevel: level,
    ...(p.memo === undefined || (typeof p.memo === 'string' && !p.memo.trim())
      ? {} : { memo: clean(p.memo, 500, '메모') }),
  }
}
