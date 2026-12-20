import {
  CuriosityItem,
  KozaMemoryState,
  LiveMindTrace,
  MindLayerTrace,
  ResponseStyle,
  SynapticEdge,
  TokenAnalysis,
} from './types';

function pushHistory(
  edge: SynapticEdge,
  weight: number,
  reason: 'hebbian' | 'dogrulama' | 'budama' | 'inhibisyon' | 'ogrenme',
  now: number,
) {
  const prev = Array.isArray(edge.strengthHistory) ? edge.strengthHistory : [];
  edge.strengthHistory = [...prev.slice(-7), {timestamp: now, weight: Number(weight.toFixed(3)), reason}];
}

/**
 * Determine natural synaptic polarity:
 * opposite/contradictory edges act as inhibitory (-1); others are excitatory (+1).
 */
export function inferEdgePolarity(edge: Pick<SynapticEdge, 'relation' | 'verificationStatus'>): 1 | -1 {
  if (
    edge.relation === 'opposite' ||
    edge.relation === 'contradicts' ||
    edge.verificationStatus === 'celiskili'
  ) {
    return -1;
  }
  return 1;
}

/**
 * Hebbian learning: neurons that fire together modestly strengthen associative weight.
 * CRITICAL: Hebbian co-activation NEVER changes verificationStatus to 'dogrulandi'.
 */
export function applyHebbianPlasticity(
  state: KozaMemoryState,
  activatedIds: string[],
  now: number = Date.now(),
): {strengthenedEdges: number} {
  const uniqueIds = Array.from(new Set(activatedIds.filter((id) => Boolean(state.concepts[id])))).slice(0, 6);
  if (uniqueIds.length < 2) return {strengthenedEdges: 0};

  const activeSet = new Set(uniqueIds);
  let strengthenedEdges = 0;

  for (const edge of state.edges) {
    if (!activeSet.has(edge.source) || !activeSet.has(edge.target)) continue;
    // Inhibitory/contradictory links must never be blindly strengthened by co-activation
    if (edge.polarity === -1 || edge.verificationStatus === 'celiskili') {
      edge.polarity = -1;
      continue;
    }
    const delta = 0.03 * (1 - edge.weight * 0.65);
    if (delta > 0.004) {
      edge.weight = Number(Math.min(0.98, edge.weight + delta).toFixed(3));
      edge.myelination = Number(Math.min(0.98, edge.myelination + 0.015).toFixed(3));
      edge.reinforcements += 1;
      edge.lastActivatedAt = now;
      pushHistory(edge, edge.weight, 'hebbian', now);
      strengthenedEdges += 1;
    }
  }

  for (const id of uniqueIds) {
    const node = state.concepts[id];
    if (!node) continue;
    const prevStrength = typeof node.memoryStrength === 'number' ? node.memoryStrength : 0.4;
    node.memoryStrength = Number(Math.min(0.99, prevStrength + 0.025).toFixed(3));
    const prevThresh = typeof node.firingThreshold === 'number' ? node.firingThreshold : 0.35;
    node.firingThreshold = Number(Math.max(0.18, prevThresh - 0.005).toFixed(3));
  }

  return {strengthenedEdges};
}

/**
 * Controlled synaptic pruning: gently decays unused unverified edges and removes
 * very weak hypotheses while preserving verified and core user memories.
 */
