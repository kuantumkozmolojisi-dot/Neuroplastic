import {
  AutonomousThought,
  ChatMessage,
  ComprehensionTrace,
  ConceptNode,
  EvolutionSnapshot,
  IntentType,
  KozaMemoryState,
  LabBenchmarkItem,
  MoodId,
  NeuralPulseEvent,
  RelationType,
  ResponseRule,
  StageGate,
  StageId,
  SynapticEdge,
  TokenAnalysis,
} from './types';
import {
  alignVectors,
  buildCharNgramVector,
  capitalizeTurkish,
  charNgramOverlap,
  computePhoneticProfile,
  cosineSimilarity,
  estimateSentenceSentiment,
  estimateWordSentiment,
  foldTurkish,
  normalizedSimilarity,
  phoneticSimilarity,
  stemTurkish,
  tokenizeRaw,
  TURKISH_STOPWORDS,
} from './turkishNlp';
import {
  buildSeedBenchmark,
  buildSeedConcepts,
  buildSeedEdges,
  buildSeedRules,
  getSeedCorpus,
} from './seedKnowledge';
import {KNOWLEDGE_PACKS} from './extensionPacks';
import {
  applyHebbianPlasticity,
  buildLiveMindTrace,
  detectPreferredStyleCommand,
  inferEdgePolarity,
} from './mindEngine';
import {detectContradictions, runBenchmarkEvaluation} from './labEngine';
import {buildSeedGrammarRules, buildSeedVocabulary} from './languageEngine';
import {createDefaultModelConfig, retrieveCitedContext} from './modelAdapter';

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
  phonetic: 'sescil yakınlık',
  supports: 'destekler',
  contradicts: 'çelişir',
  causal: 'nedensel',
  similar: 'benzer',
  prerequisite: 'ön koşul',
};

export const VERIFICATION_LABELS = {
  dogrulandi: 'Doğrulandı',
  hipotez: 'Hipotez (Sınanmadı)',
  celiskili: 'Çelişkili',
  duzeltildi: 'Düzeltildi',
};

export const STAGE_META: Record<
  StageId,
  {index: number; label: string; subtitle: string}
> = {
  yumurta: {
    index: 0,
    label: 'Yumurta',
    subtitle: 'Temel kelime ve kavramları kaydetmeye başlar.',
  },
  larva: {
    index: 1,
    label: 'Larva',
    subtitle: 'Kavramlar arası ilişkileri ve kaynaklarını kurar.',
  },
  tirtil: {
    index: 2,
    label: 'Tırtıl',
    subtitle: 'Bağlamı korur, bilgileri gerçek testlerde hatırlar.',
  },
  koza: {
    index: 3,
    label: 'Koza',
    subtitle: 'Kendi bilgilerini test eder, çelişkileri ve hataları düzeltir.',
  },
  kelebek: {
    index: 4,
    label: 'Kelebek',
    subtitle: 'Bağımsız testlerde doğrulanmış yüksek doğrulukla çıkarım yapar.',
  },
};

export const MOOD_LABELS: Record<MoodId, string> = {
  merak: 'Meraklı',
  sakin: 'Sakin',
  sicak: 'Sıcak',
  sevinc: 'Canlı',
  dusunceli: 'Düşünceli',
};

const PRONOUN_TOKENS = new Set(['o', 'bu', 'su', 'onu', 'onun', 'bunu', 'bunun', 'sunu', 'ona', 'buna']);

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

export function normalizeLoadedState(parsed: Partial<KozaMemoryState>): KozaMemoryState {
  const base = createInitialState();
  const now = Date.now();
  const concepts: Record<string, ConceptNode> = {};
  for (const [k, v] of Object.entries(parsed.concepts || {})) {
    concepts[k] = {
      ...v,
      membranePotential: typeof v.membranePotential === 'number' ? v.membranePotential : 0,
      phonetic: v.phonetic || computePhoneticProfile(v.label),
      senses: Array.isArray(v.senses) ? v.senses : [],
      revisions: Array.isArray(v.revisions) ? v.revisions : [],
      sourceLabel: v.sourceLabel || (v.origin === 'cekirdek' ? 'Çekirdek sözlük' : 'Kullanıcı'),
      verificationStatus: v.verificationStatus || 'hipotez',
      memoryStrength:
        typeof v.memoryStrength === 'number'
          ? v.memoryStrength
          : v.verificationStatus === 'dogrulandi'
            ? 0.72
            : 0.42,
      firingThreshold: typeof v.firingThreshold === 'number' ? v.firingThreshold : 0.35,
    };
  }
  const edges: SynapticEdge[] = (parsed.edges || []).map((e) => ({
    ...e,
    myelination: typeof e.myelination === 'number' ? e.myelination : Math.min(0.95, 0.25 + e.weight * 0.6),
    polarity: e.polarity ?? inferEdgePolarity(e),
    decayRate: typeof e.decayRate === 'number' ? e.decayRate : 0.08,
    strengthHistory: Array.isArray(e.strengthHistory) ? e.strengthHistory : [],
    verificationStatus: e.verificationStatus || 'hipotez',
    sourceLabel: e.sourceLabel || (e.origin === 'cekirdek' ? 'Çekirdek sözlük' : 'Kullanıcı'),
    reviewIntervalHours: typeof e.reviewIntervalHours === 'number' ? e.reviewIntervalHours : 6,
    easeFactor: typeof e.easeFactor === 'number' ? e.easeFactor : 2.5,
    nextReviewAt: typeof e.nextReviewAt === 'number' ? e.nextReviewAt : now,
    correctStreak: typeof e.correctStreak === 'number' ? e.correctStreak : 0,
    lapses: typeof e.lapses === 'number' ? e.lapses : 0,
  }));
  return {
    ...base,
    ...parsed,
    version: 4,
    concepts,
    edges,
    experiences: Array.isArray(parsed.experiences) ? parsed.experiences : [],
    benchmarkItems:
      Array.isArray(parsed.benchmarkItems) && parsed.benchmarkItems.length > 0
        ? parsed.benchmarkItems
        : base.benchmarkItems,
    labReports: Array.isArray(parsed.labReports) ? parsed.labReports : [],
    researchReports: Array.isArray(parsed.researchReports) ? parsed.researchReports : [],
    installedPacks: Array.isArray(parsed.installedPacks) ? parsed.installedPacks : [],
    errorsCorrectedCount: typeof parsed.errorsCorrectedCount === 'number' ? parsed.errorsCorrectedCount : 0,
    lastReferentId: parsed.lastReferentId ?? null,
    preferredStyle: parsed.preferredStyle || 'dengeli',
    lastMindTrace: parsed.lastMindTrace ?? null,
    lastPrunedCount: typeof parsed.lastPrunedCount === 'number' ? parsed.lastPrunedCount : 0,
    personalMemory: Array.isArray(parsed.personalMemory) ? parsed.personalMemory : [],
    researchTasks: Array.isArray(parsed.researchTasks) ? parsed.researchTasks : [],
    webSources: Array.isArray(parsed.webSources) ? parsed.webSources : [],
    vocabularyEntries:
      Array.isArray(parsed.vocabularyEntries) && parsed.vocabularyEntries.length > 0
        ? parsed.vocabularyEntries
        : base.vocabularyEntries,
    grammarRules:
      Array.isArray(parsed.grammarRules) && parsed.grammarRules.length > 0
        ? parsed.grammarRules
        : base.grammarRules,
    modelConfig: parsed.modelConfig
      ? {
          ...createDefaultModelConfig(),
          ...parsed.modelConfig,
          maxDailyWebQueries:
            typeof parsed.modelConfig.maxDailyWebQueries === 'number' &&
            parsed.modelConfig.maxDailyWebQueries >= 5000
              ? parsed.modelConfig.maxDailyWebQueries
              : 5000,
        }
      : createDefaultModelConfig(),
    eventLog: Array.isArray(parsed.eventLog) ? parsed.eventLog : [],
    activeAgent: null,
    agentRunHistory: Array.isArray(parsed.agentRunHistory) ? parsed.agentRunHistory : [],
    recentPulses: [],
  };
}

export function createBlankState(): KozaMemoryState {
  const now = Date.now();
  return {
    version: 4,
    createdAt: now,
    updatedAt: now,
    concepts: {},
    edges: [],
    rules: [],
    experiences: [],
    benchmarkItems: [],
    labReports: [],
    researchReports: [],
    installedPacks: [],
    markovBigram: {},
    markovTrigram: {},
    messages: [
      {
        id: makeId('msg'),
        role: 'koza',
        text: 'Tamamen boş bir zihin olarak uyandım. Hiçbir hazır kelime, test veya dış API yok — yazdığın ilk kelime ilk nöronum olacak. İstersen Öğrenme sekmesinde kendi doğrulama testlerini, Araştırma sekmesinde ise gerçek web araştırması hedeflerini ekleyebilirsin.',
        timestamp: now,
      },
    ],
    thoughts: [],
    trainingHistory: [
      {
        epoch: 0,
        timestamp: now,
        vocabularySize: 0,
        edgeCount: 0,
        avgConfidence: 0,
        networkDensity: 0,
        measuredErrorRate: 1.0,
        benchmarkAccuracy: 0,
        inferredCount: 0,
        prunedCount: 0,
        alignedPairs: 0,
      },
    ],
    mood: 'merak',
    totalInteractions: 0,
    positiveFeedbackCount: 0,
    negativeFeedbackCount: 0,
    totalEpochs: 0,
    errorsCorrectedCount: 0,
    lastTopicIds: [],
    lastReferentId: null,
    autonomousMode: true,
    voiceEnabled: false,
    lastSignalIds: [],
    lastSignalTimestamp: now,
    recentPulses: [],
    personalMemory: [],
    researchTasks: [],
    webSources: [],
    vocabularyEntries: [],
    grammarRules: [],
    modelConfig: createDefaultModelConfig(),
    eventLog: [],
    activeAgent: null,
    agentRunHistory: [],
  };
}

