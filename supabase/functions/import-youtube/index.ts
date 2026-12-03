// Importa um vídeo do YouTube (ou Short) para a biblioteca de exercícios.
// Baixa o MP4 via RapidAPI ("YouTube Video & Audio Downloader API") e salva
// no storage. Não faz análise por IA (skip_ai_analysis = true); o app só
// ajusta a resolução depois, em segundo plano.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const HOST = "youtube-video-audio-downloader-api2.p.rapidapi.com";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const Body = z.object({
  url: z.string().trim().min(5).max(500),
  category_id: z.string().uuid().nullable().optional(),
  name: z.string().trim().max(200).optional(),
  quality: z.enum(["360", "480", "720", "1080"]).optional(),
  destination: z.enum(["exercise", "recipe"]).default("exercise"),
  full_video: z.boolean().optional(),
});

function extractVideoId(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  return m ? m[1] : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json(401, { error: "Não autenticado" });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) return json(401, { error: "Sessão inválida" });
    const userId = userData.user.id;

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json(400, { error: parsed.error.flatten().fieldErrors });
    const { url, category_id, name, quality, destination, full_video } = parsed.data;

    const videoId = extractVideoId(url);
    if (!videoId) return json(400, { error: "Link do YouTube inválido." });

    const admin = createClient(supabaseUrl, serviceKey);
    if (destination === "recipe" && category_id) {
      const { data: category } = await admin.from("recipe_categories").select("id").eq("id", category_id).eq("user_id", userId).maybeSingle();
      if (!category) return json(400, { error: "Categoria de receita inválida." });
    }
    const { data: settings } = await admin
      .from("user_settings").select("rapidapi_key").eq("user_id", userId).maybeSingle();
    const rapidKey = (settings?.rapidapi_key as string | null)?.trim() || Deno.env.get("RAPIDAPI_KEY");
    if (!rapidKey) {
      return json(400, { error: "Configure sua chave do RapidAPI em \"Configurar chave RapidAPI\" nesta janela." });
    }
    const { data: roleRows } = await admin.from("user_roles").select("role").eq("user_id", userId);
    const isMaster = (roleRows ?? []).some((r: { role: string }) => r.role === "master_admin");

    // 1) Pede o link direto do MP4. Primeiro no "YouTube to Mp4/Mp3" (cota gratuita maior);
    //    se não estiver assinado ou falhar, usa o serviço antigo como reserva.
    const wanted = quality ?? "720";
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    let info: Record<string, unknown> | null = null;
    let fileUrl: string | undefined;
    let quotaHit = false;
    let authFail = 0;

    const primary = await fetchFromYtMp4Mp3(rapidKey, videoId, watchUrl, wanted);
    if (primary.status === "ok") { fileUrl = primary.url; info = { title: primary.title }; }
    else if (primary.status === "quota") quotaHit = true;
    else if (primary.status === "auth") authFail++;

    if (!fileUrl) {
      const order = ["1080", "720", "480", "360"];
      const tries = order.slice(Math.max(0, order.indexOf(wanted))).slice(0, 2);
      for (const q of tries) {
        const apiRes = await fetch(`https://${HOST}/?url=${encodeURIComponent(watchUrl)}&farmat=${q}`, {
          headers: { "x-rapidapi-key": rapidKey, "x-rapidapi-host": HOST },
        });
        if (!apiRes.ok) {
          const txt = await apiRes.text().catch(() => "");
          console.error(`RapidAPI reserva [${apiRes.status}] q=${q}: ${txt.slice(0, 300)}`);
          if (apiRes.status === 403 || apiRes.status === 401) { authFail++; break; }
          if (apiRes.status === 429) { quotaHit = true; break; }
          continue;
        }
        info = await apiRes.json().catch(() => null) as Record<string, unknown> | null;
        const u = info?.url ?? info?.link ?? info?.download_url;
        if (typeof u === "string" && u) { fileUrl = u; break; }
        console.error(`RapidAPI reserva sem url q=${q}:`, JSON.stringify(info).slice(0, 500));
      }
    }
    if (!fileUrl && authFail >= 2) {
      return json(502, { error: "Sua chave do RapidAPI não tem assinatura de nenhum serviço de download do YouTube. Assine o plano gratuito do \"YouTube to Mp4/Mp3\" no RapidAPI." });
    }
    if (!fileUrl && quotaHit) {
      return json(502, { error: "Sua cota do RapidAPI acabou. Aguarde a renovação do plano gratuito ou assine um plano maior no RapidAPI e tente de novo." });
    }
    if (!fileUrl) {
      return json(502, {
        error: "O serviço de download não conseguiu obter este vídeo. Ele pode ser privado, com restrição de idade, ao vivo ou bloqueado. Tente outro vídeo ou tente novamente em alguns minutos.",
      });
    }
    const title = (typeof info?.title === "string" && info.title) || `YouTube ${videoId}`;

    // 2) Baixa e salva no storage
    const vRes = await fetch(fileUrl);
    if (!vRes.ok) return json(502, { error: `Falha ao baixar o vídeo (${vRes.status}).` });
    const buf = new Uint8Array(await vRes.arrayBuffer());
    if (buf.byteLength < 1024) return json(502, { error: "Vídeo vazio." });

    const bucket = destination === "recipe" ? "recipe-videos" : "exercise-videos";
    const path = `${userId}/youtube-${videoId}-${Date.now()}.mp4`;
    const blob = new Blob([buf], { type: "video/mp4" });
    let upErr: { message: string } | null = null;
    for (let attempt = 1; attempt <= 4; attempt++) {
      const { error } = await admin.storage
        .from(bucket)
        .upload(path, blob, { contentType: "video/mp4", upsert: true });
      upErr = error;
      if (!error) break;
      console.error(`upload attempt ${attempt} (${buf.byteLength} bytes): ${error.message}`);
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
    if (upErr) {
      return json(503, {
        error: "O armazenamento não respondeu ao salvar o vídeo. Tente de novo em instantes ou escolha uma resolução menor.",
        details: upErr.message,
      });
    }
    const { data: pub } = admin.storage.from(bucket).getPublicUrl(path);

    if (destination === "recipe") {
      const { data: recipe, error } = await admin.from("recipes").insert({
        user_id: userId, name: (name || title).slice(0, 200), source: "youtube", source_url: url,
        video_url: pub.publicUrl, category_id: category_id || null, video_resolution: Number(quality ?? '720'),
      }).select("id,name,video_url").single();
      if (error) {
        await admin.storage.from(bucket).remove([path]);
        return json(500, { error: "Não foi possível salvar a receita." });
      }
      return json(200, { success: true, ...recipe });
    }

    const { data: ex, error: insErr } = await admin
      .from("exercise_library")
      .insert({
        user_id: userId,
        name: (name && name.length > 0 ? name : title).slice(0, 200),
        image_urls: [],
        default_sets: 3,
        default_reps: 12,
        video_type: "upload",
        video_url: pub.publicUrl,
        category_id: category_id || null,
        is_global: isMaster,
        clinic_id: null,
        skip_ai_analysis: true,
        ...(full_video ? { is_full_video: true, video_optimized_at: new Date().toISOString() } : {}),
      })
      .select("id, name")
      .single();
    if (insErr) return json(500, { error: insErr.message });

    if (category_id) {
      await admin.from("exercise_library_categories").insert({ exercise_id: ex.id, category_id });
    }
    return json(200, { success: true, id: ex.id, name: ex.name });
  } catch (e) {
    console.error("import-youtube error:", e);
    return json(500, { error: (e as Error).message });
  }
});

