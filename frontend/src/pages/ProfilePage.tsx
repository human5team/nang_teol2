import { Button, ErrorBanner, TextInput } from '../components/common/Controls'
import { useState } from 'react'
import { useProfile } from '../hooks/useProfile'
import { blankProfile, cleanList, spiceLevels, type TasteProfile } from '../types/profile'

interface ChoicesProps {
  title: string
  options: string[]
  items: string[] | null
  onChange: (items: string[] | null) => void
  optional?: boolean
}

function Choices({ title, options, items, onChange, optional }: ChoicesProps) {
  const [custom, setCustom] = useState('')
  const [error, setError] = useState('')
  const selected = items ?? []
  function update(next: string[] | null) {
    try {
      onChange(next === null ? null : cleanList(next))
      setError('')
      return true
    } catch (err) {
      setError((err as Error).message)
      return false
    }
  }
  function add() {
    if (update([...selected, custom])) setCustom('')
  }
  function toggle(value: string) {
    const next = selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value]
    update(optional && !next.length ? null : next)
  }
  return <fieldset>
    <legend>{title}</legend>
    <div className="flex flex-wrap gap-2">
      {[...new Set([...options, ...selected])].map(value =>
        <Button key={value} type="button" aria-pressed={selected.includes(value)}
          onClick={() => toggle(value)}>{value}</Button>)}
      {optional && <>
        <Button type="button" aria-pressed={items?.length === 0} onClick={() => update([])}>없음</Button>
        <Button type="button" aria-pressed={items === null} onClick={() => update(null)}>미설정</Button>
      </>}
    </div>
    <div className="mt-3 flex gap-2">
      <TextInput aria-label={title + ' 직접 입력'} placeholder="직접 입력" value={custom}
        name="pendingItem"
        onChange={e => setCustom(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            add()
          }
        }} />
      <Button type="button" onClick={add}>추가</Button>
    </div>
    {error && <ErrorBanner>{error}</ErrorBanner>}
  </fieldset>
}

export default function ProfilePage({ welcome = false, onDone }: {
  welcome?: boolean
  onDone?: () => void
}) {
  const { activeProfile, profiles, save, remove, select } = useProfile()
  const [draft, setDraft] = useState(activeProfile)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const creating = draft.id !== activeProfile.id
  function edit(patch: Partial<TasteProfile>) {
    setDraft({ ...draft, ...patch })
    setMessage('')
    setError('')
  }
  return <form className="surface profile-form" onSubmit={e => {
    e.preventDefault()
    const pending = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement>('input[name="pendingItem"]'))
      .find(input => input.value.trim())
    if (pending) {
      setMessage('')
      setError('직접 입력한 항목을 추가하거나 지운 뒤 저장해 주세요.')
      pending.focus()
      return
    }
    try {
      save(draft)
      setMessage('프로필을 저장했습니다.')
      setError('')
      onDone?.()
    } catch (err) {
      setError((err as Error).message)
    }
  }}>
    {welcome ? <h2 className="text-xl font-bold">먼저 피하고 싶은 음식을 알려주세요</h2> : <>
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">{creating ? '새 프로필' : '프로필 수정'}</h2>
        <Button type="button" onClick={() => edit(creating ? activeProfile : blankProfile(crypto.randomUUID()))}>
          {creating ? '취소' : '+ 새 프로필'}
        </Button>
      </div>
      <label>프로필 이름<TextInput value={draft.name} onChange={e => edit({ name: e.target.value })} /></label>
      <div className="flex items-center gap-4">
        <strong className="mr-auto">인원수</strong>
        <Button type="button" aria-label="인원 감소" disabled={draft.servings <= 1}
          onClick={() => edit({ servings: draft.servings - 1 })}>−</Button>
        {draft.servings}인분
        <Button type="button" aria-label="인원 증가" disabled={draft.servings >= 8}
          onClick={() => edit({ servings: draft.servings + 1 })}>+</Button>
      </div>
    </>}
    <Choices key={draft.id + 'a'} title="알레르기 식품" optional items={draft.allergies}
      options={['달걀','우유','땅콩','견과류','밀','대두','갑각류','생선','조개류']}
      onChange={allergies => edit({ allergies })} />
    <Choices key={draft.id + 'd'} title="비선호 음식" optional items={draft.dislikes}
      options={['오이','고수','가지','버섯','당근','피망','파프리카']}
      onChange={dislikes => edit({ dislikes })} />
    {!welcome && <>
      <Choices key={draft.id + 'k'} title="보유 조리기구" items={draft.appliances}
        options={['전자레인지','에어프라이어','가스레인지','오븐','인덕션']}
        onChange={items => edit({ appliances: items ?? [] })} />
      <fieldset><legend>맵기</legend>
        <div className="flex flex-wrap gap-2">{spiceLevels.map(level =>
          <Button type="button" key={level} aria-pressed={level === draft.spiceLevel}
            onClick={() => edit({ spiceLevel: level })}>{level}</Button>)}</div>
      </fieldset>
      <label>조리 메모 (선택)<textarea className="field" rows={2} value={draft.memo ?? ''}
        onChange={e => edit({ memo: e.target.value })} /></label>
    </>}
    {error && <ErrorBanner>{error}</ErrorBanner>}
    {message && <p role="status">{message}</p>}
    <div className="flex flex-wrap gap-3">
      <Button variant="primary" className="flex-1" type="submit">프로필 저장</Button>
      {welcome ? <Button type="button" onClick={() => select(activeProfile.id)}>나중에 설정하기</Button>
        : !creating && <Button type="button" variant="danger" disabled={profiles.length <= 1}
          onClick={() => { if (window.confirm(activeProfile.name + ' 프로필을 삭제할까요?')) remove() }}>
          프로필 삭제</Button>}
    </div>
  </form>
}
