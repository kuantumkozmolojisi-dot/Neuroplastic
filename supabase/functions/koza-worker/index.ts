import "jsr:@supabase/functions-js/edge-runtime.d.ts";

type Adapter = "wikipedia_tr" | "wikipedia_en" | "openalex" | "crossref" | "arxiv";
type Source = {
  id: string; adapter: Adapter; kind: "akademik" | "ansiklopedi"; title: string; url: string;
  authors?: string[]; venue?: string; doi?: string; publishedYear?: number; citationCount?: number;
  excerpt: string; depth: "baslik_ozet" | "genis_metin"; fullTextAccess: "ozet" | "metadata";
  credibilityScore: number; credibilityNote: string; retrievedAt: number; outdated: boolean;
  metadata: Record<string, unknown>;
};
type TaskRow = {
  id: string; user_id: string; topic: string; adapters: Adapter[]; attempts: number; max_retries: number;
  priority: number; task_state: Record<string, unknown>;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

const cleanText = (value: unknown, max = 1400): string => {
  const text = String(value ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, max);
};

async function fetchJson(url: string, timeoutMs = 10000, headers: HeadersInit = {}): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "KozaResearch/4.6 (source-linked educational research)", ...headers },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url: string, timeoutMs = 10000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "KozaResearch/4.6 (source-linked educational research)" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

function credibility(params: {kind: "akademik" | "ansiklopedi"; doi?: string; citations?: number; year?: number; url: string}) {
  const yearNow = new Date().getUTCFullYear();
  let score = params.kind === "akademik" ? 70 : 62;
  if (params.doi) score += 10;
  if (params.url.startsWith("https://")) score += 4;
  if (params.citations && params.citations > 0) score += Math.min(12, Math.round(Math.log10(params.citations + 1) * 4));
  const outdated = typeof params.year === "number" && yearNow - params.year > 12;
  if (typeof params.year === "number" && yearNow - params.year <= 5) score += 6;
  if (outdated) score -= 8;
  return {score: Math.max(20, Math.min(98, score)), outdated};
}

function reconstructAbstract(index?: Record<string, number[]> | null): string {
  if (!index) return "";
  const pairs: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const pos of positions ?? []) pairs.push([pos, word]);
  }
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.slice(0, 180).map((pair) => pair[1]).join(" ");
}

function makeSource(adapter: Adapter, params: {
  title: string; url: string; excerpt: string; year?: number; doi?: string; citations?: number;
  authors?: string[]; venue?: string; metadata?: Record<string, unknown>;
}): Source {
  const kind = adapter.startsWith("wikipedia") ? "ansiklopedi" : "akademik";
  const score = credibility({kind, doi: params.doi, citations: params.citations, year: params.year, url: params.url});
  const excerpt = cleanText(params.excerpt, 1400);
  return {
    id: `${adapter}-${params.url}`,
    adapter, kind, title: cleanText(params.title, 240) || "Başlıksız kaynak",
    url: params.url, authors: params.authors?.slice(0, 5), venue: params.venue, doi: params.doi,
    publishedYear: params.year, citationCount: params.citations, excerpt,
    depth: excerpt.length >= 260 ? "genis_metin" : "baslik_ozet",
    fullTextAccess: excerpt.length >= 260 ? "ozet" : "metadata",
    credibilityScore: score.score,
    credibilityNote: [kind === "akademik" ? "akademik kayıt" : "ansiklopedi", params.doi ? "DOI mevcut" : "", params.citations ? `${params.citations} atıf` : "", params.year ? String(params.year) : "", score.outdated ? "12 yıldan eski" : ""].filter(Boolean).join(" · "),
    retrievedAt: Date.now(), outdated: score.outdated,
    metadata: params.metadata ?? {},
  };
}

