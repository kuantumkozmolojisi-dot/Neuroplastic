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
    maxDailyWebQueries: 60,
    usedWebQueriesToday: 0,
    lastQueryDate: getTodayDateKey(),
    allowAutonomousWebSearch: true,
  };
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
