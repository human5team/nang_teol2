export interface Recipe {
  id: string
  title: string
  summary: string
  cookTime: string
  difficulty: string
  applianceUsed: string
  servings: number
  spiceLevel: string
  usedIngredients: string[]
  extraIngredients: string[]
  seasonings: { name: string; amount: string }[]
  substitutions: { original: string; alternative: string; reason: string }[]
  steps: string[]
  chefTip: string
}

export interface Recommendation {
  overview: string
  allergyCheckNote: string
  recipes: Recipe[]
}

function hasTextFields(value: unknown, keys: string[]) {
  if (!value || typeof value !== 'object') return false
  return keys.every(key => {
    const field = (value as Record<string, unknown>)[key]
    return typeof field === 'string' && field.trim().length > 0
  })
}

function isRecipe(value: unknown): value is Recipe {
  if (!hasTextFields(value, ['id', 'title', 'summary', 'cookTime', 'difficulty',
    'applianceUsed', 'spiceLevel', 'chefTip'])) return false
  const r = value as Partial<Recipe>
  return typeof r.servings === 'number' && Number.isInteger(r.servings) && r.servings >= 1 && r.servings <= 8
    && [r.usedIngredients, r.extraIngredients, r.steps].every(list =>
      Array.isArray(list) && list.every(item => typeof item === 'string' && item.trim()))
    && !!r.steps?.length && !!r.usedIngredients?.length
    && Array.isArray(r.seasonings) && r.seasonings.every(item => hasTextFields(item, ['name', 'amount']))
    && Array.isArray(r.substitutions) && r.substitutions.every(item =>
      hasTextFields(item, ['original', 'alternative', 'reason']))
}

export function isRecommendation(value: unknown): value is Recommendation {
  if (!hasTextFields(value, ['overview', 'allergyCheckNote'])) return false
  const { recipes } = value as Partial<Recommendation>
  return Array.isArray(recipes) && recipes.length === 3 && recipes.every(isRecipe)
    && new Set(recipes.map(recipe => recipe.id)).size === recipes.length
}
