export type VideoImportSource = 'youtube' | 'instagram';

export function buildVideoImportRequest(source: VideoImportSource, values: {
  url: string; name: string; categoryId: string | null; quality: string; markExercises: boolean; fullVideo?: boolean; destination?: 'recipe';
}) {
  const common = { url: values.url.trim(), category_id: values.categoryId, ...(values.destination ? { destination: values.destination } : {}), ...(values.fullVideo && !values.destination ? { full_video: true } : {}) };
  return source === 'youtube'
    ? { functionName: 'import-youtube', body: { ...common, name: values.name.trim() || undefined, quality: values.quality } }
    : { functionName: 'import-instagram', body: { ...common, name_prefix: values.name.trim() || undefined, mark_exercises: values.markExercises } };
}

export type PendingLinkImport = { startedAt: string; source: VideoImportSource; markExercises: boolean };
const PENDING_KEY = 'pilar:pending-link-import';
export const PENDING_LINK_IMPORT_MAX_MS = 3 * 60_000;

export function savePendingLinkImport(p: PendingLinkImport) {
  try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}
export function clearPendingLinkImport() {
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
}
/** Importação por link interrompida por recarga da tela, se ainda recente. */
export function readPendingLinkImport(now = Date.now()): PendingLinkImport | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as PendingLinkImport | null;
    if (!p?.startedAt || now - new Date(p.startedAt).getTime() > PENDING_LINK_IMPORT_MAX_MS) { clearPendingLinkImport(); return null; }
    return p;
  } catch { return null; }
}