export function applySynapticPruning(
  prevState: KozaMemoryState,
  options: {forceDecayAllUnverified?: boolean} = {},
): {state: KozaMemoryState; decayedCount: number; prunedCount: number} {
  const now = Date.now();
  const state: KozaMemoryState = {
    ...prevState,
    concepts: Object.fromEntries(
      Object.entries(prevState.concepts).map(([k, v]) => [k, {...v}]),
    ),
    edges: prevState.edges.map((e) => ({
      ...e,
      strengthHistory: e.strengthHistory ? [...e.strengthHistory] : [],
    })),
    experiences: [...prevState.experiences],
  };

  let decayedCount = 0;
  let prunedCount = 0;
  const keptEdges: SynapticEdge[] = [];

  for (const edge of state.edges) {
    const isProtected =
      edge.verificationStatus === 'dogrulandi' ||
      edge.origin === 'kullanici' ||
      edge.origin === 'cekirdek';
    const ageHours = Math.max(0, (now - edge.lastActivatedAt) / 3_600_000);
    const shouldDecay =
      !isProtected && (options.forceDecayAllUnverified || ageHours >= 24 || edge.weight < 0.32);

    if (shouldDecay && edge.verificationStatus !== 'celiskili') {
      const rate = typeof edge.decayRate === 'number' ? edge.decayRate : 0.09;
      edge.weight = Number(Math.max(0.05, edge.weight - rate).toFixed(3));
      edge.myelination = Number(Math.max(0.1, edge.myelination - rate * 0.5).toFixed(3));
      pushHistory(edge, edge.weight, 'budama', now);
      decayedCount += 1;

      if (edge.weight <= 0.14 && (edge.origin === 'cikarim' || edge.origin === 'otomatik' || edge.origin === 'egitim')) {
        prunedCount += 1;
        continue;
      }
    }
    keptEdges.push(edge);
  }

  state.edges = keptEdges;
  state.lastPrunedCount = (state.lastPrunedCount || 0) + prunedCount;
  state.updatedAt = now;

  if (prunedCount > 0 || decayedCount > 0) {
    state.experiences.push({
      id: `exp-prune-${now.toString(36)}`,
      kind: 'duzeltme',
      summary: `Sinaptik budama: ${decayedCount} zayıf hipotez bağı sönümlendi, ${prunedCount} gereksiz bağ temizlendi.`,
      conceptIds: [],
      timestamp: now,
      resolved: true,
    });
  }

  return {state, decayedCount, prunedCount};
}

/**
 * Computes real inhibitory suppression pairs active among a set of activated concept IDs.
 */
export function findInhibitoryHits(
  state: KozaMemoryState,
  activatedIds: string[],
): string[] {
  const activeSet = new Set(activatedIds);
  const hits: string[] = [];
  for (const edge of state.edges) {
    const pol = edge.polarity ?? inferEdgePolarity(edge);
    if (pol !== -1) continue;
    if (activeSet.has(edge.source) || activeSet.has(edge.target)) {
      const a = state.concepts[edge.source]?.label || edge.source;
      const b = state.concepts[edge.target]?.label || edge.target;
      hits.push(`${a} ⊘ ${b}`);
    }
  }
  return Array.from(new Set(hits)).slice(0, 6);
}

/**
 * Builds the real 5-layer Live Mind Trace strictly from actual engine events.
 * Zero simulated percentages — every count comes straight from execution state.
 */
