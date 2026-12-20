export type RelationType =
  | 'is_a'
  | 'means'
  | 'relates_to'
  | 'feels'
  | 'opposite'
  | 'triggers'
  | 'has_part'
  | 'action'
  | 'inferred'
  | 'phonetic'
  | 'supports'
  | 'contradicts'
  | 'causal'
  | 'similar'
  | 'prerequisite';

export type StageId = 'yumurta' | 'larva' | 'tirtil' | 'koza' | 'kelebek';

export type MoodId = 'merak' | 'sakin' | 'sicak' | 'sevinc' | 'dusunceli';

export type VerificationStatus = 'dogrulandi' | 'hipotez' | 'celiskili' | 'duzeltildi';

export type IntentType =
  | 'greeting'
  | 'farewell'
  | 'gratitude'
  | 'teach_definition'
  | 'teach_relation'
  | 'teach_rule'
  | 'correct'
  | 'question_what'
  | 'question_why'
  | 'question_how'
  | 'question_feel'
  | 'question_where'
  | 'question_who'
  | 'emotion'
  | 'single_word'
  | 'statement';

export interface PhoneticProfile {
  syllables: number;
  vowelRatio: number;
  hasBackVowel: boolean;
  length: number;
  signature: string;
}

export interface RevisionRecord {
  timestamp: number;
  previous: string;
  updated: string;
  reason: string;
}

export interface ConceptSense {
  id: string;
  contextHint: string;
  definition: string;
  sourceLabel: string;
  createdAt: number;
}

export interface ConceptNode {
  id: string;
  label: string;
  normalized: string;
  stem: string;
  category: 'kavram' | 'duygu' | 'eylem' | 'varlik' | 'selam' | 'ozel' | 'tohum';
  frequency: number;
  activation: number;
  membranePotential: number;
  confidence: number;
  sentiment: number;
  vector: number[];
  phonetic?: PhoneticProfile;
  notes: string[];
  senses: ConceptSense[];
  origin: 'cekirdek' | 'kullanici' | 'metin' | 'cikarim' | 'paket' | 'arastirma';
  sourceLabel: string;
  verificationStatus: VerificationStatus;
  revisions: RevisionRecord[];
  // Koza 3.0 biological-inspired neuron metrics
  memoryStrength?: number; // 0..1 persistence from repeated verified recalls
  firingThreshold?: number; // 0.1..0.9 activation required to relay signal
  createdAt: number;
  lastSeenAt: number;
}

export interface SynapseStrengthPoint {
  timestamp: number;
  weight: number;
  reason: 'hebbian' | 'dogrulama' | 'budama' | 'inhibisyon' | 'ogrenme';
}

export interface SynapticEdge {
  id: string;
  source: string;
  target: string;
  relation: RelationType;
  weight: number;
  reinforcements: number;
  myelination: number;
  // Koza 3.0 plasticity: +1 excitatory (pozitif), -1 inhibitory (negatif)
  polarity?: 1 | -1;
  decayRate?: number;
  strengthHistory?: SynapseStrengthPoint[];
  origin: 'cekirdek' | 'kullanici' | 'cikarim' | 'egitim' | 'otomatik' | 'paket' | 'arastirma';
  verificationStatus: VerificationStatus;
  sourceLabel: string;
  evidenceSentence?: string;
  conflictWithId?: string;
  // SM-2 Lite spaced repetition scheduling
  reviewIntervalHours: number;
  easeFactor: number;
  nextReviewAt: number;
  correctStreak: number;
  lapses: number;
  createdAt: number;
  lastActivatedAt: number;
}

export interface NeuralPulseEvent {
  id: string;
  edgeId: string;
  source: string;
  target: string;
  startTime: number;
  durationMs: number;
  strength: number;
  kind: 'spike' | 'growth' | 'ltp' | 'inferred' | 'conflict';
  hop: number;
}

export interface ResponseRule {
  id: string;
  trigger: string;
  responses: string[];
  confidence: number;
  uses: number;
  createdAt: number;
}

