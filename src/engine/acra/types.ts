export type AcraMemoryLayer = 'working' | 'episodic' | 'semantic' | 'procedural';

export type ReasoningMode = 'tumdengelim' | 'tumevarim' | 'abduksiyon';

export type AuditStatus = 'bekliyor' | 'onaylandi' | 'reddedildi' | 'ihtiyatli';

export interface AcraProposition {
  id: string;
  subject: string;
  relation: string;
  object: string;
  polarity: 1 | -1; // 1 = positive assertion, -1 = negation
  quantifier: 'tum' | 'bazi' | 'tekil' | 'kosul';
  rawText: string;
  source: 'girdi' | 'uzman' | 'cikarim' | 'semantik_bellek';
  evidenceIds: string[];
  confidence: number; // 0..1
  auditStatus: AuditStatus;
}

export interface AcraRule {
  id: string;
  kind: 'taksonomi' | 'kosul' | 'nedensellik' | 'esik' | 'secenek';
  antecedent: {subject?: string; relation: string; object: string; polarity: 1 | -1};
  consequent: {subject?: string; relation: string; object: string; polarity: 1 | -1};
  threshold?: {variable: string; op: '>' | '>=' | '<' | '<='; limit: number};
  rawText: string;
  source: 'girdi' | 'tumevarim' | 'cikarim' | 'semantik_bellek';
  supportCount: number;
  confidence: number;
  auditStatus: AuditStatus;
}

export interface AcraGap {
  id: string;
  description: string;
  targetConcept: string;
  severity: 'dusuk' | 'orta' | 'yuksek';
  resolved: boolean;
}

export interface AcraPerceptionResult {
  goal: string;
  intent: 'cikarim_sorgusu' | 'neden_aciklama' | 'dogrulama' | 'dilbilgisi' | 'kod_muhendisligi' | 'genel_analiz';
  propositions: AcraProposition[];
  rules: AcraRule[];
  entities: string[];
  gaps: AcraGap[];
  numericExpressions: Array<{expr: string; value: number}>;
  namedValues: Array<{name: string; value: number; rawText: string}>;
  detectedDomains: string[];
}

export interface AcraInferenceRecord {
  id: string;
  mode: ReasoningMode;
  subMode?: 'kategorik_kiyas' | 'gecisli_taksonomi' | 'modus_ponens' | 'modus_tollens' | 'kosul_zinciri' | 'secenek_eleme' | 'esik_karari' | 'tumevarim' | 'abduksiyon';
  premiseIds: string[];
  usedSemanticMemory?: boolean;
  ruleUsed: string;
  conclusionText: string;
  conclusionProposition: AcraProposition;
  evidenceTrail: string[];
  confidence: number;
  isNovelConclusion: boolean;
  cycle: number;
  auditStatus: AuditStatus;
  auditNote?: string;
}

export interface AcraHypothesis {
  id: string;
  statement: string;
  proposedCause: string;
  supportingEvidenceIds: string[];
  counterEvidenceIds: string[];
  plausibilityScore: number; // 0..100
  status: 'desteklendi' | 'elenmis' | 'belirsiz';
  testSummary: string;
}

export interface AcraPlanStep {
  stepNo: number;
  cycle: number;
  action: string;
  owner: string;
  reason: string;
  status: 'tamamlandi' | 'revize_edildi' | 'atlandi';
  durationMs: number;
}

export interface AcraExecutionPlan {
  maxCycles: number;
  cyclesRun: number;
  replanCount: number;
  loopGuardTriggered: boolean;
  replanReasons: string[];
  steps: AcraPlanStep[];
}

export type AcraEventType =
  | 'algilama_tamamlandi'
  | 'plan_olusturuldu'
  | 'uzman_raporu'
  | 'cikarim_eklendi'
  | 'hipotez_test_edildi'
  | 'plan_revize_edildi'
  | 'denetci_karari'
  | 'metabilis_degerlendirmesi'
  | 'ogrenme_kaydedildi'
  | 'dongu_korumasi_tetiklendi';

export interface AcraEvent {
  id: string;
  timestamp: number;
  cycle: number;
  type: AcraEventType;
  emitter: string;
  summary: string;
}

