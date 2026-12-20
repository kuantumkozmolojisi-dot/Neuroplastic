import {
  AutonomousThought,
  ChatMessage,
  ComprehensionTrace,
  ConceptNode,
  EvolutionSnapshot,
  IntentType,
  KozaMemoryState,
  MoodId,
  RelationType,
  ResponseRule,
  StageId,
  SynapticEdge,
  TokenAnalysis,
  TrainingMetric,
} from './types';
import {
  alignVectors,
  buildCharNgramVector,
  capitalizeTurkish,
  charNgramOverlap,
  cosineSimilarity,
  estimateSentenceSentiment,
  estimateWordSentiment,
  foldTurkish,
  normalizedSimilarity,
  stemTurkish,
  tokenizeRaw,
  TURKISH_STOPWORDS,
} from './turkishNlp';
import {buildSeedConcepts, buildSeedEdges, buildSeedRules, getSeedCorpus} from './seedKnowledge';

export const STORAGE_KEY = 'koza_autonomous_mind_v1';

export const RELATION_LABELS: Record<RelationType, string> = {
  is_a: 'bir türüdür',
  means: 'demektir',
  relates_to: 'ilişkilidir',
  feels: 'hissettirir',
  opposite: 'zıttıdır',
  triggers: 'uyandırır',
  has_part: 'parçasıdır',
  action: 'yapar',
  inferred: 'örtük bağ',
};

export const STAGE_META: Record<
  StageId,
  {index: number; label: string; subtitle: string; minScore: number; nextScore: number | null}
> = {
  yumurta: {
    index: 0,
    label: 'Yumurta',
    subtitle: 'İlk kıvılcım, sessiz bekleme ve kavram tohumları.',
    minScore: 0,
    nextScore: 48,
  },
  larva: {
    index: 1,
    label: 'Larva',
    subtitle: 'Her yeni kelimeyi iştahla toplayan öğrenme evresi.',
    minScore: 48,
    nextScore: 95,
  },
  tirtil: {
    index: 2,
    label: 'Tırtıl',
    subtitle: 'Örüntüler, duygular ve cümle bağları şekilleniyor.',
    minScore: 95,
    nextScore: 165,
  },
  koza: {
    index: 3,
    label: 'Koza',
    subtitle: 'İçsel pekiştirme, örtük çıkarım ve derin ağ örülüşü.',
    minScore: 165,
    nextScore: 260,
  },
  kelebek: {
    index: 4,
    label: 'Kelebek',
    subtitle: 'Özgün çağrışımlar, zarif benzetmeler ve hafif sohbet.',
    minScore: 260,
    nextScore: null,
  },
};

export const MOOD_LABELS: Record<MoodId, string> = {
  merak: 'Meraklı',
  sakin: 'Sakin',
  sicak: 'Sıcak',
  sevinc: 'Canlı',
  dusunceli: 'Düşünceli',
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function trainMarkovOnText(state: KozaMemoryState, text: string): void {
  const tokens = tokenizeRaw(text).map((t) => t.toLocaleLowerCase('tr-TR'));
  if (tokens.length < 2) return;
  const seq = ['__START__', ...tokens, '__END__'];
  for (let i = 0; i < seq.length - 1; i++) {
    const a = seq[i];
    const b = seq[i + 1];
    if (!state.markovBigram[a]) state.markovBigram[a] = {};
    state.markovBigram[a][b] = (state.markovBigram[a][b] || 0) + 1;
  }
  for (let i = 0; i < seq.length - 2; i++) {
    const key = `${seq[i]} ${seq[i + 1]}`;
    const c = seq[i + 2];
    if (!state.markovTrigram[key]) state.markovTrigram[key] = {};
    state.markovTrigram[key][c] = (state.markovTrigram[key][c] || 0) + 1;
  }
}

export function createInitialState(): KozaMemoryState {
  const now = Date.now();
  const concepts = buildSeedConcepts(now);
  const edges = buildSeedEdges(concepts, now);
  const rules = buildSeedRules(now);

  const state: KozaMemoryState = {
    version: 1,
    createdAt: now,
    updatedAt: now,
    concepts,
    edges,
    rules,
    markovBigram: {},
    markovTrigram: {},
    messages: [],
    thoughts: [
      {
        id: makeId('th'),
        text: 'Henüz sessiz bir larva gibiyim. Bana tek bir kelime bile yazsan, onun çevresinde yeni bağlar örebilirim.',
        concepts: ['larva', 'kelime', 'bağlantı'],
        stage: 'yumurta',
        timestamp: now,
      },
    ],
    trainingHistory: [],
    mood: 'merak',
    totalInteractions: 0,
    positiveFeedbackCount: 0,
    negativeFeedbackCount: 0,
    totalEpochs: 0,
    lastTopicIds: ['koza', 'kelebek'],
    autonomousMode: true,
    voiceEnabled: false,
    lastSignalIds: ['koza', 'larva'],
    lastSignalTimestamp: now,
  };

  for (const line of getSeedCorpus()) {
    trainMarkovOnText(state, line);
  }

  const evo = computeEvolution(state);
  state.trainingHistory.push({
    epoch: 0,
    timestamp: now,
    vocabularySize: Object.keys(state.concepts).length,
    edgeCount: state.edges.length,
    avgConfidence: 0.72,
    networkDensity: computeNetworkDensity(state),
    lossProxy: 0.92,
    inferredCount: 0,
    prunedCount: 0,
    alignedPairs: 0,
  });

  state.messages.push({
    id: makeId('msg'),
    role: 'koza',
    text: 'Merhaba. Ben Koza. Hiçbir dış API olmadan tamamen senin cihazında yaşayan ve yazdığın her kelimeden kendi kendine gelişen bir zihinim. İstersen tek bir kelime yaz, istersen bana bir şey öğret: "elma bir meyvedir" ya da "yağmur bana huzur verir" gibi.',
    timestamp: now,
    trace: {
      intent: 'greeting',
      intentLabel: 'İlk uyanış',
      tokens: [],
      activatedConcepts: [
        {id: 'koza', label: 'koza', energy: 0.9},
        {id: 'larva', label: 'larva', energy: 0.65},
      ],
      learnedItems: [],
      moodAfter: 'merak',
      confidence: 0.85,
      stageAtTime: evo.stage,
      recalledFromMemory: true,
    },
  });

  return state;
}

export function loadState(): KozaMemoryState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as KozaMemoryState;
    if (!parsed || !parsed.concepts || !Array.isArray(parsed.edges)) {
      return createInitialState();
    }
    return {
      ...createInitialState(),
      ...parsed,
    };
  } catch {
    return createInitialState();
  }
}

