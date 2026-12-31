import { useEffect, useRef, useState } from 'react'
import { ScanLine, X, Plus } from 'lucide-react'
import { cleanList } from '../../types/profile'
import { useProfile } from '../../hooks/useProfile'
import type { PreparedImage } from '../../services/imageProcessing'
import { Button, ErrorBanner, LoadingIndicator, TextInput } from '../common/Controls'

interface RecipePreview {
  id: string
  title: string
  summary: string
  cookTime: string
  difficulty: string
  applianceUsed: string
}

interface Recommendation {
  overview: string
  allergyCheckNote: string
  recipes: RecipePreview[]
}

function isRecommendation(value: unknown): value is Recommendation {
  if (!value || typeof value !== 'object') return false
  const data = value as Record<string, unknown>
  return typeof data.overview === 'string' && typeof data.allergyCheckNote === 'string'
    && Array.isArray(data.recipes) && data.recipes.length === 3
    && data.recipes.every(recipe => recipe &&
      ['id', 'title', 'summary', 'cookTime', 'difficulty', 'applianceUsed']
        .every(key => typeof recipe[key] === 'string' && recipe[key].trim()))
}

export default function IngredientRecognition({ photo }: { photo: PreparedImage }) {
  const { activeProfile, needsSelection } = useProfile()
  const current = useRef<AbortController | null>(null)
  const [items, setItems] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'photo' | 'recipe' | null>(null)
  const [draft, setDraft] = useState('')
  const [inputError, setInputError] = useState('')
  const [profileSnapshot, setProfileSnapshot] = useState('')
  const [result, setResult] = useState<Recommendation | null>(null)
  const [resultItems, setResultItems] = useState<string[]>([])
  const profileKey = JSON.stringify(activeProfile)
  const changed = profileSnapshot !== profileKey
  const outdated = changed || JSON.stringify(items) !== JSON.stringify(resultItems)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    setError('')
    setBusy(null)
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [photo, profileKey, items])

  function addItem() {
    try {
      setItems(cleanList([...items, draft]))
      setDraft('')
      setInputError('')
    } catch (err) {
      setInputError((err as Error).message)
    }
  }

  useEffect(() => {
    if (!wait) return
    const timer = window.setTimeout(() => setWait(wait - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  async function requestScan(mode: 'photo' | 'recipe') {
    if (current.current || needsSelection || wait) return
    const recipe = mode === 'recipe'
    if (recipe && (!items.length || draft.trim())) return
    const controller = new AbortController()
    current.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 55000)
    setBusy(mode)
    setError('')
    try {
      const { imageBase64, mimeType } = photo
      const payload = recipe ? { ingredientsOverride: items } : { imageBase64, mimeType }
      const response = await fetch(recipe ? '/api/scan' : '/api/scan/ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, profile: activeProfile }),
        signal: controller.signal,
      })
      const data = await response.json()
      if (controller !== current.current) return
      if (!response.ok) {
        if (response.status === 429) setWait(Number(response.headers.get('Retry-After')) || 60)
        setError(typeof data?.error?.message === 'string' ? data.error.message : '요청에 실패했습니다.')
        return
      }
      if (recipe) {
        if (!isRecommendation(data)) {
          setError('추천 요리 3종을 확인할 수 없습니다. 다시 시도해 주세요.')
          return
        }
        setResult(data)
        setResultItems(items)
        setProfileSnapshot(profileKey)
        return
      }
      const names: unknown = data?.recognizedIngredients
      if (!Array.isArray(names) || !names.length || names.length > 30 ||
          !names.every(name => typeof name === 'string' && name.trim())) {
        setError('재료 목록을 확인할 수 없습니다. 다시 시도해 주세요.')
        return
      }
      setItems(cleanList(names))
      setProfileSnapshot(profileKey)
      setDraft('')
      setInputError('')
      setResult(null)
    } catch {
      if (current.current === controller) {
        setError(controller.signal.aborted ? '분석 시간이 초과되었습니다.' : '서버 연결을 확인해 주세요.')
      }
    } finally {
      window.clearTimeout(timeout)
      if (current.current === controller) {
        current.current = null
        setBusy(null)
      }
    }
  }

  return <section className="grid gap-3" aria-label="식재료 인식">
    <p className="text-sm text-muted">
      인식을 요청하면 사진을 서버와 Gemini에 전송합니다. 앱 서버는 사진을 저장하지 않습니다.
    </p>
    <Button variant={profileSnapshot ? 'secondary' : 'primary'}
      disabled={!!busy || needsSelection || wait > 0} onClick={() => requestScan('photo')}>
      {busy === 'photo' ? <LoadingIndicator label="식재료를 찾고 있어요" /> : <>
        <ScanLine size={19} aria-hidden />
        {wait ? wait + '초 후 다시 시도' : profileSnapshot ? '다시 인식하기' : error ? '다시 시도' : '식재료 인식하기'}
      </>}
    </Button>
    {profileSnapshot && <div className="grid min-w-0 gap-3 pt-2">
      <h2 className="font-bold" aria-live="polite">선택한 재료 {items.length}개 / 30개</h2>
      <p className="text-sm text-muted">재료를 누르면 목록에서 빠집니다. 사진을 다시 인식하면 수정한 목록을 교체합니다.</p>
      <div className="flex flex-wrap gap-2">
        {items.map(item => <Button key={item} aria-label={item + ' 삭제'} disabled={busy === 'photo'}
          onClick={() => {
            setItems(items.filter(name => name !== item))
            setInputError('')
          }}>
          <span className="min-w-0">{item}</span><X size={16} aria-hidden />
        </Button>)}
      </div>
      <form className="flex gap-2" onSubmit={event => {
        event.preventDefault()
        addItem()
      }}>
        <TextInput aria-label="재료 직접 입력" placeholder="빠진 재료를 입력하세요"
          disabled={busy === 'photo'} value={draft}
          onChange={event => { setDraft(event.target.value); setInputError('') }}
          onKeyDown={event => {
            if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault()
          }} />
        <Button type="submit" disabled={busy === 'photo' || !draft.trim()}>
          <Plus size={17} aria-hidden />추가
        </Button>
      </form>
      {inputError && <ErrorBanner>{inputError}</ErrorBanner>}
      {changed && <p role="status" className="rounded-control bg-cream p-3 font-semibold text-action">
        프로필이 변경됐습니다. {activeProfile.name} 조건으로 다시 추천받으세요.
      </p>}
      <p className="text-sm text-muted">
        {draft.trim() ? '입력한 재료를 추가하거나 지워 주세요.' : !items.length ? '재료를 한 개 이상 추가해 주세요.'
          : '사진은 다시 보내지 않습니다. 재료와 조리 조건, 메모를 Gemini에 전달합니다.'}
      </p>
      <Button variant="primary" onClick={() => requestScan('recipe')}
        disabled={!!busy || needsSelection || !!wait || !items.length || !!draft.trim()}>
        {busy === 'recipe' ? <LoadingIndicator label="맞춤 요리 3가지를 찾고 있어요" />
          : result || changed ? '이 재료로 다시 추천받기' : '이 재료로 추천받기'}
      </Button>
    </div>}
    {error && <ErrorBanner>{error}</ErrorBanner>}
    {result && (outdated
      ? <p className="text-sm text-muted">이전 추천은 현재 조건과 달라 숨겼습니다.</p>
      : <section className="grid gap-3" aria-live="polite">
        <h2 className="text-xl font-bold">맞춤 요리 3가지</h2>
        <p>{result.overview}</p>
        <p role="note" className="text-sm text-action">{result.allergyCheckNote}</p>
        <div className="grid gap-3 md:grid-cols-3">
          {result.recipes.map(recipe => <article className="rounded-control bg-cream p-4" key={recipe.id}>
            <h3 className="font-bold">{recipe.title}</h3>
            <p className="my-2 text-sm text-muted">{recipe.cookTime} · {recipe.difficulty} · {recipe.applianceUsed}</p>
            <p>{recipe.summary}</p>
          </article>)}
        </div>
      </section>)}
  </section>
}
