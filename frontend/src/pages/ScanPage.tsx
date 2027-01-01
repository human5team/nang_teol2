import { useRef, useState, type ChangeEvent } from 'react'
import { Camera, ImagePlus, Trash2, Upload } from 'lucide-react'
import { Button, ErrorBanner, LoadingIndicator } from '../components/common/Controls'
import { prepareImage, type PreparedImage } from '../services/imageProcessing'
import IngredientRecognition from '../components/scan/IngredientRecognition'
import type { Recipe } from '../types/recipe'
import fridge from '../assets/scan/fridge.jpg'
import table from '../assets/scan/table.jpg'

const examples = [
  { name: '냉장고 선반', src: fridge },
  { name: '식탁 위 자투리 재료', src: table },
]

export default function ScanPage({ onAskRecipe }: { onAskRecipe?: (recipe: Recipe) => void }) {
  const picker = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const sequence = useRef(0)
  const [photo, setPhoto] = useState<(PreparedImage & { revision: number }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)

  function clear() {
    sequence.current++
    setPhoto(null)
    setBusy(false)
    setError('')
  }

  async function choose(source: File | string) {
    const id = ++sequence.current
    setError('')
    setBusy(true)
    try {
      let file: Blob
      if (typeof source === 'string') {
        const response = await fetch(source)
        if (!response.ok) throw new Error('예시 사진을 불러오지 못했습니다.')
        file = await response.blob()
      } else {
        file = source
      }
      if (id !== sequence.current) return
      const result = await prepareImage(file)
      if (id === sequence.current) setPhoto({ ...result, revision: id })
    } catch (err) {
      if (id === sequence.current) {
        setError(err instanceof Error ? err.message : '사진을 다시 선택해 주세요.')
      }
    } finally {
      if (id === sequence.current) setBusy(false)
    }
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) void choose(file)
  }

  return <section className="surface grid min-w-0 gap-5" aria-label="재료 사진 준비">
    <input hidden type="file" accept="image/*" ref={picker} onChange={onPick} />
    <input hidden type="file" accept="image/*" capture="environment" ref={camera} onChange={onPick} />
    <div className={`grid gap-3 rounded-panel border-2 border-dashed p-3 text-center sm:gap-4 sm:p-6
        ${dragging ? 'border-accent bg-orange-50' : 'border-line bg-cream'}`}
      onDragOver={event => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={event => {
        event.preventDefault()
        setDragging(false)
        const files = event.dataTransfer.files
        if (files.length === 1) void choose(files[0])
        else {
          sequence.current++
          setBusy(false)
          setError('사진을 한 장씩 올려 주세요.')
        }
      }}>
      {photo ? <>
        <img className="mx-auto max-h-72 rounded-control object-contain"
          src={`data:${photo.mimeType};base64,${photo.imageBase64}`} alt="처리한 재료 사진 미리보기" />
        <p role="status" className="text-sm text-muted">
          JPEG · {photo.width} × {photo.height}px · {Math.ceil(photo.bytes / 1024)} KB
        </p>
      </> : <button className="grid justify-items-center gap-2 py-4" onClick={() => picker.current?.click()}>
        <ImagePlus className="text-action" size={36} aria-hidden />
        <strong className="text-xl">재료 사진을 올려 주세요</strong>
        <span className="text-sm text-muted">사진 한 장을 여기에 끌어 놓거나 직접 선택하세요.</span>
      </button>}
      {busy && <LoadingIndicator label="사진을 처리하고 있습니다" />}
      {error && <ErrorBanner>{error}</ErrorBanner>}
      <div className="photo-actions flex flex-wrap justify-center gap-2">
        <Button variant="primary" onClick={() => picker.current?.click()}>
          <Upload size={18} aria-hidden />{photo ? '사진 변경' : '사진 선택'}
        </Button>
        <Button className="sm:!hidden" onClick={() => camera.current?.click()}>
          <Camera size={18} aria-hidden />촬영
        </Button>
        {(photo || busy) && <Button variant="danger" onClick={clear}>
          <Trash2 size={17} aria-hidden />{busy ? '초기화' : '삭제'}
        </Button>}
      </div>
    </div>
    {photo
      ? <div hidden={busy}><IngredientRecognition key={photo.revision} photo={photo} onAskRecipe={onAskRecipe} /></div>
      : null}
    <div>
      <h2 className="mb-3 font-bold">예시 사진으로 체험하기</h2>
      <div className="grid grid-cols-2 gap-3">
        {examples.map(example => <button key={example.src} onClick={() => choose(example.src)}
          className="overflow-hidden rounded-control border border-line text-sm font-semibold hover:border-accent">
          <img loading="lazy" src={example.src} alt="" className="h-24 w-full object-cover sm:h-36" />
          <span className="block p-2">{example.name}</span>
        </button>)}
      </div>
    </div>
    {!photo && <p className="text-sm text-muted">식재료 인식을 요청할 때만 사진을 전송합니다.</p>}
  </section>
}
