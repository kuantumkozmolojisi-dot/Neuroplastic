import {SourceKind, WebSourceRecord} from './types';
import {foldTurkish, tokenizeRaw} from './turkishNlp';
import {isSafeExternalUrl, sanitizeExternalText} from './securityManager';

/**
 * Deterministic source credibility evaluator — ZERO random scores!
 * Evaluates source type, peer-review/DOI presence, citation impact, and recency.
 */
export function evaluateSourceCredibility(params: {
  kind: SourceKind;
  doi?: string;
  citationCount?: number;
  publishedYear?: number;
  venue?: string;
  url: string;
}): {score: number; note: string; outdated: boolean} {
  let score = 40;
  const reasons: string[] = [];
  const currentYear = new Date().getFullYear();

  if (params.kind === 'akademik') {
    score += 30;
    reasons.push('akademik yayın');
  } else if (params.kind === 'resmi') {
    score += 28;
    reasons.push('resmî kaynak');
  } else if (params.kind === 'ansiklopedi') {
    score += 18;
    reasons.push('açık ansiklopedi');
  } else {
    score += 8;
    reasons.push('kullanıcı notu');
  }

  if (params.doi) {
    score += 10;
    reasons.push('DOI kayıtlı');
  }
  if (params.url.startsWith('https://')) {
    score += 4;
  }
  if (params.url.includes('.edu') || params.url.includes('.gov') || params.url.includes('doi.org')) {
    score += 8;
    reasons.push('üniversite/resmî alan adı');
  }
  if (typeof params.citationCount === 'number' && params.citationCount > 0) {
    const citBoost = Math.min(12, Math.round(Math.log10(params.citationCount + 1) * 4));
    score += citBoost;
    reasons.push(`${params.citationCount} atıf`);
  }

  let outdated = false;
  if (typeof params.publishedYear === 'number') {
    const age = currentYear - params.publishedYear;
    if (age <= 5) {
      score += 6;
      reasons.push(`güncel (${params.publishedYear})`);
    } else if (age > 12) {
      score -= 8;
      outdated = true;
      reasons.push(`eski tarih (${params.publishedYear})`);
    } else {
      reasons.push(`${params.publishedYear}`);
    }
  }

  return {
    score: Math.max(15, Math.min(98, score)),
    note: reasons.join(' · '),
    outdated,
  };
}

function reconstructOpenAlexAbstract(index?: Record<string, number[]> | null): string {
  if (!index || typeof index !== 'object') return '';
  const pairs: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      pairs.push([pos, word]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.slice(0, 120).map((p) => p[1]).join(' ');
}

function makeSourceId(prefix: string, seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${prefix}-${(h >>> 0).toString(36)}`;
}

async function fetchWithTimeout(url: string, timeoutMs = 4200): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {signal: controller.signal});
  } finally {
    clearTimeout(timer);
  }
}

/**
 * REAL Zero-Key Academic Search Adapter: OpenAlex peer-reviewed works API
 */
export async function searchOpenAlex(query: string, limit = 3): Promise<WebSourceRecord[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}&select=id,title,publication_year,cited_by_count,doi,authorships,primary_location,abstract_inverted_index`;
  const res = await fetchWithTimeout(url, 4200);
  if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      title?: string;
      publication_year?: number;
      cited_by_count?: number;
      doi?: string;
      authorships?: Array<{author?: {display_name?: string}}>;
      primary_location?: {source?: {display_name?: string}};
      abstract_inverted_index?: Record<string, number[]> | null;
    }>;
  };
  const now = Date.now();
  const items: WebSourceRecord[] = [];
  for (const r of data.results || []) {
    const targetUrl = r.doi || r.id || '';
    if (!targetUrl || !isSafeExternalUrl(targetUrl)) continue;
    const rawTitle = r.title || query;
    const rawAbstract =
      reconstructOpenAlexAbstract(r.abstract_inverted_index) ||
      `${rawTitle} başlıklı akademik çalışma (${r.publication_year || 'tarihsiz'}).`;
    const {clean, flagged} = sanitizeExternalText(rawAbstract);
    const cred = evaluateSourceCredibility({
      kind: 'akademik',
      doi: r.doi,
      citationCount: r.cited_by_count,
      publishedYear: r.publication_year,
      venue: r.primary_location?.source?.display_name,
      url: targetUrl,
    });
    items.push({
      id: makeSourceId('oa', targetUrl),
      adapter: 'openalex',
      kind: 'akademik',
      title: sanitizeExternalText(rawTitle).clean,
      url: targetUrl,
      authors: (r.authorships || [])
        .map((a) => a.author?.display_name)
        .filter((n): n is string => Boolean(n))
        .slice(0, 3),
      venue: r.primary_location?.source?.display_name,
      doi: r.doi,
      publishedYear: r.publication_year,
      citationCount: r.cited_by_count,
      excerpt: clean.slice(0, 1200),
      depth: clean.length >= 260 ? 'genis_metin' : 'baslik_ozet',
      credibilityScore: cred.score,
      credibilityNote: cred.note,
      retrievedAt: now,
      outdated: cred.outdated,
      sanitizedNote: flagged ? 'Güvenilmeyen dış yönerge filtrelendi.' : undefined,
    });
  }
  return items;
}

