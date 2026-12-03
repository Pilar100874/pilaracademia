import { expect, test } from 'bun:test';
import { instagramAnalysisOptions } from '../../supabase/functions/import-instagram/options';

test('Instagram: vídeo completo aguarda os cortes sem análise de IA', () => {
  expect(instagramAnalysisOptions(true).skip_ai_analysis).toBe(true);
});

test('Instagram: importação sem cortes mantém a análise normal', () => {
  expect(instagramAnalysisOptions(false).skip_ai_analysis).toBe(false);
  expect(instagramAnalysisOptions(undefined).skip_ai_analysis).toBe(false);
  expect(instagramAnalysisOptions('true').skip_ai_analysis).toBe(false);
});
test('vídeo completo do Instagram fica fora da análise e da otimização', () => {
  const opts = instagramAnalysisOptions(false, true);
  expect(opts.skip_ai_analysis).toBe(true);
  expect(opts.is_full_video).toBe(true);
});