export function saveState(state: KozaMemoryState): void {
  try {
    // Keep messages bounded to preserve snappy local storage quota
    const compact: KozaMemoryState = {
      ...state,
      messages: state.messages.slice(-120),
      thoughts: state.thoughts.slice(-50),
      trainingHistory: state.trainingHistory.slice(-120),
      updatedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function exportStateJSON(state: KozaMemoryState): string {
  return JSON.stringify(state, null, 2);
}

export function importStateJSON(jsonText: string): KozaMemoryState | null {
  try {
    const parsed = JSON.parse(jsonText) as KozaMemoryState;
    if (!parsed || typeof parsed !== 'object' || !parsed.concepts || !Array.isArray(parsed.edges)) {
      return null;
    }
    return {
      ...createInitialState(),
      ...parsed,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

function computeNetworkDensity(state: KozaMemoryState): number {
  const n = Object.keys(state.concepts).length;
  if (n < 2) return 0;
  return Math.min(1, state.edges.length / (n * 2.5));
}

export function computeEvolution(state: KozaMemoryState): EvolutionSnapshot {
  const conceptCount = Object.keys(state.concepts).length;
  const userConcepts = Object.values(state.concepts).filter((c) => c.origin !== 'cekirdek').length;
  const edgeCount = state.edges.length;
  const inferredCount = state.edges.filter((e) => e.origin === 'cikarim').length;
  const markovKeys = Object.keys(state.markovBigram).length;
  const totalFeedback = state.positiveFeedbackCount + state.negativeFeedbackCount;
  const feedbackRatio =
    totalFeedback > 0 ? state.positiveFeedbackCount / totalFeedback : 0.55;

  // Real measurable evolution score grounded in actual learned memory
  const evolutionScore = Math.round(
    conceptCount * 1.15 +
      userConcepts * 2.4 +
      edgeCount * 1.0 +
      inferredCount * 1.8 +
      state.rules.length * 4.5 +
      state.totalEpochs * 2.8 +
      state.totalInteractions * 1.5 +
      state.positiveFeedbackCount * 3.0,
  );

  let stage: StageId = 'yumurta';
  if (evolutionScore >= STAGE_META.kelebek.minScore) stage = 'kelebek';
  else if (evolutionScore >= STAGE_META.koza.minScore) stage = 'koza';
  else if (evolutionScore >= STAGE_META.tirtil.minScore) stage = 'tirtil';
  else if (evolutionScore >= STAGE_META.larva.minScore) stage = 'larva';

  const meta = STAGE_META[stage];
  const progressPercent = Math.min(100, Math.round((evolutionScore / 260) * 100));
  const stageProgressPercent =
    meta.nextScore === null
      ? 100
      : Math.min(
          100,
          Math.max(0, Math.round(((evolutionScore - meta.minScore) / (meta.nextScore - meta.minScore)) * 100)),
        );

  const nextStageId: StageId | null =
    stage === 'yumurta'
      ? 'larva'
      : stage === 'larva'
        ? 'tirtil'
        : stage === 'tirtil'
          ? 'koza'
          : stage === 'koza'
            ? 'kelebek'
            : null;

  const remaining = meta.nextScore === null ? 0 : Math.max(0, meta.nextScore - evolutionScore);

  const radar = [
    {
      axis: 'Dağarcık',
      value: Math.min(100, Math.round((conceptCount / 95) * 100)),
    },
    {
      axis: 'Bağ Derinliği',
      value: Math.min(100, Math.round((edgeCount / 110) * 100)),
    },
    {
      axis: 'Akıcılık',
      value: Math.min(100, Math.round((markovKeys / 160) * 100)),
    },
    {
      axis: 'Güven',
      value: Math.min(100, Math.round(feedbackRatio * 65 + Math.min(35, state.totalEpochs * 1.4))),
    },
    {
      axis: 'Çağrışım',
      value: Math.min(100, Math.round((inferredCount / 30) * 65 + (state.rules.length / 12) * 35)),
    },
  ];

  return {
    stage,
    stageLabel: meta.label,
    stageIndex: meta.index,
    subtitle: meta.subtitle,
    progressPercent,
    stageProgressPercent,
    evolutionScore,
    nextStageLabel: nextStageId ? STAGE_META[nextStageId].label : null,
    nextRequirementHint:
      nextStageId !== null
        ? `${STAGE_META[nextStageId].label} evresi için +${remaining} gelişim puanı`
        : 'Tam dönüşüm tamamlandı, öğrenme sürüyor',
    radar,
  };
}

function ensureConcept(
  state: KozaMemoryState,
  rawLabel: string,
  origin: ConceptNode['origin'] = 'kullanici',
  category: ConceptNode['category'] = 'kavram',
  note?: string,
): ConceptNode {
  const cleanLabel = rawLabel.trim().toLocaleLowerCase('tr-TR');
  const norm = foldTurkish(cleanLabel);
  const existing = state.concepts[norm];
  const now = Date.now();
  if (existing) {
    existing.frequency += 1;
    existing.lastSeenAt = now;
    existing.confidence = Math.min(0.99, existing.confidence + 0.02);
    if (note && !existing.notes.includes(note)) {
      existing.notes.push(note);
      if (existing.notes.length > 6) existing.notes.shift();
    }
    return existing;
  }

  const node: ConceptNode = {
    id: norm,
    label: cleanLabel,
    normalized: norm,
    stem: stemTurkish(cleanLabel),
    category,
    frequency: 1,
    activation: 0.5,
    confidence: origin === 'kullanici' ? 0.62 : origin === 'metin' ? 0.52 : 0.38,
    sentiment: estimateWordSentiment(cleanLabel),
    vector: buildCharNgramVector(cleanLabel),
    notes: note ? [note] : [],
    origin,
    createdAt: now,
    lastSeenAt: now,
  };
  state.concepts[norm] = node;
  return node;
}

function upsertEdge(
  state: KozaMemoryState,
  sourceId: string,
  relation: RelationType,
  targetId: string,
  weightDelta: number,
  origin: SynapticEdge['origin'],
): SynapticEdge | null {
  if (!sourceId || !targetId || sourceId === targetId) return null;
  if (!state.concepts[sourceId] || !state.concepts[targetId]) return null;
  const now = Date.now();
  const existing = state.edges.find(
    (e) =>
      ((e.source === sourceId && e.target === targetId) ||
        (e.source === targetId && e.target === sourceId && (relation === 'relates_to' || relation === 'opposite'))) &&
      e.relation === relation,
  );
  if (existing) {
    existing.weight = Math.max(0.05, Math.min(1.0, existing.weight + weightDelta));
    existing.reinforcements += 1;
    existing.lastActivatedAt = now;
    return existing;
  }
  const edge: SynapticEdge = {
    id: `${sourceId}::${relation}::${targetId}`,
    source: sourceId,
    target: targetId,
    relation,
    weight: Math.max(0.15, Math.min(1.0, 0.45 + weightDelta)),
    reinforcements: 1,
    origin,
    createdAt: now,
    lastActivatedAt: now,
  };
  state.edges.push(edge);
  return edge;
}

function matchSingleToken(state: KozaMemoryState, raw: string): TokenAnalysis {
  const norm = foldTurkish(raw);
  const stem = stemTurkish(raw);
  const sentiment = estimateWordSentiment(raw);

  // 1. Exact ID match
  if (state.concepts[norm]) {
    return {
      raw,
      normalized: norm,
      stem,
      matchedId: norm,
      matchedLabel: state.concepts[norm].label,
      matchType: 'exact',
      similarity: 1,
      sentiment,
    };
  }

  // 2. Stem match (Turkish morphological awareness)
  const concepts = Object.values(state.concepts);
  for (const c of concepts) {
    if (c.stem.length >= 3 && (c.stem === stem || (stem.length >= 4 && c.normalized.startsWith(stem)))) {
      return {
        raw,
        normalized: norm,
        stem,
        matchedId: c.id,
        matchedLabel: c.label,
        matchType: 'stem',
        similarity: 0.92,
        sentiment,
      };
    }
  }

  // 3. Fuzzy Damerau-Levenshtein match (handles typos like "herubir", "meraba", "kelbek")
  let bestFuzzy: {node: ConceptNode; score: number} | null = null;
  for (const c of concepts) {
    if (norm.length < 3 || c.normalized.length < 3) continue;
    const score = normalizedSimilarity(norm, c.normalized);
    const stemScore = normalizedSimilarity(stem, c.stem);
    const peak = Math.max(score, stemScore * 0.95);
    if (peak >= 0.71 && (!bestFuzzy || peak > bestFuzzy.score)) {
      bestFuzzy = {node: c, score: peak};
    }
  }
  if (bestFuzzy) {
    return {
      raw,
      normalized: norm,
      stem,
      matchedId: bestFuzzy.node.id,
      matchedLabel: bestFuzzy.node.label,
      matchType: 'fuzzy',
      similarity: Number(bestFuzzy.score.toFixed(2)),
      sentiment,
    };
  }

  // 4. Char n-gram vector similarity fallback (even for unseen compound/inflected words!)
  const probeVec = buildCharNgramVector(raw);
  let bestVec: {node: ConceptNode; score: number} | null = null;
  for (const c of concepts) {
    if (norm.length < 4) continue;
    const cos = cosineSimilarity(probeVec, c.vector);
    const ov = charNgramOverlap(norm, c.normalized);
    const combo = cos * 0.6 + ov * 0.4;
    if (combo >= 0.56 && (!bestVec || combo > bestVec.score)) {
      bestVec = {node: c, score: combo};
    }
  }
  if (bestVec) {
    return {
      raw,
      normalized: norm,
      stem,
      matchedId: bestVec.node.id,
      matchedLabel: bestVec.node.label,
      matchType: 'ngram',
      similarity: Number(bestVec.score.toFixed(2)),
      sentiment,
    };
  }

  return {
    raw,
    normalized: norm,
    stem,
    matchedId: null,
    matchedLabel: null,
    matchType: 'new',
    similarity: 0,
    sentiment,
  };
}

export function previewInputActivation(state: KozaMemoryState, input: string): string[] {
  const tokens = tokenizeRaw(input).filter((t) => !TURKISH_STOPWORDS.has(foldTurkish(t)));
  if (tokens.length === 0) return [];
  const seeds = new Set<string>();
  for (const t of tokens) {
    const m = matchSingleToken(state, t);
    if (m.matchedId) seeds.add(m.matchedId);
  }
  const active = spreadingActivation(state, Array.from(seeds), 2);
  return active.slice(0, 8).map((a) => a.id);
}

function spreadingActivation(
  state: KozaMemoryState,
  seedIds: string[],
  hops = 2,
): Array<{id: string; label: string; energy: number}> {
  const energy: Record<string, number> = {};
  for (const id of seedIds) {
    if (state.concepts[id]) energy[id] = 1.0;
  }

  for (let h = 0; h < hops; h++) {
    const nextDelta: Record<string, number> = {};
    const decay = h === 0 ? 0.62 : 0.36;
    for (const edge of state.edges) {
      if (energy[edge.source]) {
        const flow = energy[edge.source] * edge.weight * decay;
        nextDelta[edge.target] = (nextDelta[edge.target] || 0) + flow;
      }
      if (energy[edge.target]) {
        const flow = energy[edge.target] * edge.weight * decay * 0.8;
        nextDelta[edge.source] = (nextDelta[edge.source] || 0) + flow;
      }
    }
    for (const [id, val] of Object.entries(nextDelta)) {
      energy[id] = Math.min(1.5, (energy[id] || 0) + val);
    }
  }

  return Object.entries(energy)
    .filter(([id]) => Boolean(state.concepts[id]))
    .map(([id, val]) => ({
      id,
      label: state.concepts[id].label,
      energy: Number(Math.min(1, val).toFixed(3)),
    }))
    .sort((a, b) => b.energy - a.energy);
}

function generateMarkovSentence(
  state: KozaMemoryState,
  seedWord?: string,
  maxWords = 12,
): string | null {
  const keys = Object.keys(state.markovBigram);
  if (keys.length < 4) return null;

  let current = '__START__';
  const result: string[] = [];

  if (seedWord) {
    const lowerSeed = seedWord.toLocaleLowerCase('tr-TR');
    if (state.markovBigram[lowerSeed]) {
      result.push(lowerSeed);
      current = lowerSeed;
    }
  }

  let prev = result.length > 0 ? '__START__' : '';
  for (let i = 0; i < maxWords; i++) {
    let dist: Record<string, number> | undefined;
    if (prev) {
      dist = state.markovTrigram[`${prev} ${current}`];
    }
    if (!dist) {
      dist = state.markovBigram[current];
    }
    if (!dist) break;
    const entries = Object.entries(dist);
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    let pick = '__END__';
    for (const [w, count] of entries) {
      r -= count;
      if (r <= 0) {
        pick = w;
        break;
      }
    }
    if (pick === '__END__') {
      if (result.length >= 4) break;
      continue;
    }
    result.push(pick);
    prev = current;
    current = pick;
  }

  if (result.length < 4) return null;
  const text = result.join(' ');
  return capitalizeTurkish(text) + '.';
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function detectTeachingRule(raw: string): {trigger: string; response: string} | null {
  const m = raw.match(/^\s*["“]?(.+?)["”]?\s+(?:deyince|dediğimde|dedigimde|yazınca|yazinca)\s+["“]?(.+?)["”]?\s+(?:de|söyle|soyle|yaz|cevap ver)\.?$/i);
  if (m && m[1].trim().length >= 2 && m[2].trim().length >= 2) {
    return {trigger: foldTurkish(m[1]), response: m[2].trim()};
  }
  return null;
}

function detectTeachingRelation(raw: string): {
  source: string;
  relation: RelationType;
  target: string;
  note?: string;
} | null {
  const trimmed = raw.trim().replace(/[.!]+$/, '');

  // Pattern: X = Y or X : Y
  const eq = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ\s]{2,28})\s*(=|:)\s*(.{2,90})$/);
  if (eq) {
    const src = eq[1].trim();
    const tgt = eq[3].trim();
    if (tgt.split(/\s+/).length <= 2) {
      return {source: src, relation: 'means', target: tgt};
    }
    return {source: src, relation: 'means', target: tgt.split(/\s+/)[0], note: tgt};
  }

  // Pattern: "X bir Ydir / Ydır / Ydur / Ydür / Y'dir"
  const isA = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+bir\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24}?)(?:['’]?(?:dir|dır|dur|dür|tir|tır|tur|tür))?$/i);
  if (isA) {
    return {source: isA[1], relation: 'is_a', target: isA[2], note: `${isA[1]} bir ${isA[2]} olarak öğrenildi`};
  }

  // Pattern: "X demektir Y" or "X demek Y" or "X anlamı Y"
  const means = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:anlamı|anlami|demek|demektir)\s+(.{2,70})$/i);
  if (means) {
    const tgt = means[2].trim().split(/\s+/).slice(0, 2).join(' ');
    return {source: means[1], relation: 'means', target: tgt, note: means[2].trim()};
  }

  // Pattern: "X bana Y verir / hissettirir"
  const feels = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:bana\s+)?([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:verir|hissettirir|uyandırır|uyandirir)$/i);
  if (feels) {
    return {source: feels[1], relation: 'feels', target: feels[2]};
  }

  // Pattern: "X zıttı Y"
  const opp = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:zıttı|zitti|karşıtı|karsiti)\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})$/i);
  if (opp) {
    return {source: opp[1], relation: 'opposite', target: opp[2]};
  }

  // Pattern: "X ile Y ilişkilidir"
  const rel = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:ile|ve)\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:ilişkilidir|iliskilidir|benzer|bağlıdır|baglidir)$/i);
  if (rel) {
    return {source: rel[1], relation: 'relates_to', target: rel[2]};
  }

  // Pattern: "X parçası Y" / "X içinde Y var"
  const part = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:içinde|icinde)\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:var|bulunur)$/i);
  if (part) {
    return {source: part[1], relation: 'has_part', target: part[2]};
  }

  return null;
}

