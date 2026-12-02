/**
 * Corta um trecho [start, end] de um vídeo no navegador e devolve um WebM
 * sem áudio (canvas + MediaRecorder), com o lado maior limitado a maxLongSide.
 * A gravação acontece em tempo real (um trecho de 20 s leva ~20 s).
 */
export async function trimVideoSegment(
  source: Blob,
  start: number,
  end: number,
  opts: { maxLongSide?: number; onProgress?: (r: number) => void } = {},
): Promise<Blob> {
  const maxLongSide = opts.maxLongSide ?? 1280;
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => {
    try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
  });
  if (!mime) throw new Error('Este navegador não consegue cortar vídeos.');

  const url = URL.createObjectURL(source);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  try {
    await new Promise<void>((res, rej) => {
      video.onloadedmetadata = () => res();
      video.onerror = () => rej(new Error('Não foi possível abrir o vídeo.'));
    });
    const scale = Math.min(1, maxLongSide / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(2, Math.round((video.videoWidth * scale) / 2) * 2);
    const h = Math.max(2, Math.round((video.videoHeight * scale) / 2) * 2);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Falha ao preparar o corte.');

    video.currentTime = start;
    await new Promise<void>((res) => { video.onseeked = () => res(); });
    ctx.drawImage(video, 0, 0, w, h);

    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    const done = new Promise<Blob>((res) => { rec.onstop = () => res(new Blob(chunks, { type: 'video/webm' })); });

    rec.start(250);
    await video.play();
    await new Promise<void>((res) => {
      let finished = false;
      const finish = () => { if (!finished) { finished = true; res(); } };
      const draw = () => {
        if (finished) return;
        ctx.drawImage(video, 0, 0, w, h);
        opts.onProgress?.(Math.min(1, (video.currentTime - start) / (end - start)));
        if (video.currentTime >= end || video.ended) return finish();
        requestAnimationFrame(draw);
      };
      video.onended = finish;
      requestAnimationFrame(draw);
    });
    video.pause();
    rec.stop();
    stream.getTracks().forEach((t) => t.stop());
    return await done;
  } finally {
    URL.revokeObjectURL(url);
  }
}