export function buildLiveMindTrace(params: {
  input: string;
  intentLabel: string;
  tokens: TokenAnalysis[];
  activatedConcepts: Array<{id: string; label: string; energy: number}>;
  learnedItems: string[];
  state: KozaMemoryState;
  recalledFromMemory: boolean;
  confidence: number;
  contradictionAlert?: string;
  resolvedPronounLabel?: string;
  hebbianCount: number;
}): LiveMindTrace {
  const {
    input,
    intentLabel,
    tokens,
    activatedConcepts,
    learnedItems,
    state,
    recalledFromMemory,
    confidence,
    contradictionAlert,
    resolvedPronounLabel,
    hebbianCount,
  } = params;

  const matchedCount = tokens.filter((t) => t.matchedId).length;
  const newCount = tokens.filter((t) => t.matchType === 'new').length;
  const activatedIds = activatedConcepts.map((c) => c.id);
  const activeSet = new Set(activatedIds);

  const touchingEdges = state.edges.filter((e) => activeSet.has(e.source) || activeSet.has(e.target));
  const verifiedSupportCount = touchingEdges.filter((e) => e.verificationStatus === 'dogrulandi').length;
  const hypothesisCount = touchingEdges.filter((e) => e.verificationStatus === 'hipotez').length;
  const inhibitoryHits = findInhibitoryHits(state, activatedIds);

  const activatedPath = activatedConcepts.slice(0, 8).map((c) => {
    const hasInhib = state.edges.some(
      (e) =>
        (e.polarity === -1 ||
          e.relation === 'opposite' ||
          e.relation === 'contradicts' ||
          e.verificationStatus === 'celiskili') &&
        (e.source === c.id || e.target === c.id),
    );
    return {
      id: c.id,
      label: c.label,
      energy: Number(Math.min(1, c.energy).toFixed(2)),
      polarity: (hasInhib ? -1 : 1) as 1 | -1,
    };
  });

  const layers: MindLayerTrace[] = [
    {
      id: 'algi',
      label: '1. Algı Katmanı',
      detail: `${tokens.length} kelime ayrıştırıldı · niyet: ${intentLabel}${
        resolvedPronounLabel ? ` · zamir → ${resolvedPronounLabel}` : ''
      }`,
      itemCount: tokens.length,
      active: tokens.length > 0,
    },
    {
      id: 'kavramsal',
      label: '2. Kavramsal Katman',
      detail: `${matchedCount} bilinen eşleşti · ${newCount} yeni kavram${
        learnedItems.length > 0 ? ` · ${learnedItems.length} yeni bağ kuruldu` : ''
      }`,
      itemCount: matchedCount + newCount,
      active: matchedCount > 0 || newCount > 0,
    },
    {
      id: 'hafiza',
      label: '3. Hafıza Katmanı',
      detail: recalledFromMemory
        ? `${touchingEdges.length} sinaptik yol hatırlandı · ${verifiedSupportCount} doğrulanmış`
        : `${touchingEdges.length} yakın yol tarandı · ${learnedItems.length} kayıt eklendi`,
      itemCount: touchingEdges.length,
      active: touchingEdges.length > 0 || recalledFromMemory,
    },
    {
      id: 'dusunme',
      label: '4. Düşünme ve İnhibisyon',
      detail: `${activatedPath.length} nöron uyarıldı · ${hebbianCount} Hebbian güçlendirme${
        inhibitoryHits.length > 0 ? ` · ${inhibitoryHits.length} inhibitör ayrım` : ''
      }`,
      itemCount: activatedPath.length,
      active: activatedPath.length > 0,
    },
    {
      id: 'denetim',
      label: '5. Öğrenme ve Denetim',
      detail: contradictionAlert
        ? `Çelişki saptandı · güven %${Math.round(confidence * 100)}`
        : `${verifiedSupportCount} doğrulanmış / ${hypothesisCount} hipotez · güven %${Math.round(
            confidence * 100,
          )}`,
      itemCount: verifiedSupportCount + hypothesisCount,
      active: true,
    },
  ];

  return {
    input,
    intentLabel,
    timestamp: Date.now(),
    layers,
    activatedPath,
    inhibitoryHits,
    verifiedSupportCount,
    hypothesisCount,
    confidence,
  };
}

/**
 * Curiosity Engine: genuinely audits Koza's own memory graph to discover
 * contradictions, sparse knowledge gaps, untested hubs, and unverified hypotheses.
 */
