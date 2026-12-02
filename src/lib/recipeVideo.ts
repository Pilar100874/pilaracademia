/** Captures a bounded set of JPEG frames without holding the full video in memory. */
export async function captureRecipeFrames(url: string): Promise<string[]> {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous'; video.muted = true; video.playsInline = true; video.preload = 'auto';
  const wait = (event: 'loadedmetadata' | 'seeked') => new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error('Não foi possível carregar o vídeo para análise.')), 30000);
    const success = () => finish();
    const failure = () => finish(new Error('Não foi possível ler o vídeo.'));
    const finish = (error?: Error) => {
      window.clearTimeout(timer); video.removeEventListener(event, success); video.removeEventListener('error', failure);
      if (error) reject(error); else resolve();
    };
    video.addEventListener(event, success, { once: true }); video.addEventListener('error', failure, { once: true });
  });
  try {
    const loaded = wait('loadedmetadata'); video.src = url; await loaded;
    // MediaRecorder WebM files may omit duration in their header. Seek to
    // the end once so the browser discovers the real duration from the cues.
    if (!Number.isFinite(video.duration)) {
      const discovered = wait('seeked'); video.currentTime = 1e10; await discovered;
    }
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Duração do vídeo indisponível.');
    const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(video.videoWidth * scale)); canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Não foi possível preparar as imagens.');
    const frames: string[] = [];
    for (let i = 0; i < 8; i++) {
      const seeked = wait('seeked'); video.currentTime = video.duration * (i + 0.5) / 8; await seeked;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL('image/jpeg', 0.72).split(',')[1]);
    }
    canvas.width = canvas.height = 1;
    return frames;
  } finally { video.pause(); video.removeAttribute('src'); video.load(); }
}