import { useState } from 'react'
import { ChefHat, CircleCheck, RotateCcw } from 'lucide-react'
import type { Recipe } from '../../types/recipe'
import { Button } from '../common/Controls'

function CookingSteps({ steps }: { steps: string[] }) {
  const [checked, setChecked] = useState<number[]>([])
  const complete = checked.length === steps.length

  return <section className="grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-lg font-bold">조리 순서</h4>
      <Button disabled={!checked.length} onClick={() => setChecked([])}>
        <RotateCcw size={16} aria-hidden />체크 초기화
      </Button>
    </div>
    <div className="flex items-center gap-3">
      <progress className="h-2 w-0 flex-1 accent-action" aria-label="조리 진행률"
        max={steps.length} value={checked.length} />
      <span role="status" className="font-semibold text-action">
        {complete ? '조리 완료!' : '진행 중'} {checked.length}/{steps.length}
      </span>
    </div>
    <ol className="grid gap-2">
      {steps.map((step, index) => {
        const done = checked.includes(index)
        return <li key={index}>
          <label className={`flex cursor-pointer items-start gap-3 rounded-control border p-4
            ${done ? 'border-transparent bg-cream text-muted' : 'border-line'}`}>
            <input type="checkbox" checked={done} className="mt-1 size-5 shrink-0 accent-action"
              onChange={() => setChecked(done ? checked.filter(i => i !== index) : [...checked, index])} />
            <span><strong className="mr-2 text-action">{index + 1}단계</strong>{step}</span>
          </label>
        </li>
      })}
    </ol>
  </section>
}

export default function RecipeDetails({ recipes, onAskRecipe }: {
  recipes: Recipe[]
  onAskRecipe?: (recipe: Recipe) => void
}) {
  const [selected, setSelected] = useState(0)
  return <>
    <div role="group" aria-label="요리 선택" className="grid gap-2 md:grid-cols-3">
      {recipes.map((recipe, index) => <button key={recipe.id} aria-pressed={selected === index}
        onClick={() => setSelected(index)}
        className="rounded-control border border-line p-3 text-left aria-pressed:border-action aria-pressed:bg-cream aria-pressed:text-action">
        <span className="flex items-center justify-between gap-2">
          <strong>{recipe.title}</strong>
          {selected === index && <CircleCheck size={18} aria-hidden />}
        </span>
        <span className="mt-1 block text-sm">{recipe.cookTime} · {recipe.difficulty} · {recipe.applianceUsed}</span>
      </button>)}
    </div>
    {recipes.map((r, index) => <article key={r.id} hidden={selected !== index} aria-label={r.title}>
      <div className="grid gap-5 pt-2">
        <header className="grid gap-2">
          <h3 className="text-xl font-bold">{r.title}</h3>
          <p>{r.summary}</p>
          {onAskRecipe && <Button onClick={() => onAskRecipe(r)}>
            <ChefHat size={18} aria-hidden />이 요리 AI 셰프에 물어보기
          </Button>}
          <ul aria-label="조리 정보" className="flex flex-wrap gap-2 text-sm font-semibold text-action">
            {[`${r.servings}인분`, r.spiceLevel, r.cookTime, r.applianceUsed, r.difficulty].map((value, i) =>
              <li className="rounded-control bg-cream px-3 py-1" key={i}>{value}</li>)}
          </ul>
        </header>
        <div className="grid gap-5 sm:grid-cols-2">
          <section>
            <h4 className="mb-2 font-bold">준비 재료</h4>
            <ul className="list-inside list-disc">
              {r.usedIngredients.map((item, i) => <li key={i}>{item}</li>)}
            </ul>
            <p className="mt-2 text-sm text-muted">선택 재료 · {r.extraIngredients.join(', ') || '없음'}</p>
          </section>
          <section>
            <h4 className="mb-2 font-bold">양념 비율</h4>
            {r.seasonings.length ? <table aria-label="양념 비율" className="w-full table-fixed text-left">
              <thead className="bg-cream"><tr><th className="p-2">양념</th><th>분량</th></tr></thead>
              <tbody>{r.seasonings.map((item, i) => <tr key={i} className="border-b border-line">
                <td className="p-2">{item.name}</td><td>{item.amount}</td>
              </tr>)}</tbody>
            </table> : <p>별도 양념이 필요하지 않아요.</p>}
          </section>
        </div>
        <CookingSteps steps={r.steps} />
        {r.substitutions.length > 0 && <section className="grid gap-2">
          <h4 className="font-bold">대체 재료</h4>
          {r.substitutions.map((item, i) => <div key={i}>
            <p>{item.original} → <strong>{item.alternative}</strong></p>
            <p className="text-sm text-muted">{item.reason}</p>
          </div>)}
        </section>}
        <aside className="rounded-control bg-cream p-4">
          <h4 className="mb-1 flex items-center gap-2 font-bold text-action"><ChefHat size={20} aria-hidden />셰프 팁</h4>
          {r.chefTip}
        </aside>
      </div>
    </article>)}
  </>
}