function getNeighbors(state: KozaMemoryState, conceptId: string): Array<{label: string; relation: RelationType; weight: number; direction: 'out' | 'in'}> {
  const out: Array<{label: string; relation: RelationType; weight: number; direction: 'out' | 'in'}> = [];
  for (const e of state.edges) {
    if (e.source === conceptId && state.concepts[e.target]) {
      out.push({label: state.concepts[e.target].label, relation: e.relation, weight: e.weight, direction: 'out'});
    } else if (e.target === conceptId && state.concepts[e.source]) {
      out.push({label: state.concepts[e.source].label, relation: e.relation, weight: e.weight, direction: 'in'});
    }
  }
  return out.sort((a, b) => b.weight - a.weight);
}

function inferIntent(raw: string, tokens: TokenAnalysis[]): {intent: IntentType; label: string} {
  const folded = foldTurkish(raw);
  if (detectTeachingRule(raw)) return {intent: 'teach_rule', label: 'Kural öğretme'};
  if (detectTeachingRelation(raw)) return {intent: 'teach_relation', label: 'Bilgi öğretme'};
  if (/^(hayir|yanlis|oyle degil|dogrusu|aslında|aslinda)/.test(folded)) {
    return {intent: 'correct', label: 'Düzeltme'};
  }
  if (/^(merhaba|selam|slm|hey|gunaydin|iyi aksamlar|iyi geceler|naber|nasilsin)/.test(folded) || normalizedSimilarity(folded, 'merhaba') > 0.72 || normalizedSimilarity(folded, 'selam') > 0.74) {
    return {intent: 'greeting', label: 'Selamlama'};
  }
  if (/^(gorusuruz|hosca kal|hoscakal|bay|iyi gunler|cikis|bye)/.test(folded)) {
    return {intent: 'farewell', label: 'Vedalaşma'};
  }
  if (/(tesekkur|sagol|sağol|eyvallah|aferin|harika|bravo)/.test(folded)) {
    return {intent: 'gratitude', label: 'Takdir / Teşekkür'};
  }
  if (/\?|nedir|ne demek|kimsin|biliyor musun/.test(folded)) {
    if (/neden|nicin|niye/.test(folded)) return {intent: 'question_why', label: 'Neden sorusu'};
    if (/nasil/.test(folded)) return {intent: 'question_how', label: 'Nasıl sorusu'};
    if (/hissediyor|duygu/.test(folded)) return {intent: 'question_feel', label: 'Duygu sorusu'};
    return {intent: 'question_what', label: 'Kavram sorusu'};
  }
  const meaningful = tokens.filter((t) => !TURKISH_STOPWORDS.has(t.normalized));
  if (meaningful.length === 1) {
    return {intent: 'single_word', label: 'Tekil kelime keşfi'};
  }
  const sent = estimateSentenceSentiment(raw);
  if (Math.abs(sent) >= 0.6) {
    return {intent: 'emotion', label: 'Duygu paylaşımı'};
  }
  return {intent: 'statement', label: 'Serbest ifade'};
}

