import { Badge } from '@/components/ui/badge';
import type { RecipeNutrition, RecipeTotals } from '../../supabase/functions/_shared/recipeNutrition';

export function readRecipeNutrition(value: unknown): RecipeNutrition | null {
  if (!value || typeof value !== 'object' || !('perServing' in value) || !('total' in value) || !('classification' in value)) return null;
  const candidate = value as RecipeNutrition;
  if (!candidate.perServing || !candidate.total || !Number.isFinite(candidate.perServing.calories)) return null;
  return candidate;
}
const fmt = (value: number) => Number(value.toFixed(1)).toLocaleString('pt-BR');
const main: { key: keyof RecipeTotals; label: string; unit: string }[] = [
  { key: 'calories', label: 'Calorias', unit: 'kcal' }, { key: 'protein', label: 'Proteína', unit: 'g' },
  { key: 'carbs', label: 'Carboidratos', unit: 'g' }, { key: 'fat', label: 'Gorduras', unit: 'g' },
];
export function RecipeNutritionDisplay({ nutrition, detailed = false, total = false }: { nutrition: RecipeNutrition; detailed?: boolean; total?: boolean }) {
  const values = total ? nutrition.total : nutrition.perServing;
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap gap-1.5">
      <Badge variant="secondary" className="max-w-full whitespace-normal">{nutrition.classification}</Badge>
      {(nutrition.tags ?? []).map((tag) => <Badge key={tag} variant="outline" className="max-w-full whitespace-normal">{tag}</Badge>)}
    </div>
    <p className="text-xs text-muted-foreground">{total ? 'Receita inteira' : 'Por porção'} · {nutrition.servings} porção(ões) · estimativa</p>
    <dl className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
      {main.map((nutrient) => <div key={nutrient.key} className="min-w-0">
        <dd className="break-words text-base font-semibold tabular-nums">{fmt(values[nutrient.key])} <span className="text-xs font-normal text-muted-foreground">{nutrient.unit}</span></dd>
        <dt className="break-words text-xs text-muted-foreground">{nutrient.label}</dt>
      </div>)}
    </dl>
    {detailed && <>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-3 text-sm">
        {([
          ['saturatedFat', 'Gordura saturada', 'g'], ['transFat', 'Gordura trans', 'g'], ['fiber', 'Fibras', 'g'], ['sodium', 'Sódio', 'mg'], ['estimatedGrams', 'Peso estimado', 'g'],
        ] as const).map(([key, label, unit]) => <div key={key} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{fmt(values[key])} {unit}</dd></div>)}
      </dl>
      <p className="text-xs text-muted-foreground">Confiança {nutrition.confidence}. {nutrition.notes} Valores aproximados, não substituem avaliação nutricional.</p>
    </>}
  </div>;
}