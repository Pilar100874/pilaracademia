// Importa vídeos de um post/reel do Instagram (incluindo carrossel) usando
// o ator "apify/instagram-scraper" via API síncrona do Apify.
// Token de API global: APIFY_API_TOKEN (secret no projeto).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { instagramAnalysisOptions } from "./options.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const Body = z.object({
  url: z.string().trim().url().max(500), category_id: z.string().uuid().nullable().optional(),
  name_prefix: z.string().trim().max(200).optional(), mark_exercises: z.boolean().optional(), full_video: z.boolean().optional(),
  destination: z.enum(["exercise", "recipe"]).default("exercise"),
  quality: z.enum(["360", "480", "720", "1080"]).optional(),
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function extractShortcode(url: string): string | null {
  const m = url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

interface VideoItem {
  url: string;
}

/**
 * Roda o ator apify/instagram-scraper de forma síncrona e devolve os vídeos
 * encontrados (1 ou N para carrossel).
 */
async function fetchInstagramVideos(
  rawUrl: string,
  apifyToken: string,
): Promise<{ videos: VideoItem[]; raw?: unknown; error?: string }> {
  // run-sync-get-dataset-items roda o ator e devolve o dataset diretamente.
  const apiUrl =
    `https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}&timeout=120`;

  const input = {
    directUrls: [rawUrl],
    resultsType: "details",
    resultsLimit: 1,
    addParentData: false,
  };

  let res: Response;
  try {
    res = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch (e) {
    return { videos: [], error: `Apify fetch error: ${(e as Error).message}` };
  }

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    if (res.status === 401) {
      return {
        videos: [],
        error:
          "Token Apify inválido ou expirado. Verifique se ele começa com 'apify_api_' e foi copiado de console.apify.com → Settings → Integrations. Remova o token pessoal nas configurações para usar o token padrão do servidor.",
      };
    }
    if (res.status === 402 || res.status === 429) {
      console.error(`Apify [${res.status}]: ${txt.slice(0, 300)}`);
      return {
        videos: [],
        error: "O limite gratuito do Apify (serviço que baixa do Instagram) acabou. Aguarde a renovação mensal ou aumente o plano no Apify e tente de novo.",
      };
    }
    return {
      videos: [],
      error: `Apify HTTP ${res.status}: ${txt.slice(0, 250)}`,
    };
  }

  const items = await res.json().catch(() => null);
  if (!Array.isArray(items) || items.length === 0) {
    return { videos: [], error: "Apify retornou dataset vazio" };
  }

  const item = items[0] as any;
  const videos: VideoItem[] = [];

  // Carrossel: childPosts[]
  const children = item?.childPosts;
  if (Array.isArray(children) && children.length > 0) {
    for (const c of children) {
      const v = c?.videoUrl || c?.video_url;
      if (typeof v === "string" && v) videos.push({ url: v });
    }
  }

  // Post único (ou se carrossel não trouxe nada, tenta o pai)
  if (videos.length === 0) {
    const v = item?.videoUrl || item?.video_url;
    if (typeof v === "string" && v) videos.push({ url: v });
  }

  return { videos, raw: item };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json(401, { error: "Não autenticado" });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const globalApifyToken = Deno.env.get("APIFY_API_TOKEN");

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return json(401, { error: "Sessão inválida" });
    }
    const userId = userData.user.id;

    const admin = createClient(supabaseUrl, serviceKey);

    // Master admin? Itens importados por ele vão direto para a biblioteca global.
    const { data: roleRows } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const isMaster = Array.isArray(roleRows) &&
      roleRows.some((r: any) => r.role === "master_admin");

    // Token do usuário tem prioridade sobre o global
    const { data: settings } = await admin
      .from("user_settings")
      .select("instagram_api_key")
      .eq("user_id", userId)
      .maybeSingle();

    // Token pessoal só é usado se tiver formato válido (apify_api_...).
    // Caso contrário, cai para o token global do servidor.
    const personalToken = (settings?.instagram_api_key as string | null)?.trim();
    const personalTokenValid = personalToken &&
      personalToken.startsWith("apify_api_");
    const apifyToken = personalTokenValid ? personalToken : globalApifyToken;

    if (!apifyToken) {
      return json(500, {
        error:
          "Nenhum token Apify configurado. Adicione um token válido (começa com 'apify_api_') nas configurações.",
      });
    }

    if (personalToken && !personalTokenValid && !globalApifyToken) {
      return json(400, {
        error:
          "O token salvo não parece ser do Apify (deve começar com 'apify_api_'). Remova-o ou substitua por um token válido.",
      });
    }

    const body = await req.json().catch(() => ({}));
    const parsed = Body.safeParse(body);
    if (!parsed.success) return json(400, { error: "Confira o link, o nome e a categoria do vídeo." });
    const { url, category_id, name_prefix, mark_exercises, full_video, destination, quality } = parsed.data;
    if (destination === "recipe" && category_id) {
      const { data: category } = await admin.from("recipe_categories").select("id").eq("id", category_id).eq("user_id", userId).maybeSingle();
      if (!category) return json(400, { error: "Categoria de receita inválida." });
    }

    if (!url || typeof url !== "string") {
      return json(400, { error: "URL é obrigatória" });
    }

    const shortcode = extractShortcode(url);
    if (!shortcode) {
      return json(400, { error: "URL do Instagram inválida" });
    }

    const { videos, error: scrapeErr } = await fetchInstagramVideos(
      url,
      apifyToken,
    );
    if (scrapeErr) {
      return json(502, { error: scrapeErr });
    }
    if (videos.length === 0) {
      return json(404, {
        error:
          "Nenhum vídeo encontrado nesse post. Verifique se é público e contém vídeos.",
      });
    }

    const created: Array<{ id: string; name: string; video_url: string }> = [];
    const errors: string[] = [];
    const bucket = destination === "recipe" ? "recipe-videos" : "exercise-videos";

    for (let i = 0; i < videos.length; i++) {
      const v = videos[i];
      try {
        const videoRes = await fetch(v.url);
        if (!videoRes.ok) {
          errors.push(`Vídeo ${i + 1}: HTTP ${videoRes.status}`);
          continue;
        }
        const buf = new Uint8Array(await videoRes.arrayBuffer());

        if (buf.byteLength < 1024) {
          errors.push(`Vídeo ${i + 1}: arquivo vazio`);
          continue;
        }

        const path = `${userId}/instagram-${shortcode}-${i + 1}-${Date.now()}.mp4`;
        const { error: upErr } = await admin.storage
          .from(bucket)
          .upload(path, buf, { contentType: "video/mp4", upsert: false });

        if (upErr) {
          errors.push(`Vídeo ${i + 1}: upload falhou - ${upErr.message}`);
          continue;
        }

        const { data: pub } = admin.storage
          .from(bucket)
          .getPublicUrl(path);

        const baseName = name_prefix?.trim() || `Instagram ${shortcode}`;
        const exName =
          videos.length > 1 ? `${baseName} (${i + 1})` : baseName;

        if (destination === "recipe") {
          const { data: recipe, error } = await admin.from("recipes").insert({
            user_id: userId, name: exName.slice(0, 200), source: "instagram", source_url: url,
            video_url: pub.publicUrl, category_id: category_id || null, video_resolution: Number(quality ?? '720'),
          }).select("id,name,video_url").single();
          if (error) {
            await admin.storage.from(bucket).remove([path]);
            errors.push(`Vídeo ${i + 1}: falha ao salvar receita`);
          } else created.push(recipe);
          continue;
        }

        const { data: ex, error: insErr } = await admin
          .from("exercise_library")
          .insert({
            user_id: userId,
            name: exName,
            image_urls: [],
            default_sets: 3,
            default_reps: 12,
            video_type: "upload",
            video_url: pub.publicUrl,
            video_start_seconds: null,
            video_end_seconds: null,
            category_id: category_id || null,
            is_global: isMaster,
            clinic_id: null,
            ...instagramAnalysisOptions(mark_exercises, full_video),
          })
          .select()
          .single();

        if (insErr) {
          errors.push(`Vídeo ${i + 1}: ${insErr.message}`);
          continue;
        }

        // Garante vínculo na tabela de junção (UI lê category_ids dali)
        if (category_id) {
          const { error: linkErr } = await admin
            .from("exercise_library_categories")
            .insert({ exercise_id: ex.id, category_id });
          if (linkErr) {
            console.warn(`Falha ao vincular categoria do vídeo ${i + 1}:`, linkErr.message);
          }
        }

        created.push({
          id: ex.id,
          name: ex.name,
          video_url: pub.publicUrl,
        });
      } catch (e) {
        errors.push(`Vídeo ${i + 1}: ${(e as Error).message}`);
      }
    }

    return json(200, {
      success: created.length > 0,
      created_count: created.length,
      total_videos: videos.length,
      created,
      errors,
    });
  } catch (e) {
    console.error("import-instagram error:", e);
    return json(500, { error: (e as Error).message });
  }
});
