import {SourceKind, WebSourceRecord} from './types';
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

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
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
  const res = await fetchWithTimeout(url, 9000);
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
      excerpt: clean.slice(0, 560),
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
  const res = await fetchWithTimeout(url, 9000);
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
      excerpt: clean.slice(0, 520),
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
export async function searchWikipedia(
  query: string,
  lang: 'tr' | 'en' = 'tr',
  limit = 2,
): Promise<WebSourceRecord[]> {
  const host = lang === 'tr' ? 'tr.wikipedia.org' : 'en.wikipedia.org';
  const searchUrl = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*&srlimit=${limit}`;
  const res = await fetchWithTimeout(searchUrl, 8000);
  if (!res.ok) throw new Error(`Wikipedia (${lang}) HTTP ${res.status}`);
  const data = (await res.json()) as {
    query?: {search?: Array<{title: string; snippet: string; timestamp?: string}>};
  };
  const now = Date.now();
  const out: WebSourceRecord[] = [];
  for (const hit of data.query?.search || []) {
    let excerptText = hit.snippet;
    let pageUrl = `https://${host}/wiki/${encodeURIComponent(hit.title.replace(/\s+/g, '_'))}`;
    let pubYear: number | undefined = hit.timestamp ? Number(hit.timestamp.slice(0, 4)) : undefined;

    try {
      const sumRes = await fetchWithTimeout(
        `https://${host}/api/rest_v1/page/summary/${encodeURIComponent(hit.title)}`,
        6000,
      );
      if (sumRes.ok) {
        const sumData = (await sumRes.json()) as {
          extract?: string;
          timestamp?: string;
          content_urls?: {desktop?: {page?: string}};
        };
        if (sumData.extract) excerptText = sumData.extract;
        if (sumData.content_urls?.desktop?.page && isSafeExternalUrl(sumData.content_urls.desktop.page)) {
          pageUrl = sumData.content_urls.desktop.page;
        }
        if (sumData.timestamp) pubYear = Number(sumData.timestamp.slice(0, 4)) || pubYear;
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
    out.push({
      id: makeSourceId(`wp_${lang}`, pageUrl),
      adapter: lang === 'tr' ? 'wikipedia_tr' : 'wikipedia_en',
      kind: 'ansiklopedi',
      title: sanitizeExternalText(hit.title).clean,
      url: pageUrl,
      venue: lang === 'tr' ? 'Vikipedi (Türkçe)' : 'Wikipedia (English)',
      publishedYear: pubYear,
      excerpt: clean.slice(0, 560),
      credibilityScore: cred.score,
      credibilityNote: cred.note,
      retrievedAt: now,
      outdated: cred.outdated,
      sanitizedNote: flagged ? 'Güvenilmeyen dış yönerge filtrelendi.' : undefined,
    });
  }
  return out;
}

export type WebAdapterId = 'wikipedia_tr' | 'wikipedia_en' | 'openalex' | 'crossref';

export async function runMultiSourceWebSearch(
  query: string,
  adapters: WebAdapterId[] = ['wikipedia_tr', 'openalex', 'crossref', 'wikipedia_en'],
): Promise<{sources: WebSourceRecord[]; errors: string[]}> {
  const errors: string[] = [];
  const tasks = adapters.map(async (ad) => {
    try {
      if (ad === 'wikipedia_tr') return await searchWikipedia(query, 'tr', 2);
      if (ad === 'wikipedia_en') return await searchWikipedia(query, 'en', 2);
      if (ad === 'openalex') return await searchOpenAlex(query, 2);
      return await searchCrossref(query, 2);
    } catch (err) {
      errors.push(`${ad}: ${err instanceof Error ? err.message : String(err)}`);
      return [] as WebSourceRecord[];
    }
  });
  const settled = await Promise.all(tasks);
  const dedup = new Map<string, WebSourceRecord>();
  for (const list of settled) {
    for (const s of list) {
      if (!dedup.has(s.url)) dedup.set(s.url, s);
    }
  }
  const sources = Array.from(dedup.values()).sort((a, b) => b.credibilityScore - a.credibilityScore);
  return {sources, errors};
}
