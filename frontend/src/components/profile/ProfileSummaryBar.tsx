import { useProfile } from '../../hooks/useProfile'

export default function ProfileSummaryBar() {
  const { profiles, activeProfile: p, select, needsSelection } = useProfile()
  return <section className="profile-bar" aria-label="적용 프로필">
    <div className="flex flex-wrap gap-2">
      {profiles.map(item => <button key={item.id} type="button"
        aria-pressed={!needsSelection && item.id === p.id}
        onClick={() => select(item.id)}>{item.name}</button>)}
    </div>
    <p className="mt-3 text-sm">{p.servings}인분 · {p.spiceLevel} · {p.appliances.join(', ') || '기구 없음'}</p>
  </section>
}
