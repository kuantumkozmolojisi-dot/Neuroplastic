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
  | 'phonetic';

export type StageId = 'yumurta' | 'larva' | 'tirtil' | 'koza' | 'kelebek';

export type MoodId = 'merak' | 'sakin' | 'sicak' | 'sevinc' | 'dusunceli';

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

export interface ConceptNode {
  id: string;
  label: string;
  normalized: string;
  stem: string;
  category: 'kavram' | 'duygu' | 'eylem' | 'varlik' | 'selam' | 'ozel' | 'tohum';
  frequency: number;
  activation: number;
  membranePotential: number; // -0.2 to 1.5 real integrate-and-fire level
  confidence: number;
  sentiment: number; // -1 to 1
  vector: number[]; // 64-dim dense hybrid vector
  phonetic?: PhoneticProfile;
  notes: string[];
  origin: 'cekirdek' | 'kullanici' | 'metin' | 'cikarim' | 'paket';
  createdAt: number;
  lastSeenAt: number;
}

export interface SynapticEdge {
  id: string;
  source: string; // concept id
  target: string; // concept id
  relation: RelationType;
  weight: number; // 0.05 to 1.0
  reinforcements: number;
  myelination: number; // 0..1 affects visual thickness & spike velocity
  origin: 'cekirdek' | 'kullanici' | 'cikarim' | 'egitim' | 'otomatik' | 'paket';
  createdAt: number;
  lastActivatedAt: number;
}

export interface NeuralPulseEvent {
  id: string;
  edgeId: string;
  source: string;
  target: string;
  startTime: number; // performance.now()-aligned timestamp or epoch ms
  durationMs: number;
  strength: number;
  kind: 'spike' | 'growth' | 'ltp' | 'inferred';
  hop: number;
}

export interface ResponseRule {
  id: string;
  trigger: string; // normalized trigger phrase
  responses: string[];
  confidence: number;
  uses: number;
  createdAt: number;
}

export interface TokenAnalysis {
  raw: string;
  normalized: string;
  stem: string;
  matchedId: string | null;
  matchedLabel: string | null;
  matchType: 'exact' | 'stem' | 'fuzzy' | 'ngram' | 'new';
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
  lossProxy: number; // decreasing optimization curve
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
}

export interface EvolutionSnapshot {
  stage: StageId;
  stageLabel: string;
  stageIndex: number; // 0..4
  subtitle: string;
  progressPercent: number; // 0..100 overall
  stageProgressPercent: number; // 0..100 within current stage
  evolutionScore: number;
  nextStageLabel: string | null;
  nextRequirementHint: string;
  radar: Array<{
    axis: string;
    value: number; // 0..100
  }>;
}

export interface KozaMemoryState {
  version: number;
  createdAt: number;
  updatedAt: number;
  concepts: Record<string, ConceptNode>;
  edges: SynapticEdge[];
  rules: ResponseRule[];
  installedPacks: string[];
  markovBigram: Record<string, Record<string, number>>;
  markovTrigram: Record<string, Record<string, number>>;
  messages: ChatMessage[];
  thoughts: AutonomousThought[];
  trainingHistory: TrainingMetric[];
  mood: MoodId;
  totalInteractions: number;
  positiveFeedbackCount: number;
  negativeFeedbackCount: number;
  totalEpochs: number;
  lastTopicIds: string[];
  autonomousMode: boolean;
  voiceEnabled: boolean;
  lastSignalIds: string[];
  lastSignalTimestamp: number;
  recentPulses: NeuralPulseEvent[];
}