export function createInitialState(): KozaMemoryState {
  const now = Date.now();
  const concepts = buildSeedConcepts(now);
  const edges = buildSeedEdges(concepts, now);
  const rules = buildSeedRules(now);
  const benchmarkItems = buildSeedBenchmark(now);

  const state: KozaMemoryState = {
    version: 4,
    createdAt: now,
    updatedAt: now,
    concepts,
    edges,
    rules,
    experiences: [],
    benchmarkItems,
    labReports: [],
    researchReports: [],
    installedPacks: [],
    markovBigram: {},
    markovTrigram: {},
    messages: [],
    thoughts: [
      {
        id: makeId('th'),
        text: 'Çekirdek bağlantılarım henüz hipotez aşamasında. Laboratuvar testini çalıştırarak gerçekten hangilerini bildiğimi ölçebilirsin.',
        concepts: ['koza', 'öğrenme', 'bağlantı'],
        stage: 'larva',
        timestamp: now,
        kind: 'hipotez',
      },
    ],
    trainingHistory: [],
    mood: 'merak',
    totalInteractions: 0,
    positiveFeedbackCount: 0,
    negativeFeedbackCount: 0,
    totalEpochs: 0,
    errorsCorrectedCount: 0,
    lastTopicIds: ['koza', 'kelebek'],
    lastReferentId: 'koza',
    autonomousMode: true,
    voiceEnabled: false,
    lastSignalIds: ['koza', 'larva'],
    lastSignalTimestamp: now,
    recentPulses: [],
    personalMemory: [],
    researchTasks: [],
    webSources: [],
    vocabularyEntries: buildSeedVocabulary(),
    grammarRules: buildSeedGrammarRules(),
    modelConfig: createDefaultModelConfig(),
    eventLog: [
      {
        id: makeId('evt'),
        level: 'info',
        module: 'CoreEngine',
        message: 'Koza 4.5 Ana Ajan orkestratörü, ortak 5 katmanlı hafıza ve yerel hibrit adaptör başlatıldı.',
        timestamp: now,
      },
    ],
    activeAgent: null,
    agentRunHistory: [],
  };

  for (const line of getSeedCorpus()) {
    trainMarkovOnText(state, line);
  }

  state.trainingHistory.push({
    epoch: 0,
    timestamp: now,
    vocabularySize: Object.keys(state.concepts).length,
    edgeCount: state.edges.length,
    avgConfidence: 0.72,
    networkDensity: computeNetworkDensity(state),
    measuredErrorRate: 0.5,
    benchmarkAccuracy: 0,
    inferredCount: 0,
    prunedCount: 0,
    alignedPairs: 0,
  });

  state.messages.push({
    id: makeId('msg'),
    role: 'koza',
    text: 'Merhaba, ben Koza 2.0. Tamamen cihazında yaşayan, hiçbir dış API kullanmayan yerel bir zihin sistemiyim. Artık öğrettiğin her bilginin kaynağını ve kanıtını saklıyor, zamirleri ("o", "bu") takip ediyor ve **Laboratuvar** sekmesinde bağımsız testlerle gerçek doğruluğumu ölçüyorum.',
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
      stageAtTime: 'larva',
      recalledFromMemory: true,
      neuralPathwayCount: 2,
    },
  });

  return state;
}

export function loadState(): KozaMemoryState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<KozaMemoryState>;
    if (!parsed || !parsed.concepts || !Array.isArray(parsed.edges)) {
      return createInitialState();
    }
    return normalizeLoadedState(parsed);
  } catch {
    return createInitialState();
  }
}