export function computeCuriosityQueue(state: KozaMemoryState): CuriosityItem[] {
  const items: CuriosityItem[] = [];
  const degreeMap = new Map<string, number>();
  for (const e of state.edges) {
    degreeMap.set(e.source, (degreeMap.get(e.source) || 0) + 1);
    degreeMap.set(e.target, (degreeMap.get(e.target) || 0) + 1);
  }

  // 1. Highest priority: unresolved contradictions
  const conflicts = state.edges.filter((e) => e.verificationStatus === 'celiskili');
  for (const edge of conflicts.slice(0, 3)) {
    const src = state.concepts[edge.source]?.label || edge.source;
    const tgt = state.concepts[edge.target]?.label || edge.target;
    items.push({
      id: `cur-conf-${edge.id}`,
      kind: 'celiski',
      title: `${src} ve ${tgt} çelişkisi`,
      reason: `Bu iki kavram arasında birbiriyle çelişen bağlantılar var. Hangisinin doğru olduğunu netleştirmeliyim.`,
      conceptLabel: src,
      conceptId: edge.source,
      priority: 100,
      actionType: 'lab',
      suggestedPrompt: `${src} hakkında doğrusunu anlat`,
    });
  }

  // 2. Sparse / orphan concepts (knowledge gaps)
  const sparseConcepts = Object.values(state.concepts)
    .filter((c) => {
      const deg = degreeMap.get(c.id) || 0;
      return deg <= 1 && c.category !== 'selam';
    })
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .slice(0, 4);

  for (const c of sparseConcepts) {
    const deg = degreeMap.get(c.id) || 0;
    items.push({
      id: `cur-gap-${c.id}`,
      kind: 'bilgi_acigi',
      title: `${c.label} hakkında eksik bilgi`,
      reason:
        deg === 0
          ? `Bu nöron henüz hiçbir kavrama bağlı değil.`
          : `Bu kavram yalnızca tek bir zayıf bağlantıya sahip; tanım ve örneklerle zenginleşebilir.`,
      conceptLabel: c.label,
      conceptId: c.id,
      priority: 75 + (deg === 0 ? 10 : 0),
      actionType: 'chat',
      suggestedPrompt: `${c.label} nedir?`,
    });
  }

  // 3. Well-connected concepts lacking independent Lab benchmark tests
  const testedSubjects = new Set(
    state.benchmarkItems.map((b) => b.subjectLabel.toLocaleLowerCase('tr-TR')),
  );
  const untestedHubs = Object.values(state.concepts)
    .filter((c) => (degreeMap.get(c.id) || 0) >= 3 && !testedSubjects.has(c.label.toLocaleLowerCase('tr-TR')))
    .sort((a, b) => (degreeMap.get(b.id) || 0) - (degreeMap.get(a.id) || 0))
    .slice(0, 3);

  for (const c of untestedHubs) {
    const deg = degreeMap.get(c.id) || 0;
    items.push({
      id: `cur-test-${c.id}`,
      kind: 'sinanmamis',
      title: `${c.label} henüz sınanmadı`,
      reason: `${deg} bağlantıya sahip ancak bağımsız doğrulama testinde henüz sorusu yok.`,
      conceptLabel: c.label,
      conceptId: c.id,
      priority: 55 + Math.min(20, deg),
      actionType: 'lab',
      suggestedPrompt: `${c.label} nedir?`,
    });
  }

  // 4. Research/inferred hypotheses waiting for evidence
  const unverifiedHyp = state.edges.filter(
    (e) => e.verificationStatus === 'hipotez' && (e.origin === 'arastirma' || e.origin === 'cikarim'),
  );
  if (unverifiedHyp.length > 0) {
    const sample = unverifiedHyp[0];
    const src = state.concepts[sample.source]?.label || sample.source;
    const tgt = state.concepts[sample.target]?.label || sample.target;
    items.push({
      id: `cur-hyp-${sample.id}`,
      kind: 'dogrulanmamis',
      title: `${unverifiedHyp.length} hipotez doğrulama bekliyor`,
      reason: `Örnek: "${src} → ${tgt}" çıkarımı kaynaklı testle doğrulanmalı.`,
      conceptLabel: src,
      conceptId: sample.source,
      priority: 45,
      actionType: 'research',
      suggestedPrompt: src,
    });
  }

  return items.sort((a, b) => b.priority - a.priority).slice(0, 8);
}

/**
 * Detects explicit user response style preferences without faking consciousness.
 */
export function detectPreferredStyleCommand(rawInput: string): ResponseStyle | null {
  const lower = rawInput.toLocaleLowerCase('tr-TR');
  if (lower.includes('kısa cevap') || lower.includes('kisa cevap') || lower.includes('özet cevap') || lower.includes('kısaca anlat')) {
    return 'kisa';
  }
  if (lower.includes('detaylı cevap') || lower.includes('detayli cevap') || lower.includes('detaylı anlat') || lower.includes('uzun anlat')) {
    return 'detayli';
  }
  if (lower.includes('normal cevap') || lower.includes('dengeli cevap')) {
    return 'dengeli';
  }
  return null;
}

export const RESPONSE_STYLE_LABELS: Record<ResponseStyle, string> = {
  dengeli: 'Dengeli',
  kisa: 'Kısa ve öz',
  detayli: 'Detaylı',
};