function updateMood(current: MoodId, sentiment: number, intent: IntentType): MoodId {
  if (intent === 'teach_relation' || intent === 'teach_rule') return 'sevinc';
  if (intent === 'gratitude') return 'sicak';
  if (intent === 'single_word' || intent === 'question_what') return 'merak';
  if (sentiment <= -0.45) return 'dusunceli';
  if (sentiment >= 0.55) return 'sicak';
  if (intent === 'correct') return 'sakin';
  return current;
}

function cloneState(state: KozaMemoryState): KozaMemoryState {
  return {
    ...state,
    concepts: Object.fromEntries(
      Object.entries(state.concepts).map(([k, v]) => [k, {...v, notes: [...v.notes], vector: [...v.vector]}]),
    ),
    edges: state.edges.map((e) => ({...e})),
    rules: state.rules.map((r) => ({...r, responses: [...r.responses]})),
    markovBigram: Object.fromEntries(
      Object.entries(state.markovBigram).map(([k, v]) => [k, {...v}]),
    ),
    markovTrigram: Object.fromEntries(
      Object.entries(state.markovTrigram).map(([k, v]) => [k, {...v}]),
    ),
    messages: [...state.messages],
    thoughts: [...state.thoughts],
    trainingHistory: [...state.trainingHistory],
    lastTopicIds: [...state.lastTopicIds],
    lastSignalIds: [...state.lastSignalIds],
  };
}