type Primary = { status: "ok"; url: string; title?: string } | { status: "quota" | "auth" | "fail" };
const HOST2 = "youtube-to-mp4-mp3.p.rapidapi.com";

/** Procura, em qualquer formato de resposta, links de vídeo MP4 com a qualidade mais próxima da pedida. */
function pickVideoUrl(data: unknown, wanted: number): string | undefined {
  const found: { url: string; q: number; audio: boolean }[] = [];
  const walk = (v: unknown, ctx: Record<string, unknown> | null) => {
    if (typeof v === "string") {
      if (/^https?:\/\//.test(v) && !/\.(jpg|jpeg|png|webp)(\?|$)/i.test(v) && !/i\.ytimg/.test(v)) {
        const label = JSON.stringify(ctx ?? {}).toLowerCase();
        if (/mp3|audio\/|"audio"/.test(label) && !/mp4|video/.test(label)) return;
        const m = label.match(/(\d{3,4})p/);
        found.push({ url: v, q: m ? Number(m[1]) : 0, audio: /hasaudio"?:\s*true|"audio":\s*true/.test(label) });
      }
      return;
    }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, ctx)); return; }
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      for (const k of Object.keys(o)) walk(o[k], o);
    }
  };
  walk(data, null);
  if (!found.length) return undefined;
  const score = (f: { q: number; audio: boolean }) => (f.q && f.q <= wanted ? 10000 - (wanted - f.q) : f.q ? 5000 - f.q : 1000) + (f.audio ? 1 : 0);
  return found.sort((a, b) => score(b) - score(a))[0].url;
}

async function fetchFromYtMp4Mp3(key: string, videoId: string, watchUrl: string, wanted: string): Promise<Primary> {
  const urls = [
    `https://${HOST2}/api/video-info?url=${encodeURIComponent(watchUrl)}`,
    `https://${HOST2}/api/video-info/${videoId}`,
  ];
  for (const u of urls) {
    try {
      const res = await fetch(u, { headers: { "x-rapidapi-key": key, "x-rapidapi-host": HOST2 } });
      const txt = await res.text();
      if (res.status === 401 || res.status === 403) { console.error(`YT Mp4/Mp3 [${res.status}]: ${txt.slice(0, 200)}`); return { status: "auth" }; }
      if (res.status === 429) return { status: "quota" };
      if (!res.ok) { console.error(`YT Mp4/Mp3 [${res.status}] ${u}: ${txt.slice(0, 300)}`); continue; }
      const data = JSON.parse(txt);
      const url = pickVideoUrl(data, Number(wanted));
      if (url) {
        const t = (data as Record<string, unknown>)?.title ?? ((data as Record<string, Record<string, unknown>>)?.data?.title);
        return { status: "ok", url, title: typeof t === "string" ? t : undefined };
      }
      console.error("YT Mp4/Mp3 sem link:", txt.slice(0, 600));
    } catch (e) { console.error("YT Mp4/Mp3 erro:", (e as Error).message); }
  }
  return { status: "fail" };
}
