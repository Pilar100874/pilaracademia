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