/**
 * REAL Zero-Key Academic DOI Adapter: Crossref Works API
 */
export async function searchCrossref(query: string, limit = 2): Promise<WebSourceRecord[]> {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${limit}`;
  const res = await fetchWithTimeout(url, 4200);
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  const data = (await res.json()) as {
    message?: {
      items?: Array<{
        title?: string[];
        DOI?: string;
        URL?: string;
        author?: Array<{given?: string; family?: string}>;
        'container-title'?: string[];
        'is-referenced-by-count'?: number;
        abstract?: string;
        issued?: {'date-parts'?: number[][]};
      }>;
    };
  };
  const now = Date.now();
  const out: WebSourceRecord[] = [];
  for (const it of data.message?.items || []) {
    const link = it.URL || (it.DOI ? `https://doi.org/${it.DOI}` : '');
    if (!link || !isSafeExternalUrl(link)) continue;
    const year = it.issued?.['date-parts']?.[0]?.[0];
    const title = it.title?.[0] || query;
    const rawExcerpt =
      it.abstract || `${title} — ${it['container-title']?.[0] || 'Crossref bilimsel kayıt'} (${year || 'tarihsiz'}).`;
    const {clean, flagged} = sanitizeExternalText(rawExcerpt);
    const cred = evaluateSourceCredibility({
      kind: 'akademik',
      doi: it.DOI,
      citationCount: it['is-referenced-by-count'],
      publishedYear: year,
      venue: it['container-title']?.[0],
      url: link,
    });
    out.push({
      id: makeSourceId('cr', link),
      adapter: 'crossref',
      kind: 'akademik',
      title: sanitizeExternalText(title).clean,
      url: link,
      authors: (it.author || [])
        .map((a) => `${a.given || ''} ${a.family || ''}`.trim())
        .filter(Boolean)
        .slice(0, 3),
      venue: it['container-title']?.[0],
      doi: it.DOI,
      publishedYear: year,
      citationCount: it['is-referenced-by-count'],
      excerpt: clean.slice(0, 1000),
      depth: it.abstract && clean.length >= 220 ? 'genis_metin' : 'baslik_ozet',
      credibilityScore: cred.score,
      credibilityNote: cred.note,
      retrievedAt: now,
      outdated: cred.outdated,
      sanitizedNote: flagged ? 'Güvenilmeyen dış yönerge filtrelendi.' : undefined,
    });
  }
  return out;
}

/**
 * REAL Zero-Key Encyclopedia Adapter: Wikipedia Search + REST Summary (TR or EN)
 */