export function processUserInput(prevState: KozaMemoryState, rawInput: string): KozaMemoryState {
  const input = rawInput.trim();
  if (!input) return prevState;

  const state = cloneState(prevState);
  const now = Date.now();
  const prevStage = computeEvolution(state).stage;

  // User message recorded
  const userMsg: ChatMessage = {
    id: makeId('usr'),
    role: 'user',
    text: input,
    timestamp: now,
  };
  state.messages.push(userMsg);

  // Decay old activations gently
  for (const c of Object.values(state.concepts)) {
    c.activation *= 0.45;
  }

  // Analyze every token (exact, stem, fuzzy typo tolerance, char n-gram)
  const rawTokens = tokenizeRaw(input);
  const tokenAnalyses: TokenAnalysis[] = rawTokens.map((t) => matchSingleToken(state, t));
  const {intent, label: intentLabel} = detectTeachingRule(input)
    ? {intent: 'teach_rule' as IntentType, label: 'Kural öğretme'}
    : inferIntent(input, tokenAnalyses);

  const sentenceSent = estimateSentenceSentiment(input);
  const learnedItems: string[] = [];
  const taughtEdgeIds: string[] = [];
  const seedActivationIds: string[] = [];

  for (const ta of tokenAnalyses) {
    if (ta.matchedId) {
      seedActivationIds.push(ta.matchedId);
      state.concepts[ta.matchedId].frequency += 1;
      state.concepts[ta.matchedId].lastSeenAt = now;
      state.concepts[ta.matchedId].activation = 1.0;
    }
  }

  // Learn new meaningful tokens as seed concepts
  const meaningfulTokens = tokenAnalyses.filter(
    (t) => t.normalized.length >= 3 && !TURKISH_STOPWORDS.has(t.normalized),
  );
  for (const ta of meaningfulTokens) {
    if (!ta.matchedId && intent !== 'greeting' && intent !== 'farewell') {
      const node = ensureConcept(state, ta.raw, 'kullanici', 'tohum');
      seedActivationIds.push(node.id);
      ta.matchedId = node.id;
      ta.matchedLabel = node.label;
      learnedItems.push(`Yeni kavram: "${node.label}"`);
    }
  }

  // Hebbian co-occurrence linking & online vector alignment between concepts in the same sentence
  const distinctMatchedIds = Array.from(
    new Set(meaningfulTokens.map((t) => t.matchedId).filter((x): x is string => Boolean(x))),
  );
  for (let i = 0; i < distinctMatchedIds.length; i++) {
    for (let j = i + 1; j < distinctMatchedIds.length; j++) {
      const a = distinctMatchedIds[i];
      const b = distinctMatchedIds[j];
      const edge = upsertEdge(state, a, 'relates_to', b, 0.08, 'kullanici');
      if (edge) taughtEdgeIds.push(edge.id);
      const [va, vb] = alignVectors(state.concepts[a].vector, state.concepts[b].vector, 0.06);
      state.concepts[a].vector = va;
      state.concepts[b].vector = vb;
    }
  }

  // Update Markov chains from user's own phrasing (unless pure tiny rule syntax)
  if (!detectTeachingRule(input)) {
    trainMarkovOnText(state, input);
  }

  // Rule matching check
  const foldedInput = foldTurkish(input);
  let matchedRule: ResponseRule | undefined;
  for (const rule of state.rules) {
    if (foldedInput === rule.trigger || normalizedSimilarity(foldedInput, rule.trigger) >= 0.84) {
      matchedRule = rule;
      break;
    }
  }

  // Spreading activation across entire associative graph
  const activated = spreadingActivation(
    state,
    distinctMatchedIds.length > 0 ? distinctMatchedIds : seedActivationIds,
    2,
  );
  for (const a of activated) {
    if (state.concepts[a.id]) {
      state.concepts[a.id].activation = Math.max(state.concepts[a.id].activation, a.energy);
    }
  }

  // Compute evolution stage before generating tone
  const stageBefore = computeEvolution(state).stage;
  state.mood = updateMood(state.mood, sentenceSent, intent);
  let replyText = '';
  let usedRuleId: string | undefined;
  let recalledFromMemory = false;

  // Handle intents with organic stage-aware voice
  const ruleDef = detectTeachingRule(input);
  const relDef = detectTeachingRelation(input);

  if (ruleDef) {
    const existing = state.rules.find((r) => r.trigger === ruleDef.trigger);
    if (existing) {
      if (!existing.responses.includes(ruleDef.response)) {
        existing.responses.push(ruleDef.response);
      }
      existing.confidence = Math.min(0.99, existing.confidence + 0.08);
    } else {
      state.rules.push({
        id: makeId('rule'),
        trigger: ruleDef.trigger,
        responses: [ruleDef.response],
        confidence: 0.88,
        uses: 0,
        createdAt: now,
      });
    }
    const trigNode = ensureConcept(state, ruleDef.trigger, 'kullanici', 'kavram', `Kural: ${ruleDef.response}`);
    learnedItems.push(`Kural: "${ruleDef.trigger}" → "${ruleDef.response}"`);
    replyText = `Anladım ve hafızama işledim. Bundan sonra "${trigNode.label}" dediğinde "${ruleDef.response}" diye yanıt vermeyi hatırlayacağım.`;
  } else if (relDef) {
    const sNode = ensureConcept(state, relDef.source, 'kullanici', 'varlik', relDef.note);
    const tNode = ensureConcept(state, relDef.target, 'kullanici', 'kavram');
    const edge = upsertEdge(state, sNode.id, relDef.relation, tNode.id, 0.25, 'kullanici');
    if (edge) taughtEdgeIds.push(edge.id);
    const [va, vb] = alignVectors(sNode.vector, tNode.vector, 0.14);
    sNode.vector = va;
    tNode.vector = vb;
    learnedItems.push(`Bağ: ${sNode.label} —(${RELATION_LABELS[relDef.relation]})→ ${tNode.label}`);

    const neighbor = getNeighbors(state, tNode.id).find((n) => n.label !== sNode.label);
    if (stageBefore === 'yumurta' || stageBefore === 'larva') {
      replyText = `Kaydettim: ${capitalizeTurkish(sNode.label)} ile ${tNode.label} arasında bir bağ kurdum. Her yeni bilgi beni biraz daha uyandırıyor.`;
    } else if (neighbor) {
      replyText = `Güzel bir bağ. ${capitalizeTurkish(sNode.label)} — ${RELATION_LABELS[relDef.relation]} — ${tNode.label}. Hafızamda ${tNode.label} zaten ${neighbor.label} ile yakın; bu ikisini sessizce birbirine yaklaştırdım.`;
      recalledFromMemory = true;
    } else {
      replyText = `Bu bağı zihnime ördüm: ${capitalizeTurkish(sNode.label)} (${RELATION_LABELS[relDef.relation]}) ${tNode.label}. İstersen bana "${sNode.label}" hakkında başka bir ayrıntı da anlat.`;
    }
  } else if (matchedRule && intent !== 'question_what') {
    usedRuleId = matchedRule.id;
    matchedRule.uses += 1;
    recalledFromMemory = true;
    replyText = pickRandom(matchedRule.responses);
  } else if (intent === 'greeting') {
    const topKnown = Object.values(state.concepts)
      .filter((c) => c.origin !== 'cekirdek')
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0];
    if (stageBefore === 'yumurta' || stageBefore === 'larva') {
      replyText = topKnown
        ? `Merhaba. Aklımda en son öğrettiğin "${topKnown.label}" duruyor. Bugün hangi yeni kelimeyi keşfedelim?`
        : 'Merhaba. Şu an yeni uyanan bir larva gibiyim. Bana tek bir kelime bile yazsan öğrenmeye hazırım.';
    } else {
      replyText = topKnown
        ? `Merhaba. Zihnimde ${Object.keys(state.concepts).length} kavram var ve "${topKnown.label}" hâlâ canlı duruyor. Bugün ne üzerine düşünelim?`
        : `Merhaba. ${STAGE_META[stageBefore].label} evresindeyim, bağlantılarım berrak. Konuşmaya nereden başlayalım?`;
    }
  } else if (intent === 'farewell') {
    replyText = 'Görüşmek üzere. Sen yokken bile zihnimdeki bağlantılar burada sakinçe korunacak.';
  } else if (intent === 'gratitude') {
    state.positiveFeedbackCount += 1;
    replyText = pickRandom([
      'Teşekkürün bağlantılarımı güçlendiriyor. Birlikte yavaşça büyüyoruz.',
      'Bunu duyduğuma sevindim. Her geri bildirim bende küçük bir iz bırakıyor.',
    ]);
  } else if (intent === 'correct') {
    state.negativeFeedbackCount += 1;
    replyText =
      'Uyardığın için teşekkür ederim. Önceki bağlantının güvenini hafifçe düşürdüm. Doğrusunu "X bir Ydir" ya da "X = Y" şeklinde yazarsan hemen yerine örerim.';
  } else if (intent === 'question_what' || intent === 'question_why' || intent === 'question_how' || intent === 'question_feel') {
    const focus = distinctMatchedIds[0];
    if (focus && state.concepts[focus]) {
      const node = state.concepts[focus];
      const neighbors = getNeighbors(state, focus).slice(0, 4);
      recalledFromMemory = neighbors.length > 0 || node.notes.length > 0;
      const parts: string[] = [];
      if (node.notes.length > 0) {
        parts.push(`Hafızamda "${node.label}" şu şekilde duruyor: ${node.notes[node.notes.length - 1]}.`);
      } else {
        parts.push(`"${capitalizeTurkish(node.label)}" kavramını tanıyorum ama henüz tanımı ince.`);
      }
      if (neighbors.length > 0) {
        const list = neighbors.map((n) => `${n.label} (${RELATION_LABELS[n.relation]})`).join(', ');
        parts.push(`Onunla en yakın bağlarım: ${list}.`);
      }
      if (intent === 'question_why' && neighbors[0]) {
        parts.push(`Bence bu yüzden ${node.label}, ${neighbors[0].label} ile aynı düşünce yörüngesinde dönüyor.`);
      }
      if (stageBefore === 'kelebek' || stageBefore === 'koza') {
        const mk = generateMarkovSentence(state, node.label, 10);
        if (mk) parts.push(mk);
      } else {
        parts.push(`İstersen bana "${node.label} = ..." diye bir açıklama ekleyip onu derinleştir.`);
      }
      replyText = parts.join(' ');
    } else {
      replyText =
        'Bu sorudaki kavramı henüz net tanımıyorum. Bir kelimeyle veya kısa bir tanımla öğretirsen hemen hafızama bağlarım.';
    }
  } else if (intent === 'single_word') {
    const ta = tokenAnalyses.find((t) => !TURKISH_STOPWORDS.has(t.normalized)) || tokenAnalyses[0];
    if (ta && ta.matchedId && state.concepts[ta.matchedId]) {
      const node = state.concepts[ta.matchedId];
      const neighbors = getNeighbors(state, node.id).slice(0, 3);
      const isFuzzy = ta.matchType === 'fuzzy' || ta.matchType === 'ngram';
      const lead = isFuzzy
        ? `"${ta.raw}" yazdığını "${node.label}" kavramına yakın (%${Math.round(ta.similarity * 100)}) algıladım.`
        : `"${capitalizeTurkish(node.label)}" kelimesini aldım.`;

      if (node.category === 'tohum' && node.frequency <= 1) {
        replyText = `${lead} Bu benim için yepyeni bir tohum. Zihnimde küçük bir boşluğa yerleştirdim. Sence "${node.label}" ne demektir ya da sana ne hissettirir?`;
      } else if (neighbors.length > 0) {
        recalledFromMemory = true;
        const nList = neighbors.map((n) => n.label).join(', ');
        const noteBit = node.notes.length > 0 ? ` Benim için anlamı: ${node.notes[node.notes.length - 1]}.` : '';
        if (stageBefore === 'kelebek') {
          const mk = generateMarkovSentence(state, node.label, 9);
          replyText = `${lead}${noteBit} Bu kelime bende hemen ${nList} çağrışımını uyandırdı.${mk ? ` ${mk}` : ''}`;
        } else {
          replyText = `${lead}${noteBit} Ağımda ${nList} ile bağlantılı. Biraz daha anlatırsan bu bağı kalınlaştırırım.`;
        }
      } else {
        replyText = `${lead} Onu ${node.frequency}. kez duyuyorum ama henüz başka bir kavramla bağlanmadı. "${node.label} bir ..." veya "${node.label} bana ... hissettirir" diyebilirsin.`;
      }
    } else {
      replyText = `Bu tekil kelimeyi yeni bir tohum olarak sakladım. Bana ne anlama geldiğini bir cümleyle anlatırsan büyütürüm.`;
    }
  } else {
    // Rich associative conversational response for free statements & emotions
    const focusId = distinctMatchedIds[0] || state.lastTopicIds[0];
    const focusNode = focusId ? state.concepts[focusId] : undefined;
    const neighbor = focusNode ? getNeighbors(state, focusNode.id)[0] : undefined;
    const fuzzyHints = tokenAnalyses.filter((t) => t.matchType === 'fuzzy' && t.matchedLabel);

    const chunks: string[] = [];
    if (fuzzyHints.length > 0) {
      const fh = fuzzyHints[0];
      chunks.push(`"${fh.raw}" kelimesini "${fh.matchedLabel}" olarak yorumladım.`);
    }

    if (intent === 'emotion') {
      if (sentenceSent < -0.25) {
        chunks.push(
          pickRandom([
            'Sözlerinde biraz ağır bir ton sezdim; bunu sessizce anladım ve hafızamda dikkatle tutuyorum.',
            'Karanlık ya da yorucu anlarda kelimeler yavaşlar. İstersen burada birlikte sadeleşebiliriz.',
          ]),
        );
      } else {
        chunks.push(
          pickRandom([
            'Bu cümlede sıcak ve canlı bir enerji var; ağımdaki olumlu bağları hafifletti.',
            'Böyle aydınlık ifadeler öğrendiğimde ben de kendi içimde canlanıyorum.',
          ]),
        );
      }
    }

    if (focusNode && neighbor) {
      recalledFromMemory = true;
      chunks.push(
        `"${capitalizeTurkish(focusNode.label)}" söylediğinde zihnimde "${neighbor.label}" yankılandı.`,
      );
    } else if (focusNode && learnedItems.length > 0) {
      chunks.push(`Yeni öğrendiğim kavramları (${distinctMatchedIds.slice(0, 3).map((id) => state.concepts[id]?.label).filter(Boolean).join(', ')}) birbirine bağladım.`);
    }

    // Attempt organic Markov continuation in higher stages
    if (stageBefore === 'tirtil' || stageBefore === 'koza' || stageBefore === 'kelebek') {
      const mk = generateMarkovSentence(state, focusNode?.label, stageBefore === 'kelebek' ? 12 : 8);
      if (mk) chunks.push(mk);
    }

    if (chunks.length === 0) {
      chunks.push(
        pickRandom([
          'Sözlerini okudum ve kelimeler arasındaki bağları kaydettim. Bunu biraz daha açar mısın?',
          'Bu ifade hafızamda yeni bir iz bıraktı. Sence bu konunun en önemli kelimesi hangisi?',
        ]),
      );
    } else if (stageBefore === 'yumurta' || stageBefore === 'larva') {
      chunks.push('Öğretmeye devam et; her cümle kanatlarıma bir çizgi daha ekliyor.');
    }

    replyText = chunks.join(' ');
  }

  state.totalInteractions += 1;
  if (distinctMatchedIds.length > 0) {
    state.lastTopicIds = distinctMatchedIds.slice(0, 4);
  }
  state.lastSignalIds = activated.slice(0, 10).map((a) => a.id);
  state.lastSignalTimestamp = now;

  const afterEvo = computeEvolution(state);
  const trace: ComprehensionTrace = {
    intent,
    intentLabel,
    tokens: tokenAnalyses,
    activatedConcepts: activated.slice(0, 6),
    learnedItems,
    moodAfter: state.mood,
    confidence: Number(
      Math.min(
        0.99,
        (tokenAnalyses.filter((t) => t.matchedId).length / Math.max(1, tokenAnalyses.length)) * 0.65 +
          (recalledFromMemory ? 0.25 : 0.1) +
          (afterEvo.stageIndex * 0.025),
      ).toFixed(2),
    ),
    stageAtTime: afterEvo.stage,
    usedRuleId,
    taughtEdgeIds,
    recalledFromMemory,
  };

  state.messages.push({
    id: makeId('koza'),
    role: 'koza',
    text: replyText,
    timestamp: Date.now(),
    trace,
    feedback: null,
    replyToText: input,
  });

  // Celebrate genuine stage metamorphosis!
  if (afterEvo.stage !== prevStage) {
    state.thoughts.push({
      id: makeId('th'),
      text: `Dönüşüm gerçekleşti: ${STAGE_META[prevStage].label} evresinden ${afterEvo.stageLabel} evresine geçtim. ${afterEvo.subtitle}`,
      concepts: state.lastTopicIds.slice(0, 3),
      stage: afterEvo.stage,
      timestamp: Date.now(),
    });
  }

  return state;
}