export function saveState(state: KozaMemoryState): void {
  try {
    const compact: KozaMemoryState = {
      ...state,
      messages: state.messages.slice(-140),
      thoughts: state.thoughts.slice(-60),
      experiences: state.experiences.slice(-120),
      trainingHistory: state.trainingHistory.slice(-140),
      recentPulses: [],
      updatedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function exportStateJSON(state: KozaMemoryState): string {
  const {recentPulses: _drop, ...clean} = state;
  void _drop;
  return JSON.stringify(clean, null, 2);
}

export function importStateJSON(jsonText: string): KozaMemoryState | null {
  try {
    const parsed = JSON.parse(jsonText) as Partial<KozaMemoryState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.concepts || !Array.isArray(parsed.edges)) {
      return null;
    }
    return normalizeLoadedState(parsed);
  } catch {
    return null;
  }
}

function computeNetworkDensity(state: KozaMemoryState): number {
  const n = Object.keys(state.concepts).length;
  if (n < 2) return 0;
  return Math.min(1, state.edges.length / (n * 2.5));
}

// Capability-Gated Evolution: NO vanity node-spam promotion! Real accuracy & verification required.
export function computeEvolution(state: KozaMemoryState): EvolutionSnapshot {
  const conceptCount = Object.keys(state.concepts).length;
  const edgeCount = state.edges.length;
  const verifiedFactsCount = state.edges.filter((e) => e.verificationStatus === 'dogrulandi').length;
  const unresolvedConflicts = state.edges.filter((e) => e.verificationStatus === 'celiskili').length;
  const labRunCount = state.labReports.length;
  const latestAcc = state.labReports[state.labReports.length - 1]?.accuracyPercent ?? 0;
  const corrections = state.errorsCorrectedCount;

  const larvaReady = conceptCount >= 5 && edgeCount >= 4;
  const tirtilReady = larvaReady && labRunCount >= 1 && latestAcc >= 40;
  const kozaReady = tirtilReady && latestAcc >= 65 && (verifiedFactsCount >= 6 || corrections >= 1);
  const kelebekReady =
    kozaReady && latestAcc >= 80 && verifiedFactsCount >= 10 && unresolvedConflicts === 0;

  let stage: StageId = 'yumurta';
  if (kelebekReady) stage = 'kelebek';
  else if (kozaReady) stage = 'koza';
  else if (tirtilReady) stage = 'tirtil';
  else if (larvaReady) stage = 'larva';

  const meta = STAGE_META[stage];

  let gates: StageGate[] = [];
  let nextStageLabel: string | null = null;
  if (stage === 'yumurta') {
    nextStageLabel = 'Larva';
    gates = [
      {id: 'c', label: 'Kavram sayısı', current: conceptCount, target: 5, met: conceptCount >= 5},
      {id: 'e', label: 'Kurulu ilişki', current: edgeCount, target: 4, met: edgeCount >= 4},
    ];
  } else if (stage === 'larva') {
    nextStageLabel = 'Tırtıl';
    gates = [
      {id: 'lab', label: 'Laboratuvar testi', current: labRunCount, target: 1, met: labRunCount >= 1},
      {id: 'acc', label: 'Test doğruluğu (%)', current: latestAcc, target: 40, met: latestAcc >= 40},
    ];
  } else if (stage === 'tirtil') {
    nextStageLabel = 'Koza';
    gates = [
      {id: 'acc', label: 'Test doğruluğu (%)', current: latestAcc, target: 65, met: latestAcc >= 65},
      {
        id: 'ver',
        label: 'Doğrulanmış bağ / düzeltme',
        current: Math.max(verifiedFactsCount, corrections * 6),
        target: 6,
        met: verifiedFactsCount >= 6 || corrections >= 1,
      },
    ];
  } else if (stage === 'koza') {
    nextStageLabel = 'Kelebek';
    gates = [
      {id: 'acc', label: 'Test doğruluğu (%)', current: latestAcc, target: 80, met: latestAcc >= 80},
      {id: 'ver', label: 'Doğrulanmış bilgi', current: verifiedFactsCount, target: 10, met: verifiedFactsCount >= 10},
      {
        id: 'conf',
        label: 'Açık çelişki (0 olmalı)',
        current: unresolvedConflicts,
        target: 0,
        met: unresolvedConflicts === 0,
      },
    ];
  } else {
    nextStageLabel = null;
    gates = [
      {id: 'acc', label: 'Test doğruluğu (%)', current: latestAcc, target: 80, met: latestAcc >= 80},
      {id: 'ver', label: 'Doğrulanmış bilgi', current: verifiedFactsCount, target: 10, met: verifiedFactsCount >= 10},
      {id: 'conf', label: 'Açık çelişki', current: unresolvedConflicts, target: 0, met: unresolvedConflicts === 0},
    ];
  }

  const stageProgressPercent =
    stage === 'kelebek'
      ? 100
      : Math.round((gates.filter((g) => g.met).length / Math.max(1, gates.length)) * 100);
  const progressPercent = Math.min(
    100,
    Math.round(meta.index * 20 + (stage === 'kelebek' ? 20 : stageProgressPercent * 0.2)),
  );

  const nextUnmet = gates.find((g) => !g.met);
  const nextRequirementHint =
    nextStageLabel && nextUnmet
      ? `${nextStageLabel} için: ${nextUnmet.label} (${nextUnmet.current}/${nextUnmet.target})`
      : nextStageLabel
        ? `${nextStageLabel} evresi kapıları tamamlandı`
        : 'Bağımsız testlerle doğrulanmış Kelebek evresi';

  const totalFeedback = state.positiveFeedbackCount + state.negativeFeedbackCount;
  const radar = [
    {axis: 'Doğruluk', value: latestAcc},
    {axis: 'Kanıtlı Bilgi', value: Math.min(100, Math.round((verifiedFactsCount / 25) * 100))},
    {axis: 'Bağ Derinliği', value: Math.min(100, Math.round((edgeCount / 90) * 100))},
    {
      axis: 'Tutarlılık',
      value: Math.max(0, 100 - unresolvedConflicts * 22),
    },
    {
      axis: 'Pekiştirme',
      value:
        totalFeedback > 0
          ? Math.round((state.positiveFeedbackCount / totalFeedback) * 100)
          : labRunCount > 0
            ? latestAcc
            : 45,
    },
  ];

  return {
    stage,
    stageLabel: meta.label,
    stageIndex: meta.index,
    subtitle: meta.subtitle,
    progressPercent,
    stageProgressPercent,
    verifiedAccuracy: latestAcc,
    verifiedFactsCount,
    unresolvedConflicts,
    gates,
    nextStageLabel,
    nextRequirementHint,
    radar,
  };
}

function ensureConcept(
  state: KozaMemoryState,
  rawLabel: string,
  origin: ConceptNode['origin'] = 'kullanici',
  category: ConceptNode['category'] = 'kavram',
  note?: string,
  sourceLabel?: string,
  contextHint?: string,
): {node: ConceptNode; isNew: boolean} {
  const cleanLabel = rawLabel.trim().toLocaleLowerCase('tr-TR');
  const norm = foldTurkish(cleanLabel);
  const existing = state.concepts[norm];
  const now = Date.now();
  const effectiveSource =
    sourceLabel ||
    (origin === 'kullanici'
      ? 'Kullanıcı öğretisi'
      : origin === 'metin'
        ? 'Toplu metin'
        : origin === 'arastirma'
          ? 'Araştırma kaynağı'
          : origin === 'paket'
            ? 'Bilgi paketi'
            : 'Çıkarım hipotezi');

  if (existing) {
    existing.frequency += 1;
    existing.lastSeenAt = now;
    existing.confidence = Math.min(0.99, existing.confidence + 0.02);
    existing.membranePotential = Math.min(1.4, existing.membranePotential + 0.5);
    if (note && !existing.notes.includes(note)) {
      const prev = existing.notes[existing.notes.length - 1] || '';
      if (prev) {
        existing.revisions.push({
          timestamp: now,
          previous: prev,
          updated: note,
          reason: effectiveSource,
        });
      }
      existing.notes.push(note);
      if (existing.notes.length > 8) existing.notes.shift();
      existing.senses.push({
        id: makeId('sns'),
        contextHint: contextHint || 'ek anlam',
        definition: note,
        sourceLabel: effectiveSource,
        createdAt: now,
      });
      if (existing.senses.length > 6) existing.senses.shift();
    }
    return {node: existing, isNew: false};
  }

  const node: ConceptNode = {
    id: norm,
    label: cleanLabel,
    normalized: norm,
    stem: stemTurkish(cleanLabel),
    category,
    frequency: 1,
    activation: 0.9,
    membranePotential: 1.0,
    confidence: origin === 'kullanici' ? 0.65 : origin === 'metin' ? 0.54 : 0.45,
    sentiment: estimateWordSentiment(cleanLabel),
    vector: buildCharNgramVector(cleanLabel),
    phonetic: computePhoneticProfile(cleanLabel),
    notes: note ? [note] : [],
    senses: note
      ? [
          {
            id: makeId('sns'),
            contextHint: contextHint || 'genel',
            definition: note,
            sourceLabel: effectiveSource,
            createdAt: now,
          },
        ]
      : [],
    origin,
    sourceLabel: effectiveSource,
    verificationStatus: origin === 'cikarim' ? 'hipotez' : 'hipotez',
    revisions: [],
    createdAt: now,
    lastSeenAt: now,
  };
  state.concepts[norm] = node;
  return {node, isNew: true};
}

function upsertEdge(
  state: KozaMemoryState,
  sourceId: string,
  relation: RelationType,
  targetId: string,
  weightDelta: number,
  origin: SynapticEdge['origin'],
  evidenceSentence?: string,
  sourceLabel?: string,
): {edge: SynapticEdge; isNew: boolean} | null {
  if (!sourceId || !targetId || sourceId === targetId) return null;
  if (!state.concepts[sourceId] || !state.concepts[targetId]) return null;
  const now = Date.now();
  const existing = state.edges.find(
    (e) =>
      ((e.source === sourceId && e.target === targetId) ||
        (e.source === targetId &&
          e.target === sourceId &&
          (relation === 'relates_to' || relation === 'opposite' || relation === 'phonetic'))) &&
      e.relation === relation,
  );
  if (existing) {
    existing.weight = Math.max(0.05, Math.min(1.0, existing.weight + weightDelta));
    existing.reinforcements += 1;
    existing.myelination = Math.min(1.0, existing.myelination + 0.045);
    existing.lastActivatedAt = now;
    if (evidenceSentence && !existing.evidenceSentence) {
      existing.evidenceSentence = evidenceSentence;
    }
    return {edge: existing, isNew: false};
  }
  const edge: SynapticEdge = {
    id: `${sourceId}::${relation}::${targetId}`,
    source: sourceId,
    target: targetId,
    relation,
    weight: Math.max(0.18, Math.min(1.0, 0.44 + weightDelta)),
    reinforcements: 1,
    myelination: Math.min(0.65, 0.16 + Math.max(0, weightDelta)),
    origin,
    verificationStatus: origin === 'cikarim' || origin === 'otomatik' ? 'hipotez' : 'hipotez',
    sourceLabel:
      sourceLabel ||
      (origin === 'kullanici'
        ? 'Kullanıcı öğretisi'
        : origin === 'otomatik'
          ? 'Fonetik/Vektör yakınlığı'
          : origin === 'cikarim'
            ? 'Geçişli çıkarım'
            : origin === 'arastirma'
              ? 'Araştırma kaynağı'
              : 'Eğitim metni'),
    evidenceSentence,
    reviewIntervalHours: 4,
    easeFactor: 2.5,
    nextReviewAt: now,
    correctStreak: 0,
    lapses: 0,
    createdAt: now,
    lastActivatedAt: now,
  };
  state.edges.push(edge);
  return {edge, isNew: true};
}

function autoWireNewConcept(
  state: KozaMemoryState,
  newNode: ConceptNode,
  now: number,
  evidenceSentence?: string,
): {edges: SynapticEdge[]; pulses: NeuralPulseEvent[]} {
  const candidates = Object.values(state.concepts)
    .filter((c) => c.id !== newNode.id)
    .map((c) => {
      const cos = Math.max(0, cosineSimilarity(newNode.vector, c.vector));
      const ov = charNgramOverlap(newNode.normalized, c.normalized);
      const ph =
        newNode.phonetic && c.phonetic
          ? phoneticSimilarity(newNode.phonetic, c.phonetic)
          : 0.4;
      const recency = Math.exp(-Math.max(0, (now - c.lastSeenAt) / (1000 * 60 * 20)));
      const score = cos * 0.42 + ov * 0.25 + ph * 0.25 + recency * 0.08;
      return {node: c, score, ph, cos};
    })
    .sort((a, b) => b.score - a.score);

  const createdEdges: SynapticEdge[] = [];
  const pulses: NeuralPulseEvent[] = [];

  for (let idx = 0; idx < Math.min(3, candidates.length); idx++) {
    const p = candidates[idx];
    const rel: RelationType = p.ph >= 0.72 && p.cos < 0.35 ? 'phonetic' : 'relates_to';
    const res = upsertEdge(
      state,
      newNode.id,
      rel,
      p.node.id,
      Math.max(0.02, p.score * 0.32),
      'otomatik',
      evidenceSentence || `Otomatik biçimsel/fonetik yakınlık (%${Math.round(p.score * 100)}).`,
      'Otomatik ağ bağlantısı',
    );
    if (res) {
      createdEdges.push(res.edge);
      pulses.push({
        id: makeId('pls'),
        edgeId: res.edge.id,
        source: newNode.id,
        target: p.node.id,
        startTime: now + idx * 140,
        durationMs: 780 + idx * 110,
        strength: Math.max(0.5, Math.min(1, p.score + 0.35)),
        kind: 'growth',
        hop: 0,
      });
    }
  }

  return {edges: createdEdges, pulses};
}

export function computeWavePulses(
  state: KozaMemoryState,
  seedIds: string[],
  maxHops = 3,
): NeuralPulseEvent[] {
  const now = Date.now();
  const pulses: NeuralPulseEvent[] = [];
  const visitedEdges = new Set<string>();
  let frontier: Array<{id: string; arriveAt: number; strength: number}> = seedIds
    .filter((id) => Boolean(state.concepts[id]))
    .slice(0, 6)
    .map((id) => ({id, arriveAt: now, strength: 1.0}));

  for (let hop = 0; hop < maxHops; hop++) {
    const nextFrontier: Array<{id: string; arriveAt: number; strength: number}> = [];
    for (const src of frontier) {
      if (src.strength < 0.16) continue;
      const adj = state.edges
        .filter((e) => (e.source === src.id || e.target === src.id) && !visitedEdges.has(e.id))
        .sort((a, b) => b.weight - a.weight)
        .slice(0, hop === 0 ? 6 : 3);

      adj.forEach((edge, i) => {
        visitedEdges.add(edge.id);
        const toId = edge.source === src.id ? edge.target : edge.source;
        const speedFactor = 1 - edge.myelination * 0.45;
        const durationMs = Math.round((460 + i * 45) * speedFactor);
        const startTime = src.arriveAt + i * 55;
        const outStrength = src.strength * (0.62 + edge.weight * 0.25);

        pulses.push({
          id: makeId('spk'),
          edgeId: edge.id,
          source: src.id,
          target: toId,
          startTime,
          durationMs,
          strength: Number(Math.min(1, outStrength).toFixed(3)),
          kind:
            edge.verificationStatus === 'celiskili'
              ? 'conflict'
              : edge.origin === 'cikarim'
                ? 'inferred'
                : 'spike',
          hop,
        });

        nextFrontier.push({
          id: toId,
          arriveAt: startTime + durationMs * 0.9,
          strength: outStrength,
        });
      });
    }
    frontier = nextFrontier.slice(0, 14);
    if (frontier.length === 0) break;
  }

  return pulses;
}

export function fireConceptWave(prevState: KozaMemoryState, conceptId: string): KozaMemoryState {
  if (!prevState.concepts[conceptId]) return prevState;
  const state = cloneState(prevState);
  const pulses = computeWavePulses(state, [conceptId], 3);
  const now = Date.now();
  const touched = new Set<string>([conceptId]);
  for (const p of pulses) {
    touched.add(p.source);
    touched.add(p.target);
    const edge = state.edges.find((e) => e.id === p.edgeId);
    if (edge) {
      edge.lastActivatedAt = now;
      edge.myelination = Math.min(1.0, edge.myelination + 0.012);
    }
  }
  for (const id of touched) {
    if (state.concepts[id]) {
      state.concepts[id].membranePotential = Math.min(1.4, state.concepts[id].membranePotential + 0.75);
      state.concepts[id].activation = 0.9;
    }
  }
  state.lastSignalIds = Array.from(touched).slice(0, 12);
  state.lastSignalTimestamp = now;
  state.recentPulses = pulses;
  return state;
}

function matchSingleToken(state: KozaMemoryState, raw: string): TokenAnalysis {
  const norm = foldTurkish(raw);
  const stem = stemTurkish(raw);
  const sentiment = estimateWordSentiment(raw);

  // Turkish pronoun coreference resolution ("o", "bu", "onun", "bunu"...)
  if (PRONOUN_TOKENS.has(norm) && state.lastReferentId && state.concepts[state.lastReferentId]) {
    return {
      raw,
      normalized: norm,
      stem,
      matchedId: state.lastReferentId,
      matchedLabel: state.concepts[state.lastReferentId].label,
      matchType: 'pronoun',
      similarity: 0.95,
      sentiment,
    };
  }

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

  let bestFuzzy: {node: ConceptNode; score: number} | null = null;
  for (const c of concepts) {
    if (norm.length < 3 || c.normalized.length < 3) continue;
    const score = normalizedSimilarity(norm, c.normalized);
    const stemScore = normalizedSimilarity(stem, c.stem);
    const peak = Math.max(score, stemScore * 0.95);
    if (peak >= 0.76 && (!bestFuzzy || peak > bestFuzzy.score)) {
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

  const probeVec = buildCharNgramVector(raw);
  let bestVec: {node: ConceptNode; score: number} | null = null;
  for (const c of concepts) {
    if (norm.length < 4) continue;
    const cos = cosineSimilarity(probeVec, c.vector);
    const ov = charNgramOverlap(norm, c.normalized);
    const combo = cos * 0.6 + ov * 0.4;
    if (combo >= 0.62 && (!bestVec || combo > bestVec.score)) {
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
  const tokens = tokenizeRaw(input).filter(
    (t) => PRONOUN_TOKENS.has(foldTurkish(t)) || !TURKISH_STOPWORDS.has(foldTurkish(t)),
  );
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
    const dist = (prev ? state.markovTrigram[`${prev} ${current}`] : undefined) || state.markovBigram[current];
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
  return capitalizeTurkish(result.join(' ')) + '.';
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function detectTeachingRule(raw: string): {trigger: string; response: string} | null {
  const m = raw.match(
    /^\s*["“]?(.+?)["”]?\s+(?:deyince|dediğimde|dedigimde|yazınca|yazinca)\s+["“]?(.+?)["”]?\s+(?:de|söyle|soyle|yaz|cevap ver)\.?$/i,
  );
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

  const eq = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ\s]{2,28})\s*(=|:)\s*(.{2,110})$/);
  if (eq) {
    const src = eq[1].trim();
    const tgt = eq[3].trim();
    if (tgt.split(/\s+/).length <= 2) return {source: src, relation: 'means', target: tgt};
    return {source: src, relation: 'means', target: tgt.split(/\s+/)[0], note: tgt};
  }
  const isA = trimmed.match(
    /^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+bir\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24}?)(?:['’]?(?:dir|dır|dur|dür|tir|tır|tur|tür))?$/i,
  );
  if (isA) {
    return {source: isA[1], relation: 'is_a', target: isA[2], note: `${isA[1]} bir ${isA[2]} olarak kaydedildi.`};
  }
  const means = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:anlamı|anlami|demek|demektir)\s+(.{2,90})$/i);
  if (means) {
    return {
      source: means[1],
      relation: 'means',
      target: means[2].trim().split(/\s+/).slice(0, 2).join(' '),
      note: means[2].trim(),
    };
  }
  const feels = trimmed.match(
    /^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:bana\s+)?([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:verir|hissettirir|uyandırır|uyandirir)$/i,
  );
  if (feels) return {source: feels[1], relation: 'feels', target: feels[2]};

  const opp = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:zıttı|zitti|karşıtı|karsiti)\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})$/i);
  if (opp) return {source: opp[1], relation: 'opposite', target: opp[2]};

  const rel = trimmed.match(
    /^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:ile|ve)\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:ilişkilidir|iliskilidir|benzer|bağlıdır|baglidir)$/i,
  );
  if (rel) return {source: rel[1], relation: 'relates_to', target: rel[2]};

  const part = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:içinde|icinde)\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{2,24})\s+(?:var|bulunur)$/i);
  if (part) return {source: part[1], relation: 'has_part', target: part[2]};

  return null;
}

