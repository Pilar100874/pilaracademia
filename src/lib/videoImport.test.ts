import { expect, test } from 'bun:test';
import { buildVideoImportRequest } from './videoImport';

const values = { url: ' https://youtu.be/abcdefghijk ', name: ' Treino ', categoryId: 'nova-categoria', quality: '480', markExercises: true };

test('YouTube recebe a categoria criada e resolução do formulário compartilhado', () => {
  expect(buildVideoImportRequest('youtube', values)).toEqual({ functionName: 'import-youtube', body: {
    url: 'https://youtu.be/abcdefghijk', name: 'Treino', category_id: 'nova-categoria', quality: '480',
  } });
});

test('Instagram preserva categoria e opção de marcação no mesmo formulário', () => {
  const request = buildVideoImportRequest('instagram', { ...values, url: 'https://www.instagram.com/reel/abc/', markExercises: false });
  expect(request).toEqual({ functionName: 'import-instagram', body: {
    url: 'https://www.instagram.com/reel/abc/', name_prefix: 'Treino', category_id: 'nova-categoria', mark_exercises: false,
  } });
});

test('receitas importadas vão ao destino de receitas sem criar exercícios', () => {
  for (const source of ['youtube', 'instagram'] as const) {
    expect(buildVideoImportRequest(source, { ...values, destination: 'recipe' }).body.destination).toBe('recipe');
    expect(buildVideoImportRequest(source, values).body.destination).toBeUndefined();
  }
});
test('vídeo completo pede ao servidor para manter áudio e pular análise', () => {
  for (const source of ['youtube', 'instagram'] as const) {
    expect(buildVideoImportRequest(source, { ...values, fullVideo: true }).body).toMatchObject({ full_video: true });
    expect(buildVideoImportRequest(source, values).body).not.toHaveProperty('full_video');
  }
});