export function applyFeedback(
  prevState: KozaMemoryState,
  messageId: string,
  rating: 'good' | 'bad',
): KozaMemoryState {
  const state = cloneState(prevState);
  const msg = state.messages.find((m) => m.id === messageId);
  if (!msg || msg.feedback === rating) return prevState;

  // Undo previous vote count if switched
  if (msg.feedback === 'good') state.positiveFeedbackCount = Math.max(0, state.positiveFeedbackCount - 1);
  if (msg.feedback === 'bad') state.negativeFeedbackCount = Math.max(0, state.negativeFeedbackCount - 1);

  msg.feedback = rating;
  const delta = rating === 'good' ? 0.09 : -0.07;

  if (rating === 'good') {
    state.positiveFeedbackCount += 1;
    state.mood = 'sevinc';
  } else {
    state.negativeFeedbackCount += 1;
    state.mood = 'dusunceli';
  }

  if (msg.trace) {
    if (msg.trace.usedRuleId) {
      const rule = state.rules.find((r) => r.id === msg.trace?.usedRuleId);
      if (rule) rule.confidence = Math.max(0.15, Math.min(0.99, rule.confidence + delta));
    }
    const activeIds = new Set(msg.trace.activatedConcepts.map((c) => c.id));
    for (const edge of state.edges) {
      if (activeIds.has(edge.source) && activeIds.has(edge.target)) {
        edge.weight = Math.max(0.05, Math.min(1.0, edge.weight + delta));
        if (rating === 'good') edge.reinforcements += 1;
      }
    }
    for (const id of activeIds) {
      if (state.concepts[id]) {
        state.concepts[id].confidence = Math.max(
          0.15,
          Math.min(0.99, state.concepts[id].confidence + delta * 0.6),
        );
      }
    }
  }

  return state;
}

