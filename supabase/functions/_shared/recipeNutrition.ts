export const recipeNutrients = ['calories', 'protein', 'carbs', 'fat', 'saturatedFat', 'transFat', 'fiber', 'sodium', 'estimatedGrams'] as const;
export type RecipeTotals = Record<(typeof recipeNutrients)[number], number>;
export interface RecipeAnalysis {
  total: RecipeTotals;
  classification: string;
  tags: string[];
  confidence: 'alta' | 'média' | 'baixa';
  notes: string;
  items: string[];
}
export interface RecipeNutrition extends RecipeAnalysis { perServing: RecipeTotals; servings: number }

export function recipeNutritionPerServing(analysis: RecipeAnalysis, servings: number): RecipeNutrition {
  if (!Number.isInteger(servings) || servings < 1 || servings > 100) throw new Error('Informe de 1 a 100 porções.');
  const perServing = { ...analysis.total };
  for (const nutrient of recipeNutrients) {
    const value = analysis.total[nutrient];
    if (!Number.isFinite(value) || value < 0) throw new Error('A análise retornou valores nutricionais inválidos.');
    perServing[nutrient] = Math.round(value / servings * 10) / 10;
  }
  return { ...analysis, servings, perServing };
}