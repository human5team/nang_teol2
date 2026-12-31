import { useEffect, useRef, useState } from 'react'
import { ScanLine } from 'lucide-react'
import { useProfile } from '../../hooks/useProfile'
import type { PreparedImage } from '../../services/imageProcessing'
import { Button, ErrorBanner, LoadingIndicator } from '../common/Controls'

export default function IngredientRecognition({ photo }: { photo: PreparedImage }) {
  const { activeProfile, needsSelection } = useProfile()
  const current = useRef<AbortController | null>(null)
  const [items, setItems] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    setItems([])
    setError('')
    setBusy(false)
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [photo, activeProfile])

  useEffect(() => {
    if (!wait) return
    const timer = window.setTimeout(() => setWait(wait - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  async function recognize() {
    if (current.current || needsSelection || wait) return
    const controller = new AbortController()
    current.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 55000)
    setBusy(true)
    setError('')
    try {
      const { imageBase64, mimeType } = photo
      const response = await fetch('/api/scan/ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64, mimeType, profile: activeProfile }),
        signal: controller.signal,
      })
      const data = await response.json()
      if (controller !== current.current) return
      if (!response.ok) {
        if (response.status === 429) setWait(Number(response.headers.get('Retry-After')) || 60)
        setError(typeof data?.error?.message === 'string' ? data.error.message : '사진 분석에 실패했습니다.')
        return
      }
      const names: unknown = data?.recognizedIngredients
      if (!Array.isArray(names) || !names.length || names.length > 30 ||
          !names.every(name => typeof name === 'string' && name.trim())) {
        setError('재료 목록을 확인할 수 없습니다. 다시 시도해 주세요.')
        return
      }
      setItems(names)
    } catch {
      if (current.current === controller) {
        setError(controller.signal.aborted ? '분석 시간이 초과되었습니다.' : '서버 연결을 확인해 주세요.')
      }
    } finally {
      window.clearTimeout(timeout)
      if (current.current === controller) {
        current.current = null
        setBusy(false)
      }
    }
  }

  return <section className="grid gap-3" aria-label="식재료 인식">
    <p className="text-sm text-muted">
      인식을 요청하면 사진을 서버와 Gemini에 전송합니다. 앱 서버는 사진을 저장하지 않습니다.
    </p>
    {error && <ErrorBanner>{error}</ErrorBanner>}
    <Button variant="primary" disabled={busy || needsSelection || wait > 0} onClick={recognize}>
      {busy ? <LoadingIndicator label="식재료를 찾고 있어요" /> : <>
        <ScanLine size={19} aria-hidden />
        {wait ? wait + '초 후 다시 시도' : error ? '다시 시도' : items.length ? '다시 인식하기' : '식재료 인식하기'}
      </>}
    </Button>
    {items.length > 0 && <div aria-live="polite">
      <h2 className="font-bold">인식한 재료 {items.length}개</h2>
      <ul className="my-3 flex flex-wrap gap-2">
        {items.map(item => <li key={item} className="rounded-control bg-cream px-3 py-2">{item}</li>)}
      </ul>
      <p className="text-sm text-muted">제외 식품도 사진에 보이면 표시합니다. 실제 재료와 비교해 주세요.</p>
    </div>}
  </section>
}
