import { expect, test } from 'bun:test';
import { isAiEligibleExercise } from './fullVideo';

test('vídeo completo não pode ser usado pela IA', () => {
  expect(isAiEligibleExercise({ is_full_video: true })).toBe(false);
});
test('exercício normal continua disponível para a IA', () => {
  expect(isAiEligibleExercise({ is_full_video: false })).toBe(true);
  expect(isAiEligibleExercise({})).toBe(true);
});