export interface AcraSpecialistContribution {
  agentId: string;
  agentName: string;
  codename?: string;
  version?: string;
  domain: string;
  summary: string;
  proposedPropositions: AcraProposition[];
  proposedRules: AcraRule[];
  findings: string[];
  confidence: number;
  /** Transparent deterministic routing telemetry; not a model-confidence claim. */
  routingScore?: number;
  routingReasons?: string[];
  /** Findings without proposition-level evidence remain heuristic. */
  evidenceGrade?: 'heuristic' | 'input_or_memory_derived';
  auditStatus: AuditStatus;
  rejectionReason?: string;
} 

export interface AcraBlackboard {
  sessionId: string;
  goal: string;
  activeCycle: number;
  propositions: AcraProposition[];
  rules: AcraRule[];
  inferences: AcraInferenceRecord[];
  hypotheses: AcraHypothesis[];
  gaps: AcraGap[];
  specialistContributions: AcraSpecialistContribution[];
  contradictions: string[];
}

export interface AcraAuditReport {
  passed: boolean;
  reviewedCount: number;
  approvedIds: string[];
  rejectedIds: string[];
  blockedFromSemanticCount: number;
  contradictionsDetected: string[];
  findings: Array<{targetId: string; status: AuditStatus; reason: string}>;
  summary: string;
}

export interface AcraMetacognitionReport {
  calibrationScore: number; // 0..100
  assumptionCount: number;
  epistemicWarnings: string[];
  blindSpots: string[];
  loopRiskDetected: boolean;
  thoughtSteps?: string[];
  confidenceRationale?: string;
  selfCritique: string;
}

export interface AcraEpisode {
  id: string;
  timestamp: number;
  goal: string;
  intent: AcraPerceptionResult['intent'];
  cyclesRun: number;
  novelConclusionsCount: number;
  auditPassed: boolean;
  blockedFalseClaims: number;
  overallConfidence: number;
  lessonLearned: string;
}

export interface AcraProceduralStrategy {
  id: string;
  name: string;
  triggerIntent: AcraPerceptionResult['intent'] | 'genel';
  description: string;
  weight: number; // 0.1 .. 1.0 learned from real audit outcomes
  usageCount: number;
  successCount: number;
  failureCount: number;
  lastUpdatedAt: number;
}

export interface AcraWorkingMemory {
  lastSessionId: string | null;
  activeGoal: string | null;
  focusEntities: string[]; // Bounded <= 9 items (7±2 capacity)
  pendingGapCount: number;
  lastCycleCount: number;
}

export interface AcraMemoryState {
  version: 1;
  working: AcraWorkingMemory;
  episodic: AcraEpisode[];
  semantic: {
    facts: AcraProposition[];
    rules: AcraRule[];
  };
  procedural: AcraProceduralStrategy[];
  updatedAt: number;
}

export interface AcraLearningDelta {
  factsPromotedToSemantic: number;
  rulesPromotedToSemantic: number;
  falseClaimsBlocked: number;
  strategyUpdatedId: string;
  strategyWeightDelta: number;
  note: string;
}

export interface AcraGatekeeperCheck {
  checkName: string;
  passed: boolean;
  detail: string;
}

export interface AcraGatekeeperReport {
  agentId: string;
  agentName: string;
  codename: string;
  version: string;
  verdict: 'onaylandi' | 'revize_edilip_onaylandi' | 'reddedildi';
  revisionCount: number;
  qualityScore: number;
  checks: AcraGatekeeperCheck[];
  rejectedFragments: string[];
  repairedSentences: string[];
  summary: string;
}

export interface AcraSessionResult {
  sessionId: string;
  timestamp: number;
  input: string;
  zeroExternalApi: true;
  perception: AcraPerceptionResult;
  plan: AcraExecutionPlan;
  blackboard: AcraBlackboard;
  events: AcraEvent[];
  specialistContributions: AcraSpecialistContribution[];
  inferences: AcraInferenceRecord[];
  novelConclusions: AcraInferenceRecord[];
  hypotheses: AcraHypothesis[];
  audit: AcraAuditReport;
  gatekeeper: AcraGatekeeperReport;
  metacognition: AcraMetacognitionReport;
  learningDelta: AcraLearningDelta;
  finalAnswer: string;
  overallConfidence: number;
  durationMs: number;
  memoryAfter: AcraMemoryState;
}

