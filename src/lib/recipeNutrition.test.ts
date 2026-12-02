import { expect, test } from 'bun:test';
import { recipeNutritionPerServing, type RecipeAnalysis } from '../../supabase/functions/_shared/recipeNutrition';

const analysis: RecipeAnalysis = {
  total: { calories: 800, protein: 40, carbs: 100, fat: 24, saturatedFat: 8, transFat: 0, fiber: 12, sodium: 800, estimatedGrams: 600 },
  classification: 'Preparação caseira', tags: ['Fonte de proteína'], confidence: 'média', notes: 'Estimativa', items: ['frango', 'arroz'],
};
test('receita: nutrientes por porção são calculados sobre a receita inteira', () => {
  const result = recipeNutritionPerServing(analysis, 4);
  expect(result.perServing).toEqual({ calories: 200, protein: 10, carbs: 25, fat: 6, saturatedFat: 2, transFat: 0, fiber: 3, sodium: 200, estimatedGrams: 150 });
  expect(result.total.calories).toBe(800);
});
test('receita: não fabrica valores em análise inválida ou porções vazias', () => {
  expect(() => recipeNutritionPerServing(analysis, 0)).toThrow();
  expect(() => recipeNutritionPerServing({ ...analysis, total: { ...analysis.total, calories: NaN } }, 1)).toThrow();
});