function getNeighbors(
  state: KozaMemoryState,
  conceptId: string,
): Array<{
  label: string;
  relation: RelationType;
  weight: number;
  status: SynapticEdge['verificationStatus'];
}> {
  const out: Array<{
    label: string;
    relation: RelationType;
    weight: number;
    status: SynapticEdge['verificationStatus'];
  }> = [];
  for (const e of state.edges) {
    if (e.source === conceptId && state.concepts[e.target]) {
      out.push({label: state.concepts[e.target].label, relation: e.relation, weight: e.weight, status: e.verificationStatus});
    } else if (e.target === conceptId && state.concepts[e.source]) {
      out.push({label: state.concepts[e.source].label, relation: e.relation, weight: e.weight, status: e.verificationStatus});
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
  if (
    /^(merhaba|selam|slm|hey|gunaydin|iyi aksamlar|iyi geceler|naber|nasilsin)/.test(folded) ||
    normalizedSimilarity(folded, 'merhaba') > 0.78 ||
    normalizedSimilarity(folded, 'selam') > 0.8
  ) {
    return {intent: 'greeting', label: 'Selamlama'};
  }
  if (/^(gorusuruz|hosca kal|hoscakal|bay|iyi gunler|cikis|bye)/.test(folded)) {
    return {intent: 'farewell', label: 'Vedalaşma'};
  }
  if (/(tesekkur|sagol|sağol|eyvallah|aferin|harika|bravo)/.test(folded)) {
    return {intent: 'gratitude', label: 'Takdir / Teşekkür'};
  }
  if (/\?|nedir|ne demek|kimsin|biliyor musun|nerede|kimdir/.test(folded)) {
    if (/neden|nicin|niye/.test(folded)) return {intent: 'question_why', label: 'Neden sorusu'};
    if (/nasil/.test(folded)) return {intent: 'question_how', label: 'Nasıl sorusu'};
    if (/nerede/.test(folded)) return {intent: 'question_where', label: 'Yer sorusu'};
    if (/kimdir|kim /.test(folded)) return {intent: 'question_who', label: 'Kim sorusu'};
    if (/hissediyor|duygu/.test(folded)) return {intent: 'question_feel', label: 'Duygu sorusu'};
    return {intent: 'question_what', label: 'Kavram sorusu'};
  }
  const meaningful = tokens.filter(
    (t) => t.matchType === 'pronoun' || !TURKISH_STOPWORDS.has(t.normalized),
  );
  if (meaningful.length === 1) {
    return {intent: 'single_word', label: 'Tekil kelime keşfi'};
  }
  const sent = estimateSentenceSentiment(raw);
  if (Math.abs(sent) >= 0.6) return {intent: 'emotion', label: 'Duygu paylaşımı'};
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
      Object.entries(state.concepts).map(([k, v]) => [
        k,
        {
          ...v,
          notes: [...v.notes],
          senses: [...(v.senses || [])],
          revisions: [...(v.revisions || [])],
          vector: [...v.vector],
          phonetic: v.phonetic ? {...v.phonetic} : undefined,
        },
      ]),
    ),
    edges: state.edges.map((e) => ({...e})),
    rules: state.rules.map((r) => ({...r, responses: [...r.responses]})),
    experiences: [...state.experiences],
    benchmarkItems: state.benchmarkItems.map((b) => ({...b})),
    labReports: [...state.labReports],
    researchReports: [...state.researchReports],
    installedPacks: [...state.installedPacks],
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
    personalMemory: (state.personalMemory || []).map((p) => ({...p})),
    researchTasks: (state.researchTasks || []).map((t) => ({
      ...t,
      adapters: [...t.adapters],
      subtopics: [...t.subtopics],
      completedSubtopics: [...t.completedSubtopics],
      sources: [...t.sources],
      learnedConceptLabels: [...t.learnedConceptLabels],
      extractedHypotheses: [...t.extractedHypotheses],
      contradictions: [...t.contradictions],
      followUpQuestions: [...t.followUpQuestions],
    })),
    webSources: [...(state.webSources || [])],
    vocabularyEntries: (state.vocabularyEntries || []).map((v) => ({
      ...v,
      affixes: [...v.affixes],
      synonyms: [...v.synonyms],
      antonyms: [...v.antonyms],
    })),
    grammarRules: (state.grammarRules || []).map((g) => ({
      ...g,
      expectedKeywords: [...g.expectedKeywords],
    })),
    modelConfig: state.modelConfig ? {...state.modelConfig} : createDefaultModelConfig(),
    eventLog: [...(state.eventLog || [])],
    activeAgent: state.activeAgent ?? null,
    agentRunHistory: [...(state.agentRunHistory || [])],
    recentPulses: [],
  };
}