export interface AcraIgnoranceReport {
  isUnknown: boolean;
  targetTopic: string;
  targetConceptKey: string;
  honestStatement: string;
  whyUnknown: string[];
  missingForAgentId: string;
  missingForAgentName: string;
}

export type KnowledgeCategory =
  | 'tanim_kavram'
  | 'mantik_kural'
  | 'nicel_veri'
  | 'dil_yapi'
  | 'kod_algoritma'
  | 'sistem_strateji';

export interface DepotKnowledgePacket {
  id: string;
  category: KnowledgeCategory;
  rawText: string;
  sourceTitle: string;
  sourceUrl: string;
  credibilityScore: number;
  assignedAgentId: string;
  assignedAgentName: string;
  expectedAgentId: string;
  extractedPropositions: AcraProposition[];
  extractedRules: AcraRule[];
  routingReason: string;
}

export interface VerifiedDeliveryRecord {
  packetId: string;
  agentId: string;
  agentName: string;
  category: KnowledgeCategory;
  contentStatus: 'dogrulandi' | 'reddedildi';
  routingStatus: 'dogru_rota' | 'yeniden_yonlendirildi' | 'rota_hatasi';
  deliveryReceipt: 'teslim_alindi' | 'iade_edildi';
  verificationNote: string;
  summaryText: string;
  sourceTitle: string;
  sourceUrl: string;
}

export interface DepotManifest {
  depotAgentName: string;
  verifierAgentName: string;
  totalPacketsExtracted: number;
  deliveredCount: number;
  rejectedCount: number;
  reroutedCount: number;
  packets: DepotKnowledgePacket[];
  verifications: VerifiedDeliveryRecord[];
  crossSourceWarnings: string[];
}

export type RapidWordBucket = 'kavram' | 'ozellik' | 'eylem' | 'mantik_nicel';

export interface RapidWordDispatchEntry {
  word: string;
  root: string;
  bucket: RapidWordBucket;
  frequency: number;
  targetAgentId: string;
  targetAgentName: string;
}

export interface RapidWordDispatchMap {
  agentId: string;
  agentName: string;
  codename: string;
  version: string;
  elapsedMs: number;
  totalTokensScanned: number;
  uniqueWordsListed: number;
  buckets: {
    kavramlar: string[];
    ozellikler: string[];
    eylemler: string[];
    mantikVeNicel: string[];
  };
  dispatchRoutes: RapidWordDispatchEntry[];
  summary: string;
}

export interface AcraLiveProgress {
  input: string;
  stage:
    | 'algilaniyor'
    | 'bilinmiyor_arastiriliyor'
    | 'kelime_tarama_dagitim'
    | 'dogrulama_ve_dusunme'
    | 'tamamlandi';
  honestStatement: string;
  whyUnknown: string[];
  missingForAgentName?: string;
  steps: Array<{
    title: string;
    detail: string;
    status: 'tamamlandi' | 'uyari' | 'calisiyor';
  }>;
  rapidWordMap?: RapidWordDispatchMap;
}

export interface AutonomousKnowledgeTrace {
  triggeredResearch: boolean;
  phase: 'yerelden_bilindi' | 'bilinmeyen_arastirildi' | 'dogrudan_arastirildi' | 'kaynak_bulunamadi';
  ignoranceReport: AcraIgnoranceReport | null;
  sourcesFound: Array<{
    title: string;
    url: string;
    adapter: string;
    credibilityScore: number;
    excerpt: string;
  }>;
  rapidWordMap?: RapidWordDispatchMap | null;
  depotManifest: DepotManifest | null;
  deliveredToAgentId: string | null;
  deliveredToAgentName: string | null;
  synthesizedKnowledgeAnswer: string;
  pipelineSteps: Array<{
    step: number;
    actor: string;
    title: string;
    detail: string;
    status: 'tamamlandi' | 'uyari' | 'hata';
  }>;
  initialSession: AcraSessionResult;
  finalSession: AcraSessionResult;
}