export interface ExperienceRecord {
  id: string;
  kind: 'test_hatasi' | 'test_basari' | 'celiski_tespit' | 'celiski_cozum' | 'duzeltme' | 'arastirma';
  summary: string;
  conceptIds: string[];
  timestamp: number;
  resolved: boolean;
}

export interface LabBenchmarkItem {
  id: string;
  question: string;
  subjectLabel: string;
  expectedRelation?: RelationType;
  expectedKeywords: string[]; // ground truth answer keywords — never peeked by inference!
  source: 'cekirdek_test' | 'kullanici_test';
  createdAt: number;
  lastCorrect?: boolean | null;
  lastAnswer?: string;
  lastConfidence?: number;
  lastTestedAt?: number;
}

export interface LabRunReport {
  id: string;
  timestamp: number;
  accuracyPercent: number; // real measured correct/total %
  correctCount: number;
  totalCount: number;
  measuredErrorRate: number; // true Brier score 0..1 (lower = better)
  errorsCorrectedCount: number;
  newlyVerifiedCount: number;
  contradictionCount: number;
  details: Array<{
    itemId: string;
    question: string;
    answer: string;
    expectedHint: string;
    correct: boolean;
    confidence: number;
    errorContribution: number;
  }>;
}

export interface ResearchReport {
  id: string;
  topic: string;
  timestamp: number;
  subtopics: string[];
  unknownConcepts: string[];
  candidateHypotheses: Array<{source: string; relation: RelationType; target: string; evidence: string}>;
  contradictionsFound: string[];
  sourceExcerptCount: number;
  summary: string;
}

export interface TokenAnalysis {
  raw: string;
  normalized: string;
  stem: string;
  matchedId: string | null;
  matchedLabel: string | null;
  matchType: 'exact' | 'stem' | 'fuzzy' | 'ngram' | 'pronoun' | 'new';
  similarity: number;
  sentiment: number;
}

export interface ComprehensionTrace {
  intent: IntentType;
  intentLabel: string;
  tokens: TokenAnalysis[];
  activatedConcepts: Array<{id: string; label: string; energy: number}>;
  learnedItems: string[];
  moodAfter: MoodId;
  confidence: number;
  stageAtTime: StageId;
  usedRuleId?: string;
  taughtEdgeIds?: string[];
  recalledFromMemory: boolean;
  neuralPathwayCount?: number;
  resolvedPronounLabel?: string;
  verificationNote?: string;
  contradictionAlert?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'koza' | 'thought';
  text: string;
  timestamp: number;
  trace?: ComprehensionTrace;
  feedback?: 'good' | 'bad' | null;
  replyToText?: string;
}

export interface TrainingMetric {
  epoch: number;
  timestamp: number;
  vocabularySize: number;
  edgeCount: number;
  avgConfidence: number;
  networkDensity: number;
  measuredErrorRate: number; // real measured Brier error from benchmark run (or NaN if untested)
  benchmarkAccuracy: number; // real accuracy % (0..100)
  inferredCount: number;
  prunedCount: number;
  alignedPairs: number;
}

export interface AutonomousThought {
  id: string;
  text: string;
  concepts: string[];
  stage: StageId;
  timestamp: number;
  kind?: 'hipotez' | 'celiski' | 'inceleme' | 'gozlem';
}

export interface StageGate {
  id: string;
  label: string;
  current: number;
  target: number;
  met: boolean;
}

export interface EvolutionSnapshot {
  stage: StageId;
  stageLabel: string;
  stageIndex: number;
  subtitle: string;
  progressPercent: number;
  stageProgressPercent: number;
  verifiedAccuracy: number; // real latest lab accuracy %
  verifiedFactsCount: number;
  unresolvedConflicts: number;
  gates: StageGate[];
  nextStageLabel: string | null;
  nextRequirementHint: string;
  radar: Array<{
    axis: string;
    value: number;
  }>;
}

export type ResponseStyle = 'dengeli' | 'kisa' | 'detayli';

