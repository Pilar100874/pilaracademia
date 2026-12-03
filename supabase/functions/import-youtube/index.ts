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

    // 1) Pede o link direto do MP4; se o serviço falhar na resolução pedida, tenta resoluções menores
    const wanted = quality ?? "720";
    const order = ["1080", "720", "480", "360"];
    // No máximo uma tentativa extra, para não gastar a cota mensal do RapidAPI.
    const tries = order.slice(Math.max(0, order.indexOf(wanted))).slice(0, 2);
    let info: Record<string, unknown> | null = null;
    let fileUrl: string | undefined;
    for (const q of tries) {
      const apiUrl = `https://${HOST}/?url=${
        encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)
      }&farmat=${q}`;
      const apiRes = await fetch(apiUrl, {
        headers: { "x-rapidapi-key": rapidKey, "x-rapidapi-host": HOST },
      });
      if (!apiRes.ok) {
        const txt = await apiRes.text().catch(() => "");
        console.error(`RapidAPI [${apiRes.status}] q=${q}: ${txt}`);
        if (apiRes.status === 403 || apiRes.status === 401) {
          return json(502, { error: "Chave do RapidAPI inválida ou sem assinatura do serviço de download do YouTube." });
        }
        if (apiRes.status === 429) {
          return json(502, { error: "Sua cota do RapidAPI acabou. Aguarde a renovação do plano gratuito ou assine um plano maior no RapidAPI e tente de novo." });
        }
        continue;
      }
      info = await apiRes.json().catch(() => null) as Record<string, unknown> | null;
      const u = info?.url ?? info?.link ?? info?.download_url;
      if (typeof u === "string" && u) { fileUrl = u; break; }
      console.error(`RapidAPI resposta sem url q=${q}:`, JSON.stringify(info).slice(0, 500));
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
