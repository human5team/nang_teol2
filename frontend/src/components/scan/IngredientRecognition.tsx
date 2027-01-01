import { useEffect, useRef, useState } from 'react'
import { ScanLine, X, Plus } from 'lucide-react'
import { cleanList } from '../../types/profile'
import { useProfile } from '../../hooks/useProfile'
import type { PreparedImage } from '../../services/imageProcessing'
import { scan } from '../../services/scan'
import type { Recipe, Recommendation } from '../../types/recipe'
import { Button, ErrorBanner, LoadingIndicator, TextInput } from '../common/Controls'
import RecipeDetails from './RecipeDetails'

export default function IngredientRecognition({ photo, onAskRecipe }: {
  photo: PreparedImage
  onAskRecipe?: (recipe: Recipe) => void
}) {
  const { activeProfile, needsSelection } = useProfile()
  const current = useRef<AbortController | null>(null)
  const [items, setItems] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'photo' | 'recipe' | null>(null)
  const [draft, setDraft] = useState('')
  const [inputError, setInputError] = useState('')
  const [profileSnapshot, setProfileSnapshot] = useState('')
  const [result, setResult] = useState<Recommendation | null>(null)
  const [revision, setRevision] = useState(0)
  const resultsHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const heading = resultsHeading.current
    if (heading && !heading.closest('[hidden]') && heading.getBoundingClientRect().top > window.innerHeight / 2) {
      heading.scrollIntoView({ block: 'start' })
    }
  }, [revision])
  const [resultItems, setResultItems] = useState<string[]>([])
  const profileKey = JSON.stringify(activeProfile)
  const changed = profileSnapshot !== profileKey
  const outdated = changed || JSON.stringify(items) !== JSON.stringify(resultItems)
  const [wait, setWait] = useState(0)
  const retryAt = useRef(0)
  const waiting = wait > 0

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
    if (!waiting) return
    const update = () => setWait(Math.max(0, Math.ceil((retryAt.current - Date.now()) / 1000)))
    const timer = window.setInterval(update, 1000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [waiting])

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
      const response = await scan(recipe ? items : photo, activeProfile, controller.signal)
      if (controller !== current.current) return
      if (response.kind === 'error') {
        const delay = response.retryAfter ?? 0
        retryAt.current = Date.now() + delay * 1000
        setWait(delay)
        setError(response.message)
        return
      }
      setProfileSnapshot(profileKey)
      if (response.kind === 'recipes') {
        setRevision(previous => previous + 1)
        setResult(response.recommendation)
        setResultItems(items)
        return
      }
      setItems(response.items)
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
          : wait ? wait + '초 후 다시 시도' : result || changed ? '이 재료로 다시 추천받기' : '이 재료로 추천받기'}
      </Button>
    </div>}
    {error && <ErrorBanner>{error}</ErrorBanner>}
    {result && (outdated
      ? <p className="text-sm text-muted">이전 추천은 현재 조건과 달라 숨겼습니다.</p>
      : <section className="grid gap-3" aria-live="polite">
        <h2 ref={resultsHeading} className="text-xl font-bold">맞춤 요리 3가지</h2>
        <p>{result.overview}</p>
        <p role="note" className="rounded-control bg-cream p-3 text-sm text-action">{result.allergyCheckNote}</p>
        <RecipeDetails key={revision} recipes={result.recipes} onAskRecipe={onAskRecipe} />
      </section>)}
  </section>
}
