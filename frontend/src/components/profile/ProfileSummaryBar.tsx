import { Button } from '../common/Controls'
import { useProfile } from '../../hooks/useProfile'

export default function ProfileSummaryBar() {
  const { profiles, activeProfile: p, select, needsSelection } = useProfile()
  return <section className="surface profile-bar" aria-label="적용 프로필">
    <div className="flex flex-wrap gap-2">
      {profiles.map(item => <Button key={item.id} type="button"
        aria-pressed={!needsSelection && item.id === p.id}
        onClick={() => select(item.id)}>{item.name}</Button>)}
    </div>
    <p className="mt-3 text-sm">{p.servings}인분 · {p.spiceLevel} · {p.appliances.join(', ') || '기구 없음'}</p>
  </section>
}