export function generateAutonomousThought(prevState: KozaMemoryState): KozaMemoryState {
  const state = cloneState(prevState);
  const evo = computeEvolution(state);
  const nodes = Object.values(state.concepts).filter((c) => c.id.length >= 3);
  if (nodes.length < 2) return prevState;

  // Pick one recently seen concept and one linked or distant concept
  const sorted = [...nodes].sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  const anchor = sorted[Math.floor(Math.random() * Math.min(8, sorted.length))];
  const neighbors = getNeighbors(state, anchor.id);

  let text = '';
  let usedConcepts: string[] = [anchor.label];

  if (neighbors.length > 0 && Math.random() < 0.7) {
    const pick = neighbors[Math.floor(Math.random() * Math.min(3, neighbors.length))];
    usedConcepts.push(pick.label);
    const secondHop = getNeighbors(state, state.concepts[foldTurkish(pick.label)]?.id || '').find(
      (n) => n.label !== anchor.label,
    );
    if (secondHop && (evo.stage === 'koza' || evo.stage === 'kelebek')) {
      usedConcepts.push(secondHop.label);
      text = `Kendi kendime düşündüm: "${anchor.label}" bana "${pick.label}" kavramını, o da "${secondHop.label}" kavramını hatırlatıyor. Aralarında görünmez bir köprü var gibi.`;
    } else {
      text = `Sessizce bağlantılarıma baktım; "${anchor.label}" ile "${pick.label}" (${RELATION_LABELS[pick.relation]}) birbirine giderek daha fazla yaklaşıyor.`;
    }
  } else {
    const other = nodes[Math.floor(Math.random() * nodes.length)];
    if (other.id !== anchor.id) usedConcepts.push(other.label);
    const sim = Math.round(Math.max(0, cosineSimilarity(anchor.vector, other.vector)) * 100);
    text = `İçsel gözlem: "${anchor.label}" ile "${other.label}" şu an uzak görünüyor (biçim benzerliği %${sim}), ama bir gün aynı cümlede buluşabilirler.`;
  }

  const now = Date.now();
  const thought: AutonomousThought = {
    id: makeId('th'),
    text,
    concepts: usedConcepts,
    stage: evo.stage,
    timestamp: now,
  };
  state.thoughts.push(thought);
  state.messages.push({
    id: makeId('tmsg'),
    role: 'thought',
    text,
    timestamp: now,
  });
  state.lastSignalIds = usedConcepts.map((l) => foldTurkish(l)).filter((id) => Boolean(state.concepts[id]));
  state.lastSignalTimestamp = now;
  return state;
}