function cleanWikiProse(text: string): string {
  return text
    .replace(/<\/(?:p|li|h[1-6]|div|tr)>/gi, '. ')
    .replace(/<br\s*\/?>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/={2,}\s*[^=\n]+\s*={2,}/g, '. ')
    .replace(/\[\d+\]|\[kaynak belirtilmeli\]|\[citation needed\]/gi, '')
    .replace(/\r?\n+/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function searchWikipedia(
  query: string,
  lang: 'tr' | 'en' = 'tr',
  limit = 2,
): Promise<WebSourceRecord[]> {
  const host = lang === 'tr' ? 'tr.wikipedia.org' : 'en.wikipedia.org';
  const fetchLimit = Math.max(limit * 2, 4);
  const searchUrl = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*&srlimit=${fetchLimit}`;
  const res = await fetchWithTimeout(searchUrl, 3800);
  if (!res.ok) throw new Error(`Wikipedia (${lang}) HTTP ${res.status}`);
  const data = (await res.json()) as {
    query?: {search?: Array<{title: string; snippet: string; timestamp?: string}>};
  };
  const now = Date.now();
  const qFold = foldTurkish(query.trim());
  const rawHits = data.query?.search || [];

  // Filter out disambiguation pages when real encyclopedia entries exist, and sort exact title match first
  const nonDisambig = rawHits.filter(
    (h) => !/(anlam ayrimi|disambiguation)/i.test(foldTurkish(h.title)),
  );
  const candidateHits = (nonDisambig.length > 0 ? nonDisambig : rawHits)
    .slice()
    .sort((a, b) => {
      const ta = foldTurkish(a.title);
      const tb = foldTurkish(b.title);
      const sa =
        ta === qFold
          ? 100
          : ta.startsWith(`${qFold} (`) || ta.startsWith(`${qFold} `)
            ? 75
            : ta.includes(qFold)
              ? 40
              : 0;
      const sb =
        tb === qFold
          ? 100
          : tb.startsWith(`${qFold} (`) || tb.startsWith(`${qFold} `)
            ? 75
            : tb.includes(qFold)
              ? 40
              : 0;
      return sb - sa;
    })
    .slice(0, limit);

  // Fetch page extracts in parallel to keep total Wikipedia latency minimal
  const out = await Promise.all(
    candidateHits.map(async (hit): Promise<WebSourceRecord> => {
      let excerptText = cleanWikiProse(hit.snippet);
      let pageUrl = `https://${host}/wiki/${encodeURIComponent(hit.title.replace(/\s+/g, '_'))}`;
      let pubYear: number | undefined = hit.timestamp ? Number(hit.timestamp.slice(0, 4)) : undefined;

      try {
        const richUrl = `https://${host}/w/api.php?action=query&prop=extracts|info&inprop=url&explaintext=1&exchars=1600&titles=${encodeURIComponent(hit.title)}&format=json&origin=*`;
        const richRes = await fetchWithTimeout(richUrl, 3600);
        if (richRes.ok) {
          const richData = (await richRes.json()) as {
            query?: {pages?: Record<string, {extract?: string; fullurl?: string}>};
          };
          const pages = Object.values(richData.query?.pages || {});
          const cleanedExtract = pages[0]?.extract ? cleanWikiProse(pages[0].extract) : '';
          if (cleanedExtract.length > excerptText.length) {
            excerptText = cleanedExtract;
          }
          if (pages[0]?.fullurl && isSafeExternalUrl(pages[0].fullurl)) {
            pageUrl = pages[0].fullurl;
          }
        } else {
          const sumRes = await fetchWithTimeout(
            `https://${host}/api/rest_v1/page/summary/${encodeURIComponent(hit.title)}`,
            3200,
          );
          if (sumRes.ok) {
            const sumData = (await sumRes.json()) as {
              extract?: string;
              timestamp?: string;
              content_urls?: {desktop?: {page?: string}};
            };
            if (sumData.extract) excerptText = cleanWikiProse(sumData.extract);
            if (sumData.content_urls?.desktop?.page && isSafeExternalUrl(sumData.content_urls.desktop.page)) {
              pageUrl = sumData.content_urls.desktop.page;
            }
            if (sumData.timestamp) pubYear = Number(sumData.timestamp.slice(0, 4)) || pubYear;
          }
        }
      } catch {
        // keep search snippet if summary endpoint fails
      }

      const {clean, flagged} = sanitizeExternalText(excerptText);
      const cred = evaluateSourceCredibility({
        kind: 'ansiklopedi',
        publishedYear: pubYear,
        url: pageUrl,
      });
      return {
        id: makeSourceId(`wp_${lang}`, pageUrl),
        adapter: lang === 'tr' ? 'wikipedia_tr' : 'wikipedia_en',
        kind: 'ansiklopedi',
        title: sanitizeExternalText(hit.title).clean,
        url: pageUrl,
        venue: lang === 'tr' ? 'Vikipedi (Türkçe)' : 'Wikipedia (English)',
        publishedYear: pubYear,
        excerpt: clean.slice(0, 1400),
        depth: clean.length >= 300 ? 'genis_metin' : 'baslik_ozet',
        credibilityScore: cred.score,
        credibilityNote: cred.note,
        retrievedAt: now,
        outdated: cred.outdated,
        sanitizedNote: flagged ? 'Güvenilmeyen dış yönerge filtrelendi.' : undefined,
      };
    }),
  );

  return out;
}

/**
 * REAL Zero-Key Scientific Preprint Adapter: arXiv Atom API
 * (Physics, Mathematics, CS, Biology, Astronomy)
 */
export async function searchArxiv(query: string, limit = 2): Promise<WebSourceRecord[]> {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${limit}&sortBy=relevance&sortOrder=descending`;
  const res = await fetchWithTimeout(url, 8500);
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const now = Date.now();
  const items: WebSourceRecord[] = [];

  for (const entry of entries) {
    const idMatch = entry.match(/<id>([\s\S]*?)<\/id>/);
    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
    const summaryMatch = entry.match(/<summary>([\s\S]*?)<\/summary>/);
    const publishedMatch = entry.match(/<published>(\d{4})/);
    const authorMatches = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) => m[1].trim());

    const link = idMatch ? idMatch[1].trim().replace(/^http:\/\//, 'https://') : '';
    if (!link || !isSafeExternalUrl(link)) continue;
    const rawTitle = (titleMatch?.[1] || query).replace(/\s+/g, ' ').trim();
    const rawSummary = (summaryMatch?.[1] || rawTitle).replace(/\s+/g, ' ').trim();
    const pubYear = publishedMatch ? Number(publishedMatch[1]) : undefined;
    const {clean, flagged} = sanitizeExternalText(rawSummary);
    const cred = evaluateSourceCredibility({
      kind: 'akademik',
      publishedYear: pubYear,
      venue: 'arXiv Preprint',
      url: link,
    });

    items.push({
      id: makeSourceId('ax', link),
      adapter: 'arxiv',
      kind: 'akademik',
      title: sanitizeExternalText(rawTitle).clean,
      url: link,
      authors: authorMatches.slice(0, 3),
      venue: 'arXiv (Preprint)',
      publishedYear: pubYear,
      excerpt: clean.slice(0, 1200),
      depth: clean.length >= 260 ? 'genis_metin' : 'baslik_ozet',
      credibilityScore: cred.score,
      credibilityNote: cred.note,
      retrievedAt: now,
      outdated: cred.outdated,
      sanitizedNote: flagged ? 'Güvenilmeyen dış yönerge filtrelendi.' : undefined,
    });
  }
  return items;
}

export type WebAdapterId = 'wikipedia_tr' | 'wikipedia_en' | 'openalex' | 'crossref' | 'arxiv';

export function computeTopicRelevance(query: string, source: WebSourceRecord): number {
  const qFold = foldTurkish(query.trim());
  const qTokens = tokenizeRaw(query)
    .map((t) => foldTurkish(t))
    .filter((t) => t.length >= 2);
  if (qTokens.length === 0) return 0;

  const titleFold = foldTurkish(source.title);
  const excerptFold = foldTurkish(source.excerpt);
  const titleMatches = qTokens.filter((t) => titleFold.includes(t)).length;
  const excerptMatches = qTokens.filter((t) => excerptFold.includes(t)).length;
  let score = 0;

  if (titleFold === qFold) score = 100;
  else if (titleFold.startsWith(`${qFold} `)) score = 88;
  else if (qTokens.every((t) => titleFold.includes(t))) score = 76;
  else {
    score += Math.round((titleMatches / qTokens.length) * 54);
    score += Math.round((excerptMatches / qTokens.length) * 28);
  }

  // Prevent short Turkish concepts from matching unrelated acronym papers.
  const trimmedQ = query.trim();
  if (trimmedQ.length >= 2 && trimmedQ.length <= 10 && !/^[A-ZÇĞİÖŞÜ0-9]+$/.test(trimmedQ)) {
    const rawUpperHit = new RegExp(`\\\\b${trimmedQ.toUpperCase()}\\\\b`).test(source.title);
    if (rawUpperHit && source.adapter !== 'wikipedia_tr' && titleMatches === 0) score -= 45;
  }

  if (source.adapter === 'wikipedia_tr' && titleMatches > 0) score += 12;
  if (titleMatches === 0) score = Math.min(score, 35);
  if (source.depth === 'baslik_ozet' && source.excerpt.length < 140) score -= 10;

  return Math.max(0, Math.min(100, score));
}

export function filterRelevantSources(
  query: string,
  sources: WebSourceRecord[],
  minimumRelevance = 40,
): WebSourceRecord[] {
  return sources
    .map((source) => ({source, relevance: computeTopicRelevance(query, source)}))
    .filter((item) => item.relevance >= minimumRelevance)
    .sort((a, b) => b.relevance - a.relevance)
    .map((item) => item.source);
}

export async function runMultiSourceWebSearch(
  query: string,
  adapters: WebAdapterId[] = ['wikipedia_tr', 'openalex', 'crossref', 'wikipedia_en'],
): Promise<{sources: WebSourceRecord[]; errors: string[]}> {
  const errors: string[] = [];
  const collected: WebSourceRecord[] = [];
  let resolvedFastWikiTr = false;

  const adapterTasks = adapters.map(async (ad) => {
    try {
      let res: WebSourceRecord[] = [];
      if (ad === 'wikipedia_tr') {
        res = await searchWikipedia(query, 'tr', 2);
        if (res.length > 0) resolvedFastWikiTr = true;
      } else if (ad === 'wikipedia_en') {
        res = await searchWikipedia(query, 'en', 2);
      } else if (ad === 'openalex') {
        res = await searchOpenAlex(query, 2);
      } else if (ad === 'arxiv') {
        res = await searchArxiv(query, 2);
      } else {
        res = await searchCrossref(query, 2);
      }
      collected.push(...res);
      return res;
    } catch (err) {
      errors.push(`${ad}: ${err instanceof Error ? err.message : String(err)}`);
      return [] as WebSourceRecord[];
    }
  });

  // Race full batch against a snappy deadline so slow academic APIs cannot stall an already-answered query
  const allPromise = Promise.all(adapterTasks);
  const smartDeadline = new Promise<'deadline'>((resolve) => {
    const start = Date.now();
    const timer = setInterval(() => {
      const elapsed = Date.now() - start;
      if ((resolvedFastWikiTr && elapsed >= 1600) || (collected.length > 0 && elapsed >= 3200) || elapsed >= 4800) {
        clearInterval(timer);
        resolve('deadline');
      }
    }, 120);
    void allPromise.finally(() => clearInterval(timer));
  });

  await Promise.race([allPromise, smartDeadline]);

  const dedup = new Map<string, WebSourceRecord>();
  for (const s of collected) {
    if (!dedup.has(s.url)) dedup.set(s.url, s);
  }

  const scored = Array.from(dedup.values()).map((s) => {
    const relevance = computeTopicRelevance(query, s);
    const combined = relevance * 0.72 + s.credibilityScore * 0.28;
    return {source: s, relevance, combined};
  });

  // Fail closed: if no source is actually about the requested topic, return no sources.
  const sources = scored
    .filter((x) => x.relevance >= 40)
    .sort((a, b) => b.combined - a.combined)
    .map((x) => x.source);

  if (sources.length === 0 && collected.length > 0) {
    errors.push('Konu ile yeterli anlamsal eşleşme bulunamadı; alakasız kaynaklar elendi.');
  }

  return {sources, errors};
}