async function searchWikipedia(query: string, lang: "tr" | "en"): Promise<Source[]> {
  const host = lang === "tr" ? "tr.wikipedia.org" : "en.wikipedia.org";
  const search = await fetchJson(`https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=3`);
  const hits = (search?.query?.search ?? []).slice(0, 3);
  const sources: Source[] = [];
  for (const hit of hits) {
    const title = String(hit.title ?? "");
    if (!title) continue;
    try {
      const summary = await fetchJson(`https://${host}/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
      const pageUrl = summary?.content_urls?.desktop?.page ?? `https://${host}/wiki/${encodeURIComponent(title.replace(/\s+/g, "_"))}`;
      sources.push(makeSource(lang === "tr" ? "wikipedia_tr" : "wikipedia_en", {
        title: summary?.title ?? title,
        url: pageUrl,
        excerpt: summary?.extract ?? hit.snippet ?? "",
        year: summary?.timestamp ? Number(String(summary.timestamp).slice(0, 4)) : undefined,
        metadata: {language: lang, pageId: summary?.pageid ?? null},
      }));
    } catch {
      const snippet = cleanText(hit.snippet);
      if (snippet) sources.push(makeSource(lang === "tr" ? "wikipedia_tr" : "wikipedia_en", {
        title, url: `https://${host}/wiki/${encodeURIComponent(title.replace(/\s+/g, "_"))}`,
        excerpt: snippet, metadata: {language: lang},
      }));
    }
  }
  return sources;
}

async function searchOpenAlex(query: string): Promise<Source[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=4&select=id,title,publication_year,cited_by_count,doi,authorships,primary_location,abstract_inverted_index`;
  const data = await fetchJson(url);
  return (data?.results ?? []).slice(0, 4).flatMap((work: any) => {
    const target = work?.doi || work?.id;
    if (!target || !String(target).startsWith("https://")) return [];
    const title = cleanText(work?.title ?? query, 240);
    const excerpt = reconstructAbstract(work?.abstract_inverted_index) || `${title} başlıklı akademik kayıt (${work?.publication_year ?? "tarih belirtilmemiş"}).`;
    return [makeSource("openalex", {
      title, url: target, excerpt, year: work?.publication_year,
      doi: work?.doi, citations: work?.cited_by_count,
      authors: (work?.authorships ?? []).map((a: any) => a?.author?.display_name).filter(Boolean).slice(0, 5),
      venue: work?.primary_location?.source?.display_name,
      metadata: {openAlexId: work?.id ?? null},
    })];
  });
}

async function searchCrossref(query: string): Promise<Source[]> {
  const url = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=4`;
  const data = await fetchJson(url, 10000, { "User-Agent": "KozaResearch/4.6 (mailto:research@koza.invalid)" });
  return (data?.message?.items ?? []).slice(0, 4).flatMap((item: any) => {
    const doi = item?.DOI;
    const target = item?.URL ?? (doi ? `https://doi.org/${doi}` : "");
    if (!target || !String(target).startsWith("https://")) return [];
    const year = item?.issued?.["date-parts"]?.[0]?.[0];
    const title = item?.title?.[0] ?? query;
    const abstract = item?.abstract ?? `${title} — ${item?.["container-title"]?.[0] ?? "Crossref bilimsel kaydı"} (${year ?? "tarihsiz"}).`;
    return [makeSource("crossref", {
      title, url: target, excerpt: abstract, year, doi,
      citations: item?.["is-referenced-by-count"],
      authors: (item?.author ?? []).map((a: any) => `${a?.given ?? ""} ${a?.family ?? ""}`.trim()).filter(Boolean).slice(0, 5),
      venue: item?.["container-title"]?.[0],
      metadata: {publisher: item?.publisher ?? null, type: item?.type ?? null},
    })];
  });
}

function xmlTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? cleanText(match[1], 1400) : "";
}

async function searchArxiv(query: string): Promise<Source[]> {
  const xml = await fetchText(`https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=3`);
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].map((m) => m[1]).slice(0, 3);
  return entries.flatMap((entry) => {
    const id = xmlTag(entry, "id");
    const title = xmlTag(entry, "title");
    const summary = xmlTag(entry, "summary");
    const published = xmlTag(entry, "published");
    const year = published ? Number(published.slice(0, 4)) : undefined;
    const authors = [...entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi)]
      .map((m) => cleanText(m[1], 100)).slice(0, 5);
    if (!id.startsWith("https://") || !title) return [];
    return [makeSource("arxiv", {title, url: id, excerpt: summary, year, authors, metadata: {sourceType: "arXiv preprint"}})];
  });
}

async function collectSources(topic: string, adapters: Adapter[]): Promise<{sources: Source[]; errors: string[]}> {
  const all: Source[] = [];
  const errors: string[] = [];
  const chosen = adapters.length ? adapters : ["wikipedia_tr", "openalex", "crossref", "wikipedia_en"] as Adapter[];
  for (const adapter of [...new Set(chosen)].slice(0, 5)) {
    try {
      let found: Source[] = [];
      if (adapter === "wikipedia_tr") found = await searchWikipedia(topic, "tr");
      else if (adapter === "wikipedia_en") found = await searchWikipedia(topic, "en");
      else if (adapter === "openalex") found = await searchOpenAlex(topic);
      else if (adapter === "crossref") found = await searchCrossref(topic);
      else if (adapter === "arxiv") found = await searchArxiv(topic);
      all.push(...found);
    } catch (error) {
      errors.push(`${adapter}: ${error instanceof Error ? error.message : "kaynak hatası"}`);
    }
  }
  const seen = new Set<string>();
  const sources = all.filter((source) => {
    if (seen.has(source.url)) return false;
    seen.add(source.url);
    return source.excerpt.length > 20;
  }).slice(0, 15);
  return {sources, errors};
}

