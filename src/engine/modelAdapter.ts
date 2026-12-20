import {KozaMemoryState, ModelAdapterConfig, WebSourceRecord} from './types';
import {foldTurkish} from './turkishNlp';
import {getTodayDateKey} from './securityManager';

export interface AdapterDescriptor {
  id: ModelAdapterConfig['activeAdapter'];
  name: string;
  modeLabel: string;
  requiresBackend: boolean;
  available: boolean;
  description: string;
}

export const MODEL_ADAPTERS: AdapterDescriptor[] = [
  {
    id: 'yerel_hibrit',
    name: 'Yerel Hibrit Motor',
    modeLabel: 'Çevrimdışı + Sıfır Anahtar',
    requiresBackend: false,
    available: true,
    description:
      'Türkçe çözümleme, kavram grafiği, Hebbian/inhibitör yayılım ve açık akademik web aramalarını (OpenAlex, Crossref, Vikipedi) tamamen tarayıcıda çalıştırır. Temel model ağırlıkları eğitilmez; yalnızca yapılandırılmış hafıza zenginleşir.',
  },
  {
    id: 'harici_sunucu',
    name: 'İsteğe Bağlı Güvenli Sunucu Modeli',
    modeLabel: 'Backend Gerekli (Anahtar Tarayıcıda Tutulmaz)',
    requiresBackend: true,
    available: false,
    description:
      'Gelecekte güvenli bir sunucu proxy rotası (/api/model) bağlandığında etkinleştirilir. GitHub Pages statik bir ortam olduğundan gizli API anahtarları asla frontend koduna eklenmez.',
  },
];

export function createDefaultModelConfig(): ModelAdapterConfig {
  return {
    activeAdapter: 'yerel_hibrit',
    maxDailyWebQueries: 5000,
    usedWebQueriesToday: 0,
    lastQueryDate: getTodayDateKey(),
    allowAutonomousWebSearch: true,
    dailyResearchGoal: 3,
    weeklyResearchGoal: 12,
    maxRetriesPerTask: 3,
    autoScheduleMinutes: 15,
  };
}

export interface BackendHealthStatus {
  connected: boolean;
  backgroundWorkerActive: boolean;
  modelAvailable: boolean;
  geminiConfigured?: boolean;
  modelLabel: string;
  dailyQueriesUsed: number;
  dailyQueryLimit: number;
  serverTaskCount: number;
}

/**
 * Probes the optional local Express backend (/api/health).
 * On static hosts like GitHub Pages this cleanly returns connected: false
 * without ever faking background autonomy or external LLM connectivity.
 */
export async function checkBackendStatus(): Promise<BackendHealthStatus> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    const res = await fetch('/api/health', {signal: controller.signal});
    clearTimeout(timer);
    if (!res.ok) throw new Error('offline');
    const data = (await res.json()) as Partial<BackendHealthStatus>;
    if (typeof data.backgroundWorkerActive !== 'boolean') throw new Error('static');
    return {
      connected: true,
      backgroundWorkerActive: Boolean(data.backgroundWorkerActive),
      modelAvailable: Boolean(data.modelAvailable),
      geminiConfigured: Boolean(data.geminiConfigured),
      modelLabel: data.modelLabel || 'Yapılandırılmadı (Yerel Hibrit)',
      dailyQueriesUsed: Number(data.dailyQueriesUsed || 0),
      dailyQueryLimit: Number(data.dailyQueryLimit || 5000),
      serverTaskCount: Number(data.serverTaskCount || 0),
    };
  } catch {
    return {
      connected: false,
      backgroundWorkerActive: false,
      modelAvailable: false,
      geminiConfigured: false,
      modelLabel: 'Harici model bağlı değil (Statik/Tarayıcı modu)',
      dailyQueriesUsed: 0,
      dailyQueryLimit: 5000,
      serverTaskCount: 0,
    };
  }
}

/**
 * Retrieves relevant saved web sources and memory context for a user query.
 * Explicitly separates Memory Retrieval (RAG) from Base Model Weights!
 */
export function retrieveCitedContext(
  state: KozaMemoryState,
  query: string,
): {sources: WebSourceRecord[]; alternativeAngles: string[]} {
  const qTokens = foldTurkish(query)
    .split(' ')
    .filter((t) => t.length >= 3);
  if (qTokens.length === 0) return {sources: [], alternativeAngles: []};

  const sources = (state.webSources || [])
    .map((s) => {
      const hay = foldTurkish(`${s.title} ${s.excerpt}`);
      const hits = qTokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
      return {source: s, hits};
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits * 100 + b.source.credibilityScore - (a.hits * 100 + a.source.credibilityScore))
    .slice(0, 3)
    .map((x) => x.source);

  const alternativeAngles: string[] = [];
  if (sources.some((s) => s.outdated)) {
    alternativeAngles.push('Bazı kaynakların yayın tarihi eski; daha güncel bir çalışma ile teyit edilmeli.');
  }
  const hasConflict = state.edges.some((e) => e.verificationStatus === 'celiskili');
  if (hasConflict) {
    alternativeAngles.push('Ağda açık çelişkili ilişkiler mevcut; alternatif açıklamalar karşılaştırılmalı.');
  }
  return {sources, alternativeAngles};
}