export function processUserInput(prevState: KozaMemoryState, rawInput: string): KozaMemoryState {
  const input = rawInput.trim();
  if (!input) return prevState;

  let state = cloneState(prevState);
  const now = Date.now();
  const prevStage = computeEvolution(state).stage;

  const userMsg: ChatMessage = {
    id: makeId('usr'),
    role: 'user',
    text: input,
    timestamp: now,
  };
  state.messages.push(userMsg);

  for (const c of Object.values(state.concepts)) {
    c.activation *= 0.45;
    c.membranePotential *= 0.5;
  }

  const rawTokens = tokenizeRaw(input);
  const tokenAnalyses: TokenAnalysis[] = rawTokens.map((t) => matchSingleToken(state, t));
  const resolvedPronoun = tokenAnalyses.find((t) => t.matchType === 'pronoun' && t.matchedLabel);
  const {intent, label: intentLabel} = detectTeachingRule(input)
    ? {intent: 'teach_rule' as IntentType, label: 'Kural öğretme'}
    : inferIntent(input, tokenAnalyses);

  const sentenceSent = estimateSentenceSentiment(input);
  const learnedItems: string[] = [];
  const taughtEdgeIds: string[] = [];
  const seedActivationIds: string[] = [];
  const emittedPulses: NeuralPulseEvent[] = [];

  for (const ta of tokenAnalyses) {
    if (ta.matchedId && state.concepts[ta.matchedId]) {
      seedActivationIds.push(ta.matchedId);
      state.concepts[ta.matchedId].frequency += 1;
      state.concepts[ta.matchedId].lastSeenAt = now;
      state.concepts[ta.matchedId].activation = 1.0;
      state.concepts[ta.matchedId].membranePotential = Math.min(
        1.4,
        state.concepts[ta.matchedId].membranePotential + 0.9,
      );
    }
  }

  const meaningfulTokens = tokenAnalyses.filter(
    (t) => t.matchType === 'pronoun' || (t.normalized.length >= 2 && !TURKISH_STOPWORDS.has(t.normalized)),
  );
  let newlyWiredCount = 0;

  for (const ta of meaningfulTokens) {
    if (!ta.matchedId && intent !== 'greeting' && intent !== 'farewell') {
      const {node, isNew} = ensureConcept(
        state,
        ta.raw,
        'kullanici',
        'tohum',
        undefined,
        'Kullanıcı sohbeti',
      );
      seedActivationIds.push(node.id);
      ta.matchedId = node.id;
      ta.matchedLabel = node.label;
      if (isNew) {
        learnedItems.push(`Yeni nöron: "${node.label}" (${node.phonetic?.syllables ?? 1} hece)`);
        const wired = autoWireNewConcept(state, node, now, input);
        newlyWiredCount += wired.edges.length;
        for (const e of wired.edges) {
          taughtEdgeIds.push(e.id);
          const tgt = state.concepts[e.target];
          if (tgt) learnedItems.push(`Otomatik yol: ${node.label} ⇢ ${tgt.label}`);
        }
        emittedPulses.push(...wired.pulses);
      }
    }
  }

  const distinctMatchedIds = Array.from(
    new Set(meaningfulTokens.map((t) => t.matchedId).filter((x): x is string => Boolean(x))),
  );
  for (let i = 0; i < distinctMatchedIds.length; i++) {
    for (let j = i + 1; j < distinctMatchedIds.length; j++) {
      const a = distinctMatchedIds[i];
      const b = distinctMatchedIds[j];
      const res = upsertEdge(state, a, 'relates_to', b, 0.08, 'kullanici', input, 'Sohbet eş oluşumu');
      if (res) {
        taughtEdgeIds.push(res.edge.id);
        emittedPulses.push({
          id: makeId('ltp'),
          edgeId: res.edge.id,
          source: a,
          target: b,
          startTime: now + i * 70,
          durationMs: 650,
          strength: 0.9,
          kind: res.isNew ? 'growth' : 'ltp',
          hop: 0,
        });
      }
      const [va, vb] = alignVectors(state.concepts[a].vector, state.concepts[b].vector, 0.08);
      state.concepts[a].vector = va;
      state.concepts[b].vector = vb;
    }
  }

  if (!detectTeachingRule(input)) trainMarkovOnText(state, input);

  const foldedInput = foldTurkish(input);
  let matchedRule: ResponseRule | undefined;
  for (const rule of state.rules) {
    if (foldedInput === rule.trigger || normalizedSimilarity(foldedInput, rule.trigger) >= 0.85) {
      matchedRule = rule;
      break;
    }
  }

  const activeSeedIds = distinctMatchedIds.length > 0 ? distinctMatchedIds : seedActivationIds;
  const activated = spreadingActivation(state, activeSeedIds, 2);
  for (const a of activated) {
    if (state.concepts[a.id]) {
      state.concepts[a.id].activation = Math.max(state.concepts[a.id].activation, a.energy);
    }
  }

  const wavePulses = computeWavePulses(state, activeSeedIds, 3);
  emittedPulses.push(...wavePulses.slice(0, 28));

  const stageBefore = computeEvolution(state).stage;
  state.mood = updateMood(state.mood, sentenceSent, intent);
  let replyText = '';
  let usedRuleId: string | undefined;
  let recalledFromMemory = false;
  let contradictionAlert: string | undefined;
  let verificationNote: string | undefined;

  const ruleDef = detectTeachingRule(input);
  const relDef = detectTeachingRelation(input);

  if (ruleDef) {
    const existing = state.rules.find((r) => r.trigger === ruleDef.trigger);
    if (existing) {
      if (!existing.responses.includes(ruleDef.response)) existing.responses.push(ruleDef.response);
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
    const {node: trigNode} = ensureConcept(
      state,
      ruleDef.trigger,
      'kullanici',
      'kavram',
      `Kural: ${ruleDef.response}`,
      'Davranış kuralı',
    );
    learnedItems.push(`Kural: "${ruleDef.trigger}" → "${ruleDef.response}"`);
    replyText = `Davranış hafızasına kaydettim. "${trigNode.label}" dediğinde "${ruleDef.response}" diye yanıt vereceğim.`;
  } else if (relDef) {
    const {node: sNode} = ensureConcept(
      state,
      relDef.source,
      'kullanici',
      'varlik',
      relDef.note,
      'Kullanıcı öğretisi',
      relDef.relation === 'means' ? 'tanım' : 'ilişki',
    );
    const {node: tNode} = ensureConcept(state, relDef.target, 'kullanici', 'kavram', undefined, 'Kullanıcı öğretisi');
    const res = upsertEdge(
      state,
      sNode.id,
      relDef.relation,
      tNode.id,
      0.3,
      'kullanici',
      input,
      'Kullanıcı öğretisi',
    );
    if (res) {
      taughtEdgeIds.push(res.edge.id);
      emittedPulses.push({
        id: makeId('grw'),
        edgeId: res.edge.id,
        source: sNode.id,
        target: tNode.id,
        startTime: now,
        durationMs: 740,
        strength: 1.0,
        kind: 'growth',
        hop: 0,
      });
    }

    // Immediate contradiction scan!
    const scanned = detectContradictions(state);
    state = scanned.state;
    if (scanned.conflictsFound > 0) {
      contradictionAlert = `Dikkat: "${sNode.label}" ve "${tNode.label}" arasında mevcut hafızayla çelişen bir ifade tespit ettim. Laboratuvar sekmesinde çözebilirsin.`;
      replyText = `Kaydettim ama bir **çelişki** yakaladım: ${sNode.label} ↔ ${tNode.label} ilişkisi önceki bir kayıtla çatışıyor. Bunu kesin bilgi olarak sunmadan Laboratuvar incelemesine aldım.`;
    } else {
      const [va, vb] = alignVectors(sNode.vector, tNode.vector, 0.16);
      state.concepts[sNode.id].vector = va;
      state.concepts[tNode.id].vector = vb;
      learnedItems.push(`Kanıtlı bağ: ${sNode.label} —(${RELATION_LABELS[relDef.relation]})→ ${tNode.label}`);
      verificationNote = 'Durum: Hipotez — Laboratuvar testinde doğrulanmayı bekliyor.';
      replyText = `Kaynağı ve cümle kanıtıyla hafızama işledim: ${capitalizeTurkish(sNode.label)} — ${RELATION_LABELS[relDef.relation]} — ${tNode.label}. Henüz sınanmadı; Laboratuvar sekmesinde doğrulayarak kalıcı hâle getirebilirsin.`;
    }
  } else if (matchedRule && intent !== 'question_what') {
    usedRuleId = matchedRule.id;
    matchedRule.uses += 1;
    recalledFromMemory = true;
    replyText = pickRandom(matchedRule.responses);
  } else if (intent === 'greeting') {
    const verified = state.edges.filter((e) => e.verificationStatus === 'dogrulandi').length;
    replyText = `Merhaba. Hafızamda ${Object.keys(state.concepts).length} nöron ve ${verified} doğrulanmış bilgi bulunuyor. Ne öğrenelim veya neyi sınayalım?`;
  } else if (intent === 'farewell') {
    replyText = 'Görüşmek üzere. Tüm hafıza katmanları cihazındaki IndexedDB deposunda korunuyor.';
  } else if (intent === 'gratitude') {
    state.positiveFeedbackCount += 1;
    replyText = 'Geri bildirimin deneysel hafızama işlendi. Doğruluğumu bağımsız testlerle de sınamayı unutma.';
  } else if (intent === 'correct') {
    state.negativeFeedbackCount += 1;
    state.errorsCorrectedCount += 1;
    state.experiences.push({
      id: makeId('expc'),
      kind: 'duzeltme',
      summary: `Kullanıcı düzeltmesi: "${input.slice(0, 80)}"`,
      conceptIds: distinctMatchedIds.slice(0, 3),
      timestamp: now,
      resolved: false,
    });
    replyText =
      'Düzeltmeni deneyim hafızama kaydettim. Doğru ilişkiyi "X bir Ydir" ya da "X = Y" biçiminde yazarsan eski bağı güncelleyip sürüm geçmişine eklerim.';
  } else if (
    intent === 'question_what' ||
    intent === 'question_why' ||
    intent === 'question_how' ||
    intent === 'question_where' ||
    intent === 'question_who' ||
    intent === 'question_feel'
  ) {
    const focus = distinctMatchedIds[0] || state.lastReferentId || '';
    if (focus && state.concepts[focus]) {
      const node = state.concepts[focus];
      const neighbors = getNeighbors(state, focus).slice(0, 4);
      const hasConflict = neighbors.some((n) => n.status === 'celiskili');
      const verifiedNeighbors = neighbors.filter((n) => n.status === 'dogrulandi');
      recalledFromMemory = neighbors.length > 0 || node.notes.length > 0;
      const parts: string[] = [];
      if (resolvedPronoun) {
        parts.push(`("${resolvedPronoun.raw}" zamirini "${node.label}" olarak çözdüm.)`);
      }
      if (node.notes.length > 0) {
        const statusTag =
          node.verificationStatus === 'dogrulandi' ? 'Doğrulanmış kayıt' : 'Henüz sınanmamış kayıt';
        parts.push(`${statusTag}: "${capitalizeTurkish(node.label)}" — ${node.notes[node.notes.length - 1]}.`);
      } else {
        parts.push(`"${capitalizeTurkish(node.label)}" nöronu hafızamda var ancak doğrulanmış bir tanımı henüz yok.`);
      }
      if (neighbors.length > 0) {
        const list = neighbors
          .map(
            (n) =>
              `${n.label} (${RELATION_LABELS[n.relation]}${
                n.status === 'celiskili' ? ' · çelişkili' : n.status === 'dogrulandi' ? ' · doğrulanmış' : ''
              })`,
          )
          .join(', ');
        parts.push(`İlişkileri: ${list}.`);
      }
      if (hasConflict) {
        contradictionAlert = 'Bu kavramda çözülmemiş çelişkili bilgi bulunuyor.';
      }
      const rag = retrieveCitedContext(state, node.label);
      if (rag.sources.length > 0) {
        recalledFromMemory = true;
        parts.push(
          `Kayıtlı web kaynağı: "${rag.sources[0].title}" (${rag.sources[0].venue || rag.sources[0].adapter}, güvenilirlik ${rag.sources[0].credibilityScore}/100).`,
        );
      }
      verificationNote = `Kaynak: ${node.sourceLabel} · ${verifiedNeighbors.length}/${neighbors.length} doğrulanmış bağ${
        rag.sources.length > 0 ? ` · ${rag.sources.length} web kaynağı eşleşti` : ''
      }`;
      replyText = parts.join(' ');
    } else {
      replyText =
        'Bu sorudaki kavramı yeni bir düğüm olarak ekledim. Bir cümleyle açıklarsan kaynağı ve kanıtıyla saklarım.';
    }
  } else if (intent === 'single_word') {
    const ta = tokenAnalyses.find((t) => !TURKISH_STOPWORDS.has(t.normalized)) || tokenAnalyses[0];
    if (ta && ta.matchedId && state.concepts[ta.matchedId]) {
      const node = state.concepts[ta.matchedId];
      const neighbors = getNeighbors(state, node.id).slice(0, 3);
      const isFuzzy = ta.matchType === 'fuzzy' || ta.matchType === 'ngram';
      const lead = isFuzzy
        ? `"${ta.raw}" kelimesini "${node.label}" düğümüne yakın (%${Math.round(ta.similarity * 100)}) eşledim.`
        : `"${capitalizeTurkish(node.label)}" nöronu ${newlyWiredCount > 0 ? 'oluşturuldu' : 'ateşlendi'}.`;

      if (newlyWiredCount > 0 && neighbors.length > 0) {
        replyText = `${lead} Biçimsel/fonetik benzerlikle ${neighbors.length} geçici (hipotez) yol kuruldu (${neighbors.map((n) => n.label).join(', ')}). Anlamını öğretip Laboratuvarda doğrulayabilirsin.`;
      } else if (neighbors.length > 0) {
        recalledFromMemory = true;
        replyText = `${lead} İlişkili yollar: ${neighbors.map((n) => n.label).join(', ')}. Durum: ${VERIFICATION_LABELS[node.verificationStatus]}.`;
      } else {
        replyText = `${lead} Henüz kanıtlı bağlantısı yok; bir cümleyle bağlam ekleyebilirsin.`;
      }
    } else {
      replyText = 'Kelime yeni bir nöron olarak hafızama eklendi.';
    }
  } else {
    const focusId = distinctMatchedIds[0] || state.lastTopicIds[0];
    const focusNode = focusId ? state.concepts[focusId] : undefined;
    const neighbor = focusNode ? getNeighbors(state, focusNode.id)[0] : undefined;
    const chunks: string[] = [];
    if (resolvedPronoun) {
      chunks.push(`"${resolvedPronoun.raw}" ifadesini "${resolvedPronoun.matchedLabel}" olarak takip ettim.`);
    }
    if (newlyWiredCount > 0) {
      chunks.push(`Yeni kelimeler için ${newlyWiredCount} geçici nöral yol örüldü (hipotez).`);
    }
    if (focusNode && neighbor) {
      recalledFromMemory = true;
      chunks.push(`"${capitalizeTurkish(focusNode.label)}" sinyali "${neighbor.label}" düğümüne ulaştı.`);
    }
    if (stageBefore === 'kelebek') {
      const mk = generateMarkovSentence(state, focusNode?.label, 10);
      if (mk) chunks.push(mk);
    }
    if (chunks.length === 0) {
      chunks.push('İfadeyi kaynaklı bir kayıt olarak işledim. İstersen ilişkiyi netleştirip doğrulama testi ekleyebilirsin.');
    }
    replyText = chunks.join(' ');
  }

  state.totalInteractions += 1;
  if (distinctMatchedIds.length > 0) {
    state.lastTopicIds = distinctMatchedIds.slice(0, 4);
    state.lastReferentId = distinctMatchedIds[0];
  }
  state.lastSignalIds = activated.slice(0, 12).map((a) => a.id);
  state.lastSignalTimestamp = now;
  state.recentPulses = emittedPulses.slice(0, 40);

  const afterEvo = computeEvolution(state);
  const confidenceVal = Number(
    Math.min(
      0.99,
      (tokenAnalyses.filter((t) => t.matchedId).length / Math.max(1, tokenAnalyses.length)) * 0.65 +
        (recalledFromMemory ? 0.25 : 0.1) +
        afterEvo.stageIndex * 0.025,
    ).toFixed(2),
  );

  // Koza 3.0: Respect explicit user communication style preference
  const styleCmd = detectPreferredStyleCommand(input);
  if (styleCmd) {
    state.preferredStyle = styleCmd;
  }
  const finalReply =
    state.preferredStyle === 'kisa' && replyText.length > 150
      ? replyText.split(/(?<=[.!?])\s+/)[0] || replyText
      : replyText;

  // Koza 3.0: Apply Hebbian co-activation plasticity (never promotes truth!)
  const {strengthenedEdges: hebbianCount} = applyHebbianPlasticity(
    state,
    activated.slice(0, 6).map((a) => a.id),
    now,
  );

  // Ensure every edge has accurate polarity
  for (const e of state.edges) {
    if (e.polarity === undefined) {
      e.polarity = inferEdgePolarity(e);
    }
  }

  // Koza 3.0: Build real 5-layer Live Mind Trace straight from engine execution
  state.lastMindTrace = buildLiveMindTrace({
    input,
    intentLabel,
    tokens: tokenAnalyses,
    activatedConcepts: activated.slice(0, 8),
    learnedItems,
    state,
    recalledFromMemory,
    confidence: confidenceVal,
    contradictionAlert,
    resolvedPronounLabel: resolvedPronoun?.matchedLabel || undefined,
    hebbianCount,
  });

  const trace: ComprehensionTrace = {
    intent,
    intentLabel,
    tokens: tokenAnalyses,
    activatedConcepts: activated.slice(0, 6),
    learnedItems,
    moodAfter: state.mood,
    confidence: confidenceVal,
    stageAtTime: afterEvo.stage,
    usedRuleId,
    taughtEdgeIds,
    recalledFromMemory,
    neuralPathwayCount: emittedPulses.length,
    resolvedPronounLabel: resolvedPronoun?.matchedLabel || undefined,
    verificationNote,
    contradictionAlert,
  };

  state.messages.push({
    id: makeId('koza'),
    role: 'koza',
    text: finalReply,
    timestamp: Date.now(),
    trace,
    feedback: null,
    replyToText: input,
  });

  if (afterEvo.stage !== prevStage) {
    state.thoughts.push({
      id: makeId('th'),
      text: `Yetenek kapısı geçildi: ${STAGE_META[prevStage].label} → ${afterEvo.stageLabel}. ${afterEvo.subtitle}`,
      concepts: state.lastTopicIds.slice(0, 3),
      stage: afterEvo.stage,
      timestamp: Date.now(),
      kind: 'inceleme',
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

  if (msg.feedback === 'good') state.positiveFeedbackCount = Math.max(0, state.positiveFeedbackCount - 1);
  if (msg.feedback === 'bad') state.negativeFeedbackCount = Math.max(0, state.negativeFeedbackCount - 1);

  msg.feedback = rating;
  const delta = rating === 'good' ? 0.09 : -0.09;
  const now = Date.now();

  if (rating === 'good') {
    state.positiveFeedbackCount += 1;
    state.mood = 'sevinc';
  } else {
    state.negativeFeedbackCount += 1;
    state.errorsCorrectedCount += 1;
    state.mood = 'dusunceli';
    state.experiences.push({
      id: makeId('expb'),
      kind: 'duzeltme',
      summary: `Olumsuz geri bildirim: "${(msg.replyToText || msg.text).slice(0, 70)}"`,
      conceptIds: msg.trace?.activatedConcepts.map((c) => c.id).slice(0, 3) || [],
      timestamp: now,
      resolved: false,
    });
  }

  const pulses: NeuralPulseEvent[] = [];
  if (msg.trace) {
    if (msg.trace.usedRuleId) {
      const rule = state.rules.find((r) => r.id === msg.trace?.usedRuleId);
      if (rule) rule.confidence = Math.max(0.15, Math.min(0.99, rule.confidence + delta));
    }
    const activeIds = new Set(msg.trace.activatedConcepts.map((c) => c.id));
    for (const edge of state.edges) {
      if (activeIds.has(edge.source) && activeIds.has(edge.target)) {
        edge.weight = Math.max(0.05, Math.min(1.0, edge.weight + delta));
        if (rating === 'good') {
          edge.reinforcements += 1;
          edge.myelination = Math.min(1.0, edge.myelination + 0.06);
          pulses.push({
            id: makeId('ltp'),
            edgeId: edge.id,
            source: edge.source,
            target: edge.target,
            startTime: now,
            durationMs: 650,
            strength: 1,
            kind: 'ltp',
            hop: 0,
          });
        } else {
          edge.lapses += 1;
          edge.verificationStatus = 'duzeltildi';
          pulses.push({
            id: makeId('err'),
            edgeId: edge.id,
            source: edge.source,
            target: edge.target,
            startTime: now,
            durationMs: 650,
            strength: 1,
            kind: 'conflict',
            hop: 0,
          });
        }
      }
    }
  }
  state.recentPulses = pulses;
  return state;
}

// Targeted analytical autonomous thought (inspects real conflicts, untested hypotheses, and failed tests!)
export function generateAutonomousThought(prevState: KozaMemoryState): KozaMemoryState {
  const state = cloneState(prevState);
  const evo = computeEvolution(state);
  const now = Date.now();
  const conflictEdge = state.edges.find((e) => e.verificationStatus === 'celiskili');
  const failedItem = state.benchmarkItems.find((b) => b.lastCorrect === false);
  const hypothesisEdge = state.edges.find(
    (e) => e.origin === 'cikarim' && e.verificationStatus === 'hipotez',
  );

  let text = '';
  let kind: AutonomousThought['kind'] = 'gozlem';
  let usedConcepts: string[] = [];

  if (conflictEdge) {
    const a = state.concepts[conflictEdge.source]?.label || conflictEdge.source;
    const b = state.concepts[conflictEdge.target]?.label || conflictEdge.target;
    text = `Çelişki analizi: "${a}" ve "${b}" arasında birbiriyle çatışan bağlar var. Bu konu doğrulanmadan kesin kabul edilmemeli.`;
    kind = 'celiski';
    usedConcepts = [a, b];
  } else if (failedItem) {
    text = `Öz değerlendirme: "${failedItem.question}" test sorusunda başarısız oldum. "${failedItem.subjectLabel}" kavramı için eksik veya yanlış bağımı incelemeliyim.`;
    kind = 'inceleme';
    usedConcepts = [failedItem.subjectLabel];
  } else if (hypothesisEdge) {
    const a = state.concepts[hypothesisEdge.source]?.label || hypothesisEdge.source;
    const b = state.concepts[hypothesisEdge.target]?.label || hypothesisEdge.target;
    text = `Hipotez önerisi: "${a}" ile "${b}" arasında geçişli bir bağ sezdim, ancak henüz bağımsız bir testle doğrulanmadı.`;
    kind = 'hipotez';
    usedConcepts = [a, b];
  } else {
    const nodes = Object.values(state.concepts);
    if (nodes.length < 2) return prevState;
    const anchor = nodes[Math.floor(Math.random() * nodes.length)];
    const neighbors = getNeighbors(state, anchor.id);
    if (neighbors[0]) {
      text = `Kayıt incelemesi: "${anchor.label}" ↔ "${neighbors[0].label}" (${RELATION_LABELS[neighbors[0].relation]}) bağı şu an "${VERIFICATION_LABELS[neighbors[0].status]}" durumunda.`;
      usedConcepts = [anchor.label, neighbors[0].label];
    } else {
      text = `Bağlantısız nöron tespit edildi: "${anchor.label}". Bu kavramı başka bir bilgiyle ilişkilendirmek hafızayı güçlendirecek.`;
      usedConcepts = [anchor.label];
    }
  }

  state.thoughts.push({id: makeId('th'), text, concepts: usedConcepts, stage: evo.stage, timestamp: now, kind});
  state.messages.push({id: makeId('tmsg'), role: 'thought', text, timestamp: now});
  const seedIds = usedConcepts.map((l) => foldTurkish(l)).filter((id) => Boolean(state.concepts[id]));
  state.lastSignalIds = seedIds;
  state.lastSignalTimestamp = now;
  state.recentPulses = computeWavePulses(state, seedIds, 2);
  return state;
}

// Honest self-training: proposes hypotheses, aligns vectors, checks contradictions, AND runs REAL benchmark!
export function runSelfTrainingEpochs(
  prevState: KozaMemoryState,
  epochCount = 5,
): {
  state: KozaMemoryState;
  summary: {inferred: number; pruned: number; aligned: number; finalErrorRate: number; accuracyPercent: number};
} {
  let state = cloneState(prevState);
  let totalInferred = 0;
  let totalPruned = 0;
  let totalAligned = 0;

  for (let ep = 0; ep < epochCount; ep++) {
    let epInferred = 0;
    let epPruned = 0;
    let epAligned = 0;

    const adj: Record<string, Array<{to: string; weight: number}>> = {};
    for (const e of state.edges) {
      if (e.verificationStatus === 'celiskili') continue;
      if (!adj[e.source]) adj[e.source] = [];
      adj[e.source].push({to: e.target, weight: e.weight});
    }

    const candidates: Array<{src: string; tgt: string; weight: number}> = [];
    for (const [src, list] of Object.entries(adj)) {
      for (const mid of list) {
        if (mid.weight < 0.52) continue;
        for (const end of adj[mid.to] || []) {
          if (end.to === src || end.weight < 0.52) continue;
          const exists = state.edges.some(
            (e) =>
              (e.source === src && e.target === end.to) ||
              (e.source === end.to && e.target === src),
          );
          if (!exists) {
            candidates.push({src, tgt: end.to, weight: Math.min(0.45, mid.weight * end.weight * 0.58)});
          }
        }
      }
    }

    candidates.sort((a, b) => b.weight - a.weight);
    for (const c of candidates.slice(0, 2)) {
      if (state.edges.length > 260) break;
      const res = upsertEdge(
        state,
        c.src,
        'inferred',
        c.tgt,
        c.weight - 0.3,
        'cikarim',
        `İki adımlı geçişli çıkarım hipotezi (${c.src} ⇢ ${c.tgt}).`,
        'Çıkarım hipotezi',
      );
      if (res) epInferred += 1;
    }

    for (const e of state.edges) {
      if (e.verificationStatus === 'celiskili') continue;
      const a = state.concepts[e.source];
      const b = state.concepts[e.target];
      if (!a || !b) continue;
      const lr = e.relation === 'opposite' ? -0.025 : 0.04 * e.weight;
      const [va, vb] = alignVectors(a.vector, b.vector, lr);
      a.vector = va;
      b.vector = vb;
      epAligned += 1;
    }

    if (state.edges.length > 110) {
      const before = state.edges.length;
      state.edges = state.edges.filter((e) => !(e.origin === 'cikarim' && e.verificationStatus === 'hipotez' && e.weight < 0.2));
      epPruned = before - state.edges.length;
    }

    state.totalEpochs += 1;
    totalInferred += epInferred;
    totalPruned += epPruned;
    totalAligned += epAligned;
  }

  // Run genuine contradiction scan + real ground-truth benchmark!
  state = detectContradictions(state).state;
  const evalResult = state.benchmarkItems.length > 0 ? runBenchmarkEvaluation(state) : null;
  if (evalResult) {
    state = evalResult.state;
  }

  const finalErrorRate = evalResult?.report.measuredErrorRate ?? 0.5;
  const accuracyPercent = evalResult?.report.accuracyPercent ?? 0;

  return {
    state: generateAutonomousThought(state),
    summary: {
      inferred: totalInferred,
      pruned: totalPruned,
      aligned: totalAligned,
      finalErrorRate,
      accuracyPercent,
    },
  };
}

export function bulkTeachText(
  prevState: KozaMemoryState,
  rawText: string,
  sourceLabel = 'Toplu metin',
): {state: KozaMemoryState; addedConcepts: number; addedEdges: number; sentences: number} {
  let state = cloneState(prevState);
  const beforeConcepts = Object.keys(state.concepts).length;
  const beforeEdges = state.edges.length;
  const now = Date.now();
  const pulses: NeuralPulseEvent[] = [];

  const sentences = rawText
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);

  for (const s of sentences) {
    trainMarkovOnText(state, s);
    const rel = detectTeachingRelation(s);
    if (rel) {
      const {node: a} = ensureConcept(state, rel.source, 'metin', 'kavram', rel.note, sourceLabel);
      const {node: b} = ensureConcept(state, rel.target, 'metin', 'kavram', undefined, sourceLabel);
      const res = upsertEdge(state, a.id, rel.relation, b.id, 0.25, 'kullanici', s, sourceLabel);
      if (res) {
        pulses.push({
          id: makeId('blk'),
          edgeId: res.edge.id,
          source: a.id,
          target: b.id,
          startTime: now,
          durationMs: 700,
          strength: 0.9,
          kind: 'growth',
          hop: 0,
        });
      }
    }
    const tokens = tokenizeRaw(s).filter((t) => {
      const f = foldTurkish(t);
      return f.length >= 3 && !TURKISH_STOPWORDS.has(f);
    });
    const ids: string[] = [];
    for (const t of tokens.slice(0, 14)) {
      const {node} = ensureConcept(state, t, 'metin', 'kavram', undefined, sourceLabel);
      ids.push(node.id);
    }
    for (let i = 0; i < ids.length - 1; i++) {
      upsertEdge(state, ids[i], 'relates_to', ids[i + 1], 0.08, 'egitim', s, sourceLabel);
    }
  }

  state = detectContradictions(state).state;
  state.totalInteractions += Math.min(5, sentences.length);
  const afterConcepts = Object.keys(state.concepts).length;
  const afterEdges = state.edges.length;
  state.recentPulses = pulses.slice(0, 24);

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
  evidenceSentence?: string,
): KozaMemoryState {
  if (!sourceLabel.trim() || !targetLabel.trim()) return prevState;
  let state = cloneState(prevState);
  const now = Date.now();
  const {node: s} = ensureConcept(state, sourceLabel, 'kullanici', 'kavram', note?.trim() || undefined, 'Kullanıcı girişi');
  const {node: t} = ensureConcept(state, targetLabel, 'kullanici', 'kavram', undefined, 'Kullanıcı girişi');
  const res = upsertEdge(
    state,
    s.id,
    relation,
    t.id,
    0.35,
    'kullanici',
    evidenceSentence || note || `${sourceLabel} — ${RELATION_LABELS[relation]} — ${targetLabel}`,
    'Kullanıcı girişi',
  );
  state = detectContradictions(state).state;
  const [va, vb] = alignVectors(s.vector, t.vector, 0.14);
  state.concepts[s.id].vector = va;
  state.concepts[t.id].vector = vb;
  state.lastSignalIds = [s.id, t.id];
  state.lastSignalTimestamp = now;
  if (res) {
    state.recentPulses = [
      {
        id: makeId('man'),
        edgeId: res.edge.id,
        source: s.id,
        target: t.id,
        startTime: now,
        durationMs: 760,
        strength: 1,
        kind: res.edge.verificationStatus === 'celiskili' ? 'conflict' : 'growth',
        hop: 0,
      },
    ];
  }
  return state;
}

export function addBenchmarkItem(
  prevState: KozaMemoryState,
  question: string,
  subjectLabel: string,
  expectedKeywordsRaw: string,
  expectedRelation?: RelationType,
): KozaMemoryState {
  const keywords = expectedKeywordsRaw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  if (!question.trim() || !subjectLabel.trim() || keywords.length === 0) return prevState;
  const item: LabBenchmarkItem = {
    id: makeId('ubm'),
    question: question.trim(),
    subjectLabel: subjectLabel.trim(),
    expectedRelation,
    expectedKeywords: keywords,
    source: 'kullanici_test',
    createdAt: Date.now(),
  };
  return {
    ...prevState,
    benchmarkItems: [...prevState.benchmarkItems, item],
    updatedAt: Date.now(),
  };
}

export function deleteBenchmarkItem(prevState: KozaMemoryState, itemId: string): KozaMemoryState {
  return {
    ...prevState,
    benchmarkItems: prevState.benchmarkItems.filter((b) => b.id !== itemId),
    updatedAt: Date.now(),
  };
}

export function installKnowledgePack(
  prevState: KozaMemoryState,
  packId: string,
): {state: KozaMemoryState; addedConcepts: number; addedEdges: number} {
  const pack = KNOWLEDGE_PACKS.find((p) => p.id === packId);
  if (!pack || prevState.installedPacks.includes(packId)) {
    return {state: prevState, addedConcepts: 0, addedEdges: 0};
  }
  const state = cloneState(prevState);
  const beforeC = Object.keys(state.concepts).length;
  const beforeE = state.edges.length;
  for (const c of pack.concepts) {
    const {node} = ensureConcept(state, c.label, 'paket', 'kavram', c.note, `Paket: ${pack.name}`);
    if (typeof c.sentiment === 'number') node.sentiment = c.sentiment;
  }
  for (const [src, rel, tgt, w] of pack.edges) {
    const sid = foldTurkish(src);
    const tid = foldTurkish(tgt);
    if (!state.concepts[sid]) ensureConcept(state, src, 'paket', 'kavram', undefined, `Paket: ${pack.name}`);
    if (!state.concepts[tid]) ensureConcept(state, tgt, 'paket', 'kavram', undefined, `Paket: ${pack.name}`);
    upsertEdge(state, sid, rel, tid, w - 0.35, 'paket', `${src} — ${RELATION_LABELS[rel]} — ${tgt}`, `Paket: ${pack.name}`);
  }
  for (const line of pack.corpus) trainMarkovOnText(state, line);
  state.installedPacks.push(packId);
  state.recentPulses = computeWavePulses(
    state,
    pack.concepts.slice(0, 4).map((c) => foldTurkish(c.label)),
    2,
  );
  return {
    state,
    addedConcepts: Math.max(0, Object.keys(state.concepts).length - beforeC),
    addedEdges: Math.max(0, state.edges.length - beforeE),
  };
}

export function addResponseRule(
  prevState: KozaMemoryState,
  triggerRaw: string,
  responseRaw: string,
): KozaMemoryState {
  const trigger = foldTurkish(triggerRaw);
  const response = responseRaw.trim();
  if (!trigger || !response) return prevState;
  const state = cloneState(prevState);
  const existing = state.rules.find((r) => r.trigger === trigger);
  if (existing) {
    if (!existing.responses.includes(response)) existing.responses.push(response);
  } else {
    state.rules.push({
      id: makeId('rule'),
      trigger,
      responses: [response],
      confidence: 0.9,
      uses: 0,
      createdAt: Date.now(),
    });
  }
  ensureConcept(state, triggerRaw, 'kullanici', 'kavram', `Özel kural: ${response}`, 'Davranış kuralı');
  return state;
}

export function deleteResponseRule(prevState: KozaMemoryState, ruleId: string): KozaMemoryState {
  const state = cloneState(prevState);
  state.rules = state.rules.filter((r) => r.id !== ruleId);
  return state;
}

export function deleteConcept(prevState: KozaMemoryState, conceptId: string): KozaMemoryState {
  const state = cloneState(prevState);
  delete state.concepts[conceptId];
  state.edges = state.edges.filter((e) => e.source !== conceptId && e.target !== conceptId);
  state.lastTopicIds = state.lastTopicIds.filter((id) => id !== conceptId);
  if (state.lastReferentId === conceptId) state.lastReferentId = null;
  return state;
}

export function deleteEdge(prevState: KozaMemoryState, edgeId: string): KozaMemoryState {
  const state = cloneState(prevState);
  state.edges = state.edges.filter((e) => e.id !== edgeId);
  return state;
}