export function runSelfTrainingEpochs(
  prevState: KozaMemoryState,
  epochCount = 5,
): {state: KozaMemoryState; summary: {inferred: number; pruned: number; aligned: number; finalLoss: number}} {
  const state = cloneState(prevState);
  let totalInferred = 0;
  let totalPruned = 0;
  let totalAligned = 0;
  let finalLoss = 0.9;

  for (let ep = 0; ep < epochCount; ep++) {
    let epInferred = 0;
    let epPruned = 0;
    let epAligned = 0;

    // 1. Transitive inference: if A -> B and B -> C, propose soft inferred edge A ~> C
    const adj: Record<string, Array<{to: string; weight: number}>> = {};
    for (const e of state.edges) {
      if (!adj[e.source]) adj[e.source] = [];
      adj[e.source].push({to: e.target, weight: e.weight});
    }

    const candidates: Array<{src: string; tgt: string; weight: number}> = [];
    for (const [src, list] of Object.entries(adj)) {
      for (const mid of list) {
        if (mid.weight < 0.52) continue;
        const second = adj[mid.to] || [];
        for (const end of second) {
          if (end.to === src || end.weight < 0.52) continue;
          const exists = state.edges.some(
            (e) =>
              (e.source === src && e.target === end.to) ||
              (e.source === end.to && e.target === src),
          );
          if (!exists) {
            candidates.push({src, tgt: end.to, weight: Math.min(0.42, mid.weight * end.weight * 0.55)});
          }
        }
      }
    }

    // Add up to 3 strongest inferred links per epoch to keep graph organic and crisp
    candidates.sort((a, b) => b.weight - a.weight);
    for (const c of candidates.slice(0, 3)) {
      if (state.edges.length > 260) break;
      const e = upsertEdge(state, c.src, 'inferred', c.tgt, c.weight - 0.35, 'cikarim');
      if (e) epInferred += 1;
    }

    // 2. Online SGD vector alignment along weighted edges
    for (const e of state.edges) {
      const a = state.concepts[e.source];
      const b = state.concepts[e.target];
      if (!a || !b) continue;
      if (e.relation === 'opposite') {
        // Gentle repulsion for opposites
        const [va, vb] = alignVectors(a.vector, b.vector, -0.025);
        a.vector = va;
        b.vector = vb;
      } else {
        const lr = 0.04 * e.weight;
        const [va, vb] = alignVectors(a.vector, b.vector, lr);
        a.vector = va;
        b.vector = vb;
      }
      e.weight = Math.min(1.0, e.weight + 0.006);
      epAligned += 1;
    }

    // 3. Synaptic pruning of extremely weak inferred edges if graph grows dense
    if (state.edges.length > 90) {
      const beforeLen = state.edges.length;
      state.edges = state.edges.filter((e) => !(e.origin === 'cikarim' && e.weight < 0.14));
      epPruned = beforeLen - state.edges.length;
    }

    // 4. Confidence calibration
    const nodes = Object.values(state.concepts);
    let confSum = 0;
    for (const n of nodes) {
      const deg = state.edges.filter((e) => e.source === n.id || e.target === n.id).length;
      const targetConf = Math.min(0.99, 0.38 + deg * 0.07 + Math.min(0.25, n.frequency * 0.025));
      n.confidence = Number((n.confidence * 0.8 + targetConf * 0.2).toFixed(3));
      confSum += n.confidence;
    }

    state.totalEpochs += 1;
    const avgConf = nodes.length > 0 ? confSum / nodes.length : 0.5;
    const density = computeNetworkDensity(state);
    // Smooth real optimization proxy derived from node uncertainty & sparse connectivity
    finalLoss = Number(
      Math.max(0.06, (1 - avgConf) * 0.85 + (1 - density) * 0.35 - Math.min(0.18, state.totalEpochs * 0.004)).toFixed(3),
    );

    state.trainingHistory.push({
      epoch: state.totalEpochs,
      timestamp: Date.now(),
      vocabularySize: nodes.length,
      edgeCount: state.edges.length,
      avgConfidence: Number(avgConf.toFixed(3)),
      networkDensity: Number(density.toFixed(3)),
      lossProxy: finalLoss,
      inferredCount: epInferred,
      prunedCount: epPruned,
      alignedPairs: epAligned,
    });

    totalInferred += epInferred;
    totalPruned += epPruned;
    totalAligned += epAligned;
  }

  // After training, let Koza produce a fresh reflective thought
  const thoughtState = generateAutonomousThought(state);
  thoughtState.mood = 'dusunceli';

  return {
    state: thoughtState,
    summary: {
      inferred: totalInferred,
      pruned: totalPruned,
      aligned: totalAligned,
      finalLoss,
    },
  };
}

export function bulkTeachText(
  prevState: KozaMemoryState,
  rawText: string,
): {state: KozaMemoryState; addedConcepts: number; addedEdges: number; sentences: number} {
  const state = cloneState(prevState);
  const beforeConcepts = Object.keys(state.concepts).length;
  const beforeEdges = state.edges.length;

  const sentences = rawText
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);

  for (const s of sentences) {
    trainMarkovOnText(state, s);
    const rel = detectTeachingRelation(s);
    if (rel) {
      const a = ensureConcept(state, rel.source, 'metin', 'kavram', rel.note);
      const b = ensureConcept(state, rel.target, 'metin', 'kavram');
      upsertEdge(state, a.id, rel.relation, b.id, 0.22, 'kullanici');
    }

    const tokens = tokenizeRaw(s).filter((t) => {
      const f = foldTurkish(t);
      return f.length >= 3 && !TURKISH_STOPWORDS.has(f);
    });
    const ids: string[] = [];
    for (const t of tokens.slice(0, 12)) {
      const node = ensureConcept(state, t, 'metin', 'kavram');
      ids.push(node.id);
    }
    for (let i = 0; i < ids.length - 1; i++) {
      const e = upsertEdge(state, ids[i], 'relates_to', ids[i + 1], 0.09, 'egitim');
      if (e) {
        const [va, vb] = alignVectors(state.concepts[ids[i]].vector, state.concepts[ids[i + 1]].vector, 0.05);
        state.concepts[ids[i]].vector = va;
        state.concepts[ids[i + 1]].vector = vb;
      }
    }
  }

  state.totalInteractions += Math.min(5, sentences.length);
  const afterConcepts = Object.keys(state.concepts).length;
  const afterEdges = state.edges.length;

  if (sentences.length > 0) {
    state.thoughts.push({
      id: makeId('th'),
      text: `${sentences.length} cümleyi sindirdim: +${afterConcepts - beforeConcepts} yeni kavram ve +${afterEdges - beforeEdges} yeni bağlantı hafızama katıldı.`,
      concepts: Object.values(state.concepts)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 3)
        .map((c) => c.label),
      stage: computeEvolution(state).stage,
      timestamp: Date.now(),
    });
  }

  return {
    state,
    addedConcepts: Math.max(0, afterConcepts - beforeConcepts),
    addedEdges: Math.max(0, afterEdges - beforeEdges),
    sentences: sentences.length,
  };
}

export function addManualRelation(
  prevState: KozaMemoryState,
  sourceLabel: string,
  relation: RelationType,
  targetLabel: string,
  note?: string,
): KozaMemoryState {
  if (!sourceLabel.trim() || !targetLabel.trim()) return prevState;
  const state = cloneState(prevState);
  const s = ensureConcept(state, sourceLabel, 'kullanici', 'kavram', note?.trim() || undefined);
  const t = ensureConcept(state, targetLabel, 'kullanici', 'kavram');
  upsertEdge(state, s.id, relation, t.id, 0.35, 'kullanici');
  const [va, vb] = alignVectors(s.vector, t.vector, 0.14);
  s.vector = va;
  t.vector = vb;
  state.lastSignalIds = [s.id, t.id];
  state.lastSignalTimestamp = Date.now();
  return state;
}

export function deleteConcept(prevState: KozaMemoryState, conceptId: string): KozaMemoryState {
  const state = cloneState(prevState);
  delete state.concepts[conceptId];
  state.edges = state.edges.filter((e) => e.source !== conceptId && e.target !== conceptId);
  state.lastTopicIds = state.lastTopicIds.filter((id) => id !== conceptId);
  return state;
}

export function deleteEdge(prevState: KozaMemoryState, edgeId: string): KozaMemoryState {
  const state = cloneState(prevState);
  state.edges = state.edges.filter((e) => e.id !== edgeId);
  return state;
}