async function digest(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function rpc<T>(name: string, body: Record<string, unknown>, url: string, anonKey: string): Promise<T> {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${name} failed (${response.status}): ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) as T : null as T;
}

function makeTaskResult(task: TaskRow, sources: Source[], errors: string[], elapsedMs: number) {
  const now = Date.now();
  const claims = sources.slice(0, 12).map((source) => {
    const sentence = source.excerpt.split(/(?<=[.!?])\s+/).find((part) => part.trim().length >= 35) ?? source.excerpt;
    return {
      text: cleanText(sentence, 280) || `${source.title} hakkında kaynak kaydı bulundu.`,
      sourceUrl: source.url,
      evidenceExcerpt: source.excerpt.slice(0, 700),
      confidence: 0.45,
    };
  });
  const titles = sources.slice(0, 8).map((source, i) => `[${i + 1}] ${source.title} — ${source.url}`);
  const snippets = sources.slice(0, 4).map((source, i) => `[${i + 1}] ${source.excerpt.slice(0, 360)}`);
  const summary = [
    `“${task.topic}” konusu için ${sources.length} benzersiz kaynak kaydı tarandı.`,
    snippets.join("\n\n"),
    "Kaynak listesi:",
    titles.join("\n"),
    errors.length ? `Erişilemeyen kaynaklar: ${errors.join("; ")}.` : "",
    "Değerlendirme notu: Bu çıktı kaynak özeti ve otomatik çıkarılmış hipotezlerden oluşur. Kaynakların tam metni her durumda okunmamıştır; iddialar bağımsız uzman doğrulaması yapılmış kesin bilgi olarak sunulmaz.",
  ].filter(Boolean).join("\n\n");

  const concepts = new Map<string, number>();
  const stop = new Set(["olarak","için","olan","daha","gibi","sonra","üzerine","this","that","with","from","were","have","which","their","about","study","using","between","these","those"]);
  for (const source of sources) {
    for (const word of `${source.title} ${source.excerpt}`.match(/[\p{L}]{5,}/gu) ?? []) {
      const key = word.toLocaleLowerCase("tr-TR");
      if (stop.has(key) || key === task.topic.toLocaleLowerCase("tr-TR")) continue;
      concepts.set(key, (concepts.get(key) ?? 0) + 1);
    }
  }
  const learnedConceptLabels = [...concepts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([word])=>word);
  const existingSteps = Array.isArray(task.task_state.pipelineSteps) ? task.task_state.pipelineSteps as any[] : [];
  const roles = existingSteps.length ? existingSteps : [
    {stepNumber:1,label:"Kaynak tarama ve toplama",agent:"arastirma",status:"bekliyor",detail:""},
    {stepNumber:2,label:"Kaynak/metadata kontrolü",agent:"dogrulama",status:"bekliyor",detail:""},
    {stepNumber:3,label:"Sonuçları hafızaya kaydetme",agent:"hafiza",status:"bekliyor",detail:""},
  ];
  const pipelineSteps = roles.map((step) => {
    if (step.agent === "arastirma" || step.agent === "ana_ajan") {
      return {...step, status:"tamamlandi", detail:`${sources.length} kaynak kaydı toplandı; sonuçlar PostgreSQL'e kaydedildi.`, durationMs:elapsedMs};
    }
    if (step.agent === "dogrulama") {
      return {...step, status:"atlandi", detail:"Kaynak metadata ve bağlantı biçimi kontrol edildi; bağımsız içerik doğrulaması bu işçi sürümünde yapılmadı."};
    }
    return {...step, status:"atlandi", detail:"Bu uzman ajan adımı mevcut anahtarsız işçi sürümünde otomatik çalıştırılmadı."};
  });
  const taskState = {
    ...task.task_state,
    id: task.task_state.id ?? task.id,
    topic: task.topic,
    status: "tamamlandi",
    sources,
    extractedClaims: claims.map((claim, index) => ({
      id: `claim-${index+1}`, text: claim.text, kind:"iddia", sourceTitle:sources[index]?.title ?? "",
      sourceUrl:claim.sourceUrl, sourceDepth:sources[index]?.depth ?? "baslik_ozet", status:"hipotez",
    })),
    learnedConceptLabels,
    synthesizedSummary: summary,
    contradictions: [],
    followUpQuestions: [
      `“${task.topic}” hakkındaki temel iddialar birincil kaynakların tam metninde doğrulanıyor mu?`,
      "Farklı kaynaklar yöntem, örneklem veya tarih bakımından birbiriyle uyumlu mu?",
      "En yeni çalışmalar önceki bulguları nasıl güncelliyor?",
    ],
    pipelineSteps,
    attempts: task.attempts,
    lastDurationMs: elapsedMs,
    comprehensionDepth: sources.some((source) => source.depth === "genis_metin") ? "derin_metin" : "yuzeysel",
    updatedAt: now,
    lastStepAt: now,
  };
  return {taskState, claims, pipelineSteps, summary};
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", {headers:corsHeaders});
  if (request.method === "GET") {
    return Response.json({service:"koza-worker", status:"ready", mode:"keyless-source-research"}, {headers:corsHeaders});
  }
  if (request.method !== "POST") return Response.json({error:"method_not_allowed"}, {status:405, headers:corsHeaders});

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) {
    return Response.json({error:"worker_environment_missing"}, {status:500, headers:corsHeaders});
  }
  const payload = await request.json().catch(() => ({}));
  const token = typeof payload?.workerToken === "string" ? payload.workerToken : "";
  if (!token) return Response.json({error:"unauthorized"}, {status:401, headers:corsHeaders});

  try {
    const authorized = await rpc<boolean>("koza_worker_authorized", {p_token:token}, supabaseUrl, anonKey);
    if (authorized !== true) return Response.json({error:"unauthorized"}, {status:401, headers:corsHeaders});

    const task = await rpc<TaskRow | null>("koza_worker_claim_task", {p_token:token}, supabaseUrl, anonKey);
    if (!task) return Response.json({ok:true, processed:0}, {headers:corsHeaders});

    const started = Date.now();
    try {
      const {sources, errors} = await collectSources(task.topic, task.adapters ?? []);
      if (!sources.length) throw new Error(errors.join(" | ") || "Seçilen açık kaynaklardan sonuç alınamadı.");
      const elapsedMs = Date.now() - started;
      const {taskState, claims, summary} = makeTaskResult(task, sources, errors, elapsedMs);
      const runRows = [
        {agent:"arastirma", action:"source_search", outcome:`${sources.length} kaynak kaydı toplandı.`, ok:true, durationMs:elapsedMs,
          detail:{adapters:task.adapters ?? [], sourceCount:sources.length, errors}},
        {agent:"dogrulama", action:"metadata_sanity_check", outcome:"Kaynak URL, başlık ve alıntı alanları biçimsel olarak kontrol edildi; içerik doğrulaması yapılmadı.", ok:true,
          durationMs:0, detail:{verifiedContent:false, claimCount:claims.length}},
      ];
      const finish = await rpc("koza_worker_finish_task", {
        p_token:token, p_task_id:task.id, p_task_state:taskState,
        p_sources:await Promise.all(sources.map(async (source) => ({
          url:source.url, title:source.title, adapter:source.adapter, depth:source.depth,
          fullTextAccess:source.fullTextAccess, excerpt:source.excerpt,
          contentHash:await digest(source.url + "\n" + source.excerpt),
          metadata:{authors:source.authors ?? [], venue:source.venue ?? null, doi:source.doi ?? null,
            publishedYear:source.publishedYear ?? null, citationCount:source.citationCount ?? null,
            credibilityScore:source.credibilityScore, credibilityNote:source.credibilityNote,
            outdated:source.outdated, retrievalMode:"metadata-and-abstract-only"},
        }))),
        p_claims:claims, p_agent_runs:runRows,
      }, supabaseUrl, anonKey);
      return Response.json({ok:true, processed:1, taskId:task.id, sourceCount:sources.length, finish, summaryPreview:summary.slice(0,300)}, {headers:corsHeaders});
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown_worker_error";
      const failed = await rpc("koza_worker_fail_task", {p_token:token, p_task_id:task.id, p_error:message}, supabaseUrl, anonKey);
      return Response.json({ok:false, processed:1, taskId:task.id, error:message, failed}, {status:200, headers:corsHeaders});
    }
  } catch (error) {
    return Response.json({error:error instanceof Error ? error.message : "worker_error"}, {status:500, headers:corsHeaders});
  }
});