export interface MindLayerTrace {
  id: 'algi' | 'kavramsal' | 'hafiza' | 'dusunme' | 'denetim';
  label: string;
  detail: string;
  itemCount: number;
  active: boolean;
}

export interface LiveMindTrace {
  input: string;
  intentLabel: string;
  timestamp: number;
  layers: MindLayerTrace[];
  activatedPath: Array<{
    id: string;
    label: string;
    energy: number;
    polarity: 1 | -1;
  }>;
  inhibitoryHits: string[];
  verifiedSupportCount: number;
  hypothesisCount: number;
  confidence: number;
}

export interface CuriosityItem {
  id: string;
  kind: 'celiski' | 'bilgi_acigi' | 'sinanmamis' | 'dogrulanmamis';
  title: string;
  reason: string;
  conceptLabel: string;
  conceptId?: string;
  priority: number;
  actionType: 'chat' | 'lab' | 'research';
  suggestedPrompt: string;
}

export interface PersonalMemoryItem {
  id: string;
  kind: 'tercih' | 'hedef' | 'proje' | 'ilgi';
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export type SourceKind = 'akademik' | 'ansiklopedi' | 'resmi' | 'kullanici_notu';

export type WebAdapterId = 'wikipedia_tr' | 'wikipedia_en' | 'openalex' | 'crossref' | 'arxiv';

export type SourceDepth = 'baslik_ozet' | 'genis_metin';

export interface WebSourceRecord {
  id: string;
  adapter: WebAdapterId | 'yerel_not';
  kind: SourceKind;
  title: string;
  url: string;
  authors?: string[];
  venue?: string;
  doi?: string;
  publishedYear?: number;
  citationCount?: number;
  excerpt: string;
  depth?: SourceDepth; // distinguishes shallow title/summary from richer body extract
  credibilityScore: number; // 0..100 deterministic heuristic from venue, DOI, citations, recency
  credibilityNote: string;
  retrievedAt: number;
  outdated: boolean;
  sanitizedNote?: string;
}

export type AgentRoleId =
  | 'ana_ajan'
  | 'arastirma'
  | 'ogrenme'
  | 'dogrulama'
  | 'akil_yurutme'
  | 'dil'
  | 'hafiza'
  | 'test'
  | 'merak';

export interface AgentPipelineStep {
  stepNumber: number; // 1..10
  label: string;
  agent: AgentRoleId;
  status: 'bekliyor' | 'calisiyor' | 'tamamlandi' | 'atlandi' | 'hata';
  detail: string;
  durationMs?: number;
}

export interface ExtractedClaim {
  id: string;
  text: string;
  kind: 'tanim' | 'iddia' | 'ornek' | 'karsi_ornek' | 'nedensel';
  sourceTitle: string;
  sourceUrl: string;
  sourceDepth: SourceDepth;
  status: VerificationStatus;
}

export interface AgentRunRecord {
  id: string;
  agent: AgentRoleId;
  taskId?: string;
  topic: string;
  action: string;
  outcome: string;
  ok: boolean;
  durationMs: number;
  timestamp: number;
}

export type KnowledgeDomainId =
  | 'matematik'
  | 'fizik'
  | 'biyoloji'
  | 'kimya'
  | 'tarih'
  | 'astronomi'
  | 'psikoloji'
  | 'bilgisayar'
  | 'dil';

export type ResearchTaskStatus = 'planlandi' | 'calisiyor' | 'duraklatildi' | 'tamamlandi' | 'hata';

export type RelationType =
  | 'is_a'
  | 'means'
  | 'relates_to'
  | 'feels'
  | 'opposite'
  | 'triggers'
  | 'has_part'
  | 'action'
  | 'inferred'
  | 'phonetic'
  | 'supports'
  | 'contradicts'
  | 'causal'
  | 'similar'
  | 'prerequisite';

export type StageId = 'yumurta' | 'larva' | 'tirtil' | 'koza' | 'kelebek';

export type MoodId = 'merak' | 'sakin' | 'sicak' | 'sevinc' | 'dusunceli';

export type VerificationStatus = 'dogrulandi' | 'hipotez' | 'celiskili' | 'duzeltildi';

export type IntentType =
  | 'greeting'
  | 'farewell'
  | 'gratitude'
  | 'teach_definition'
  | 'teach_relation'
  | 'teach_rule'
  | 'correct'
  | 'question_what'
  | 'question_why'
  | 'question_how'
  | 'question_feel'
  | 'question_where'
  | 'question_who'
  | 'emotion'
  | 'single_word'
  | 'statement';

export interface PhoneticProfile {
  syllables: number;
  vowelRatio: number;
  hasBackVowel: boolean;
  length: number;
  signature: string;
}

export interface RevisionRecord {
  timestamp: number;
  previous: string;
  updated: string;
  reason: string;
}

export interface ConceptSense {
  id: string;
  contextHint: string;
  definition: string;
  sourceLabel: string;
  createdAt: number;
}

export interface ConceptNode {
  id: string;
  label: string;
  normalized: string;
  stem: string;
  category: 'kavram' | 'duygu' | 'eylem' | 'varlik' | 'selam' | 'ozel' | 'tohum';
  frequency: number;
  activation: number;
  membranePotential: number;
  confidence: number;
  sentiment: number;
  vector: number[];
  phonetic?: PhoneticProfile;
  notes: string[];
  senses: ConceptSense[];
  origin: 'cekirdek' | 'kullanici' | 'metin' | 'cikarim' | 'paket' | 'arastirma';
  sourceLabel: string;
  verificationStatus: VerificationStatus;
  revisions: RevisionRecord[];
  // Koza 3.0 biological-inspired neuron metrics
  memoryStrength?: number; // 0..1 persistence from repeated verified recalls
  firingThreshold?: number; // 0.1..0.9 activation required to relay signal
  createdAt: number;
  lastSeenAt: number;
}

export interface SynapseStrengthPoint {
  timestamp: number;
  weight: number;
  reason: 'hebbian' | 'dogrulama' | 'budama' | 'inhibisyon' | 'ogrenme';
}

export interface SynapticEdge {
  id: string;
  source: string;
  target: string;
  relation: RelationType;
  weight: number;
  reinforcements: number;
  myelination: number;
  // Koza 3.0 plasticity: +1 excitatory (pozitif), -1 inhibitory (negatif)
  polarity?: 1 | -1;
  decayRate?: number;
  strengthHistory?: SynapseStrengthPoint[];
  origin: 'cekirdek' | 'kullanici' | 'cikarim' | 'egitim' | 'otomatik' | 'paket' | 'arastirma';
  verificationStatus: VerificationStatus;
  sourceLabel: string;
  evidenceSentence?: string;
  conflictWithId?: string;
  // SM-2 Lite spaced repetition scheduling
  reviewIntervalHours: number;
  easeFactor: number;
  nextReviewAt: number;
  correctStreak: number;
  lapses: number;
  createdAt: number;
  lastActivatedAt: number;
}

export interface NeuralPulseEvent {
  id: string;
  edgeId: string;
  source: string;
  target: string;
  startTime: number;
  durationMs: number;
  strength: number;
  kind: 'spike' | 'growth' | 'ltp' | 'inferred' | 'conflict';
  hop: number;
}

export interface ResponseRule {
  id: string;
  trigger: string;
  responses: string[];
  confidence: number;
  uses: number;
  createdAt: number;
}

export interface ExperienceRecord {
  id: string;
  kind: 'test_hatasi' | 'test_basari' | 'celiski_tespit' | 'celiski_cozum' | 'duzeltme' | 'arastirma';
  summary: string;
  conceptIds: string[];
  timestamp: number;
  resolved: boolean;
}

export interface LabBenchmarkItem {
  id: string;
  question: string;
  subjectLabel: string;
  expectedRelation?: RelationType;
  expectedKeywords: string[]; // ground truth answer keywords — never peeked by inference!
  source: 'cekirdek_test' | 'kullanici_test';
  createdAt: number;
  lastCorrect?: boolean | null;
  lastAnswer?: string;
  lastConfidence?: number;
  lastTestedAt?: number;
}

export interface LabRunReport {
  id: string;
  timestamp: number;
  accuracyPercent: number; // real measured correct/total %
  correctCount: number;
  totalCount: number;
  measuredErrorRate: number; // true Brier score 0..1 (lower = better)
  errorsCorrectedCount: number;
  newlyVerifiedCount: number;
  contradictionCount: number;
  details: Array<{
    itemId: string;
    question: string;
    answer: string;
    expectedHint: string;
    correct: boolean;
    confidence: number;
    errorContribution: number;
  }>;
}

export interface ResearchReport {
  id: string;
  topic: string;
  timestamp: number;
  subtopics: string[];
  unknownConcepts: string[];
  candidateHypotheses: Array<{source: string; relation: RelationType; target: string; evidence: string}>;
  contradictionsFound: string[];
  sourceExcerptCount: number;
  summary: string;
}

export interface TokenAnalysis {
  raw: string;
  normalized: string;
  stem: string;
  matchedId: string | null;
  matchedLabel: string | null;
  matchType: 'exact' | 'stem' | 'fuzzy' | 'ngram' | 'pronoun' | 'new';
  similarity: number;
  sentiment: number;
}

export interface ComprehensionTrace {
  intent: IntentType;
  intentLabel: string;
  tokens: TokenAnalysis[];
  activatedConcepts: Array<{id: string; label: string; energy: number}>;
  learnedItems: string[];
  moodAfter: MoodId;
  confidence: number;
  stageAtTime: StageId;
  usedRuleId?: string;
  taughtEdgeIds?: string[];
  recalledFromMemory: boolean;
  neuralPathwayCount?: number;
  resolvedPronounLabel?: string;
  verificationNote?: string;
  contradictionAlert?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'koza' | 'thought';
  text: string;
  timestamp: number;
  trace?: ComprehensionTrace;
  feedback?: 'good' | 'bad' | null;
  replyToText?: string;
}

export interface TrainingMetric {
  epoch: number;
  timestamp: number;
  vocabularySize: number;
  edgeCount: number;
  avgConfidence: number;
  networkDensity: number;
  measuredErrorRate: number; // real measured Brier error from benchmark run (or NaN if untested)
  benchmarkAccuracy: number; // real accuracy % (0..100)
  inferredCount: number;
  prunedCount: number;
  alignedPairs: number;
}

export interface AutonomousThought {
  id: string;
  text: string;
  concepts: string[];
  stage: StageId;
  timestamp: number;
  kind?: 'hipotez' | 'celiski' | 'inceleme' | 'gozlem';
}

export interface StageGate {
  id: string;
  label: string;
  current: number;
  target: number;
  met: boolean;
}

export interface EvolutionSnapshot {
  stage: StageId;
  stageLabel: string;
  stageIndex: number;
  subtitle: string;
  progressPercent: number;
  stageProgressPercent: number;
  verifiedAccuracy: number; // real latest lab accuracy %
  verifiedFactsCount: number;
  unresolvedConflicts: number;
  gates: StageGate[];
  nextStageLabel: string | null;
  nextRequirementHint: string;
  radar: Array<{
    axis: string;
    value: number;
  }>;
}

export type ResponseStyle = 'dengeli' | 'kisa' | 'detayli';

export interface MindLayerTrace {
  id: 'algi' | 'kavramsal' | 'hafiza' | 'dusunme' | 'denetim';
  label: string;
  detail: string;
  itemCount: number;
  active: boolean;
}

export interface LiveMindTrace {
  input: string;
  intentLabel: string;
  timestamp: number;
  layers: MindLayerTrace[];
  activatedPath: Array<{
    id: string;
    label: string;
    energy: number;
    polarity: 1 | -1;
  }>;
  inhibitoryHits: string[];
  verifiedSupportCount: number;
  hypothesisCount: number;
  confidence: number;
}

export interface CuriosityItem {
  id: string;
  kind: 'celiski' | 'bilgi_acigi' | 'sinanmamis' | 'dogrulanmamis';
  title: string;
  reason: string;
  conceptLabel: string;
  conceptId?: string;
  priority: number;
  actionType: 'chat' | 'lab' | 'research';
  suggestedPrompt: string;
}

export interface PersonalMemoryItem {
  id: string;
  kind: 'tercih' | 'hedef' | 'proje' | 'ilgi';
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export type SourceKind = 'akademik' | 'ansiklopedi' | 'resmi' | 'kullanici_notu';

export type WebAdapterId = 'wikipedia_tr' | 'wikipedia_en' | 'openalex' | 'crossref' | 'arxiv';

export type SourceDepth = 'baslik_ozet' | 'genis_metin';

export interface WebSourceRecord {
  id: string;
  adapter: WebAdapterId | 'yerel_not';
  kind: SourceKind;
  title: string;
  url: string;
  authors?: string[];
  venue?: string;
  doi?: string;
  publishedYear?: number;
  citationCount?: number;
  excerpt: string;
  depth?: SourceDepth; // distinguishes shallow title/summary from richer body extract
  credibilityScore: number; // 0..100 deterministic heuristic from venue, DOI, citations, recency
  credibilityNote: string;
  retrievedAt: number;
  outdated: boolean;
  sanitizedNote?: string;
}

export type AgentRoleId =
  | 'ana_ajan'
  | 'arastirma'
  | 'ogrenme'
  | 'dogrulama'
  | 'akil_yurutme'
  | 'dil'
  | 'hafiza'
  | 'test'
  | 'merak';

export interface AgentPipelineStep {
  stepNumber: number; // 1..10
  label: string;
  agent: AgentRoleId;
  status: 'bekliyor' | 'calisiyor' | 'tamamlandi' | 'atlandi' | 'hata';
  detail: string;
  durationMs?: number;
}

export interface ExtractedClaim {
  id: string;
  text: string;
  kind: 'tanim' | 'iddia' | 'ornek' | 'karsi_ornek' | 'nedensel';
  sourceTitle: string;
  sourceUrl: string;
  sourceDepth: SourceDepth;
  status: VerificationStatus;
}

export interface AgentRunRecord {
  id: string;
  agent: AgentRoleId;
  taskId?: string;
  topic: string;
  action: string;
  outcome: string;
  ok: boolean;
  durationMs: number;
  timestamp: number;
}

export type KnowledgeDomainId =
  | 'matematik'
  | 'fizik'
  | 'biyoloji'
  | 'kimya'
  | 'tarih'
  | 'astronomi'
  | 'psikoloji'
  | 'bilgisayar'
  | 'dil';

export type ResearchTaskStatus = 'planlandi' | 'calisiyor' | 'duraklatildi' | 'tamamlandi' | 'hata';

export interface ResearchTask {
  id: string;
  topic: string;
  domain?: KnowledgeDomainId;
  origin: 'kullanici' | 'koza_merak' | 'otonom_plan';
  status: ResearchTaskStatus;
  priority: number; // 1 (normal) .. 5 (critical)
  adapters: WebAdapterId[];
  subtopics: string[];
  completedSubtopics: string[];
  sources: WebSourceRecord[];
  learnedConceptLabels: string[];
  extractedHypotheses: Array<{source: string; relation: RelationType; target: string; evidence: string}>;
  extractedClaims?: ExtractedClaim[];
  contradictions: string[];
  followUpQuestions: string[];
  synthesizedSummary: string;
  testAccuracy?: number;
  errorMessage?: string;
  pausedByUser?: boolean;
  // Koza 4.5 orchestrator tracking, retries & timing
  activeAgent?: AgentRoleId;
  pipelineSteps?: AgentPipelineStep[];
  attempts?: number;
  maxRetries?: number;
  lastDurationMs?: number;
  nextRetryAt?: number;
  comprehensionDepth?: 'yok' | 'yuzeysel' | 'derin_metin';
  createdAt: number;
  updatedAt: number;
  lastStepAt?: number;
}

export type SupportedLang = 'tr' | 'en' | 'de' | 'fr' | 'es';

export interface VocabularyEntry {
  id: string;
  word: string;
  lang: SupportedLang;
  partOfSpeech: 'isim' | 'fiil' | 'sifat' | 'zarf' | 'terim';
  meaning: string;
  root: string;
  affixes: string[];
  synonyms: string[];
  antonyms: string[];
  exampleSentence: string;
  usageCount: number;
  correctCount: number;
  incorrectCount: number;
  masteryPercent: number; // strictly from real quiz answers
  createdAt: number;
  lastTestedAt?: number;
}

export interface GrammarRuleEntry {
  id: string;
  lang: SupportedLang;
  category: 'sozcuk_turu' | 'sozdizimi' | 'zaman_cekim' | 'ek_turetme' | 'yazim_noktalama' | 'anlam_istisna';
  title: string;
  explanation: string;
  example: string;
  exceptionNote?: string;
  quizQuestion: string;
  expectedKeywords: string[];
  correctCount: number;
  incorrectCount: number;
  lastTestedAt?: number;
}

export interface ModelAdapterConfig {
  activeAdapter: 'yerel_hibrit' | 'harici_sunucu';
  maxDailyWebQueries: number;
  usedWebQueriesToday: number;
  lastQueryDate: string; // YYYY-MM-DD
  allowAutonomousWebSearch: boolean;
  dailyResearchGoal?: number;
  weeklyResearchGoal?: number;
  maxRetriesPerTask?: number;
  autoScheduleMinutes?: number;
}

export interface SystemEventRecord {
  id: string;
  level: 'info' | 'warn' | 'guvenlik';
  module: string;
  message: string;
  timestamp: number;
}

export interface MemorySnapshotMeta {
  id: string;
  label: string;
  timestamp: number;
  conceptCount: number;
  edgeCount: number;
  verifiedCount: number;
  accuracyPercent: number;
}

export interface KozaMemoryState {
  version: number;
  createdAt: number;
  updatedAt: number;
  // Layer 2: Long-term semantic memory
  concepts: Record<string, ConceptNode>;
  edges: SynapticEdge[];
  // Layer 4: Procedural / Behavioral memory
  rules: ResponseRule[];
  // Layer 3: Episodic / Experience memory
  experiences: ExperienceRecord[];
  // Lab benchmark & evaluation reports
  benchmarkItems: LabBenchmarkItem[];
  labReports: LabRunReport[];
  researchReports: ResearchReport[];
  installedPacks: string[];
  markovBigram: Record<string, Record<string, number>>;
  markovTrigram: Record<string, Record<string, number>>;
  // Layer 1: Short-term working memory
  messages: ChatMessage[];
  lastTopicIds: string[];
  lastReferentId: string | null;
  thoughts: AutonomousThought[];
  trainingHistory: TrainingMetric[];
  mood: MoodId;
  totalInteractions: number;
  positiveFeedbackCount: number;
  negativeFeedbackCount: number;
  totalEpochs: number;
  errorsCorrectedCount: number;
  autonomousMode: boolean;
  voiceEnabled: boolean;
  lastSignalIds: string[];
  lastSignalTimestamp: number;
  recentPulses: NeuralPulseEvent[];
  // Koza 3.0 live mind telemetry & user style preference
  lastMindTrace?: LiveMindTrace | null;
  preferredStyle?: ResponseStyle;
  lastPrunedCount?: number;
  // Koza 4.0 unified 5-layer memory, autonomous research queue, language learning, adapter & audit log
  personalMemory?: PersonalMemoryItem[];
  researchTasks?: ResearchTask[];
  webSources?: WebSourceRecord[];
  vocabularyEntries?: VocabularyEntry[];
  grammarRules?: GrammarRuleEntry[];
  modelConfig?: ModelAdapterConfig;
  eventLog?: SystemEventRecord[];
  // Koza 4.5 multi-agent orchestration telemetry & real execution history
  activeAgent?: AgentRoleId | null;
  agentRunHistory?: AgentRunRecord[];
}
