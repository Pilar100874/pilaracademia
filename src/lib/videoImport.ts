export type VideoImportSource = 'youtube' | 'instagram';

export function buildVideoImportRequest(source: VideoImportSource, values: {
  url: string; name: string; categoryId: string | null; quality: string; markExercises: boolean; fullVideo?: boolean; destination?: 'recipe';
}) {
  const common = { url: values.url.trim(), category_id: values.categoryId, ...(values.destination ? { destination: values.destination } : {}), ...(values.fullVideo && !values.destination ? { full_video: true } : {}) };
  return source === 'youtube'
    ? { functionName: 'import-youtube', body: { ...common, name: values.name.trim() || undefined, quality: values.quality } }
    : { functionName: 'import-instagram', body: { ...common, name_prefix: values.name.trim() || undefined, mark_exercises: values.markExercises } };
}