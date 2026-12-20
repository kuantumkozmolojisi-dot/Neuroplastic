import {
  buildCharNgramVector,
  capitalizeTurkish,
  cosineSimilarity,
  foldTurkish,
  stemTurkish,
  tokenizeRaw,
  TURKISH_STOPWORDS,
} from './turkishNlp';
import {
  applySynapticPruning,
  findInhibitoryHits,
} from './mindEngine';
import {runBenchmarkEvaluation} from './labEngine';
import {createVocabularyEntry} from './languageEngine';
import {KozaMemoryState} from './types';

export type MicroSkillId =
  | 'algi'
  | 'hesap'
  | 'kavram'
  | 'yurutme'
  | 'dogrulama'
  | 'dil'
  | 'sinama';

export interface MicroBrainAgent {
  id: string;
  name: string;
  specialty: string;
  mission: string;
  skills: MicroSkillId[];
  origin: 'cekirdek' | 'ozel_uretim';
  autonomyScore: number; // 0..100 earned from verified tasks
  completedJobs: number;
  lastJobSummary?: string;
  createdAt: number;
}

export interface WorkOrder {
  orderNo: number;
  workerId: string;
  workerName: string;
  requiredSkills: MicroSkillId[];
  instruction: string;
  status: 'tamamlandi' | 'yeniden_denendi' | 'uyari';
  confidence: number; // 0..100
  durationMs: number;
  findings: string[];
  artifacts: {
    conceptsAdded?: string[];
    relationsProposed?: string[];
    calculations?: Array<{expr: string; value: number}>;
    contradictions?: string[];
    vocabCandidates?: string[];
    testAccuracy?: number;
  };
}

export interface PresidentDirective {
  objective: string;
  strategicPriority: number; // 1..5
  mode: 'coklu_beceri' | 'hesaplama_mantik' | 'ogrenme_harita' | 'dogrulama_denetim' | 'dil_analiz';
  minAcceptanceConfidence: number;
  systemHealthNote: string;
  approvedByPresident: boolean;
  verdictSummary: string;
}

export interface ForemanPlan {
  foremanName: string;
  workOrders: WorkOrder[];
  dispatchedWorkers: number;
  recheckTriggered: boolean;
  consolidatedReport: string;
}

export interface HierarchyExecutionReport {
  id: string;
  timestamp: number;
  inputMaterial: string;
  zeroApiVerified: true;
  president: PresidentDirective;
  foreman: ForemanPlan;
  totalDurationMs: number;
  overallConfidence: number;
}

export const SKILL_LABELS: Record<MicroSkillId, {label: string; desc: string}> = {
  algi: {label: 'Algı & Çözümleme', desc: 'Metin, dil, soru, tanım ve anahtar öğe ayrıştırma'},
  hesap: {label: 'Matematik & İstatistik', desc: 'Güvenli aritmetik ifade ve sayısal seri analizi'},
  kavram: {label: 'Kavram & Hafıza', desc: 'Vektör benzerliği ile nöron ve sinaptik bağ kurma'},
  yurutme: {label: 'Akıl Yürütme', desc: 'Nedensel, geçişli ve çok adımlı çıkarım üretme'},
  dogrulama: {label: 'Doğrulama & Çelişki', desc: 'Ters/zıt sav ve eksiklik denetimi'},
  dil: {label: 'Dil & Morfoloji', desc: 'Türkçe/çok dilli kök, ek ve terim çıkarımı'},
  sinama: {label: 'Öz-Sınama & Test', desc: 'Bağımsız kontrol sorusuyla doğruluk ölçümü'},
};

export const CORE_MICRO_AGENTS: MicroBrainAgent[] = [
  {
    id: 'worker-algi',
    name: 'Çözümleme İşçisi',
    specialty: 'Algı & Yapısal Ayrıştırma',
    mission: 'Verilen ham metin, konu veya yapıyı sıfır API ile dil, niyet ve anahtar parçalara ayırır.',
    skills: ['algi'],
    origin: 'cekirdek',
    autonomyScore: 92,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-hesap',
    name: 'Sayısal Zeka İşçisi',
    specialty: 'Matematik, Oran & İstatistik',
    mission: 'Güvenli ayrıştırıcıyla aritmetik ifadeleri çözer ve metindeki sayısal verilerin istatistiğini çıkarır.',
    skills: ['hesap', 'algi'],
    origin: 'cekirdek',
    autonomyScore: 95,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-kavram',
    name: 'Kavram Mimarı İşçisi',
    specialty: 'Anlamsal Ağ & Vektör Eşleme',
    mission: 'Yeni kavramları mevcut 5 katmanlı hafızayla kosinüs benzerliği üzerinden bağlar.',
    skills: ['kavram', 'algi'],
    origin: 'cekirdek',
    autonomyScore: 89,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-yurutme',
    name: 'Çıkarım & Hipotez İşçisi',
    specialty: 'Nedensel & İlişkisel Mantık',
    mission: 'Kavramlar arasında neden-sonuç, tür ve destek bağlarını yerel kurallarla inşa eder.',
    skills: ['yurutme', 'kavram'],
    origin: 'cekirdek',
    autonomyScore: 86,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-dogrulama',
    name: 'Doğrulama Müfettişi İşçisi',
    specialty: 'Çelişki & Kanıt Denetimi',
    mission: 'Olumsuzluk, tutarsızlık ve eski/çelişkili iddiaları yakalayarak sahte güveni önler.',
    skills: ['dogrulama', 'yurutme'],
    origin: 'cekirdek',
    autonomyScore: 90,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-dil',
    name: 'Dil & Morfoloji İşçisi',
    specialty: 'Kök, Ek & Terim Uzmanı',
    mission: 'Türkçe eklemeli yapıyı çözer ve çok dilli yeni terimleri örnek cümleyle sözlüğe ekler.',
    skills: ['dil', 'algi'],
    origin: 'cekirdek',
    autonomyScore: 88,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-sinama',
    name: 'Öz-Sınama İşçisi',
    specialty: 'Bağımsız Test & Kalibrasyon',
    mission: 'Öğrenilen bilgiyi bağımsız sorularla ölçer; Brier hatası ve gerçek doğruluğu hesaplar.',
    skills: ['sinama', 'dogrulama'],
    origin: 'cekirdek',
    autonomyScore: 91,
    completedJobs: 0,
    createdAt: 1,
  },
];

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Safe recursive-descent arithmetic evaluator (supports +, -, *, /, ^, parentheses, decimals).
 * Zero eval() or Function() usage — strictly isolated to arithmetic tokens!
 */
export function evaluateSafeArithmetic(rawExpr: string): number | null {
  const cleaned = rawExpr.replace(/,/g, '.').replace(/\s+/g, '');
  if (!/^[0-9.+\-*/^()]+$/.test(cleaned) || cleaned.length > 80) return null;

  const tokens = cleaned.match(/(\d+(?:\.\d+)?|[+\-*/^()])/g);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseFactor(): number | null {
    const t = peek();
    if (!t) return null;
    if (t === '+') {
      consume();
      return parseFactor();
    }
    if (t === '-') {
      consume();
      const v = parseFactor();
      return v === null ? null : -v;
    }
    if (t === '(') {
      consume();
      const inner = parseExpr();
      if (peek() !== ')') return null;
      consume();
      return inner;
    }
    if (/^\d+(?:\.\d+)?$/.test(t)) {
      consume();
      const num = Number(t);
      return Number.isFinite(num) ? num : null;
    }
    return null;
  }

  function parsePower(): number | null {
    const left = parseFactor();
    if (left === null) return null;
    if (peek() === '^') {
      consume();
      const right = parsePower();
      if (right === null) return null;
      const val = Math.pow(left, right);
      return Number.isFinite(val) ? val : null;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parsePower();
    if (left === null) return null;
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parsePower();
      if (right === null) return null;
      if (op === '/') {
        if (Math.abs(right) < 1e-12) return null;
        left /= right;
      } else {
        left *= right;
      }
    }
    return Number.isFinite(left) ? left : null;
  }

  function parseExpr(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return Number.isFinite(left) ? left : null;
  }

  const out = parseExpr();
  if (out === null || pos !== tokens.length) return null;
  return Math.round(out * 10000) / 10000;
}

/**
 * Extracts explicit arithmetic expressions inside arbitrary user text.
 */
function findCalculationsInText(text: string): Array<{expr: string; value: number}> {
  const matches = text.match(/(?<!\w)(\(?\s*-?\d+(?:[.,]\d+)?(?:\s*[+\-*/^]\s*\(?\s*-?\d+(?:[.,]\d+)?\)?)+\s*\)?)/g) || [];
  const results: Array<{expr: string; value: number}> = [];
  for (const m of matches.slice(0, 6)) {
    const val = evaluateSafeArithmetic(m);
    if (val !== null) results.push({expr: m.trim(), value: val});
  }
  return results;
}

/**
 * Generates an honest, readable TypeScript Micro-Brain blueprint string describing
 * a single-purpose agent's independent zero-API intelligence kernel.
 */
export function buildMicroAgentCodeBlueprint(agent: MicroBrainAgent): string {
  return [
    `// Özerk Küçük Zeka Çekirdeği — API Bağımsız`,
    `export const ${agent.id.replace(/[^a-zA-Z0-9_]/g, '_')} = {`,
    `  name: ${JSON.stringify(agent.name)},`,
    `  specialty: ${JSON.stringify(agent.specialty)},`,
    `  skills: ${JSON.stringify(agent.skills)},`,
    `  zeroExternalApi: true,`,
    `  execute(input: string, memory: LocalKnowledgeGraph) {`,
    `    // Usta Başı iş emrini yalnızca bu ajan için ayrıştırır:`,
    `    return runEmbeddedSkills(input, this.skills, memory);`,
    `  }`,
    `};`,
  ].join('\n');
}

export function spawnCustomMicroAgent(params: {
  name: string;
  specialty: string;
  mission: string;
  skills: MicroSkillId[];
}): MicroBrainAgent {
  const cleanSkills: MicroSkillId[] =
    params.skills.length > 0 ? Array.from(new Set(params.skills)) : ['algi', 'kavram'];
  return {
    id: makeId('micro'),
    name: params.name.trim().slice(0, 60) || 'Özel Küçük Ajan',
    specialty: params.specialty.trim().slice(0, 80) || 'Özerk Uzman',
    mission: params.mission.trim().slice(0, 220) || 'Verilen görevi sıfır API ile bağımsız yürütür.',
    skills: cleanSkills,
    origin: 'ozel_uretim',
    autonomyScore: 80,
    completedJobs: 0,
    createdAt: Date.now(),
  };
}

/**
 * Executes a single Micro-Brain worker agent independently using ONLY its own embedded skills!
 */
function executeMicroWorker(
  worker: MicroBrainAgent,
  input: string,
  state: KozaMemoryState,
  instruction: string,
  orderNo: number,
): {order: WorkOrder; state: KozaMemoryState} {
  const t0 = Date.now();
  const skills = new Set<MicroSkillId>(worker.skills);
  const findings: string[] = [];
  const artifacts: WorkOrder['artifacts'] = {};
  let workingState = state;
  let confidenceSum = 0;
  let skillChecks = 0;

  const rawTokens = tokenizeRaw(input);
  const contentWords = rawTokens.filter(
    (w) => w.length >= 3 && !TURKISH_STOPWORDS.has(foldTurkish(w)),
  );
  const uniqueContent = Array.from(new Set(contentWords.map((w) => w.toLocaleLowerCase('tr-TR')))).slice(0, 10);

  if (skills.has('algi')) {
    const sentences = input
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const hasQuestion = /\?|nedir|nasıl|neden|niçin|kim|kaç/i.test(input);
    const hasTurkishChars = /[çğıöşüİı]/i.test(input);
    findings.push(
      `${sentences.length} cümle / ${rawTokens.length} sözcük ayrıştırıldı (${hasTurkishChars ? 'Türkçe' : 'Çok dilli'}, ${hasQuestion ? 'Soru/Araştırma' : 'Bildirim/Veri'}).`,
    );
    if (uniqueContent.length > 0) {
      findings.push(`Anahtar öğeler: ${uniqueContent.slice(0, 6).join(', ')}.`);
    }
    confidenceSum += rawTokens.length > 0 ? 90 : 40;
    skillChecks += 1;
  }

  if (skills.has('hesap')) {
    const calcs = findCalculationsInText(input);
    const allNums = (input.match(/-?\d+(?:[.,]\d+)?/g) || [])
      .map((n) => Number(n.replace(',', '.')))
      .filter((n) => Number.isFinite(n));
    if (calcs.length > 0) {
      artifacts.calculations = calcs;
      findings.push(
        `İfade çözümleri: ${calcs.map((c) => `${c.expr} = ${c.value}`).join(' · ')}.`,
      );
      confidenceSum += 96;
      skillChecks += 1;
    } else if (allNums.length >= 2) {
      const sum = allNums.reduce((a, b) => a + b, 0);
      const mean = Math.round((sum / allNums.length) * 1000) / 1000;
      const min = Math.min(...allNums);
      const max = Math.max(...allNums);
      findings.push(`Sayısal seri (${allNums.length} değer): toplam=${sum}, ortalama=${mean}, aralık=[${min}, ${max}].`);
      confidenceSum += 92;
      skillChecks += 1;
    } else {
      findings.push('Metinde çözülecek açık aritmetik ifade bulunmadı.');
      confidenceSum += 74;
      skillChecks += 1;
    }
  }

  if (skills.has('kavram')) {
    const now = Date.now();
    const added: string[] = [];
    const matchedExisting: string[] = [];
    const nextConcepts = {...workingState.concepts};
    const nextEdges = [...workingState.edges];

    for (const label of uniqueContent.slice(0, 6)) {
      const cid = foldTurkish(label).replace(/\s+/g, '_').slice(0, 36);
      if (!cid) continue;
      if (!nextConcepts[cid]) {
        const vec = buildCharNgramVector(label);
        nextConcepts[cid] = {
          id: cid,
          label,
          normalized: foldTurkish(label),
          stem: stemTurkish(label),
          category: 'kavram',
          frequency: 1,
          activation: 0.85,
          membranePotential: 0.65,
          confidence: 0.6,
          sentiment: 0,
          vector: vec,
          notes: [`${worker.name} tarafından yerel çözümlemeyle eklendi.`],
          senses: [],
          origin: 'metin',
          sourceLabel: worker.name,
          verificationStatus: 'hipotez',
          revisions: [],
          memoryStrength: 0.48,
          firingThreshold: 0.35,
          createdAt: now,
          lastSeenAt: now,
        };
        added.push(label);

        // Link to top semantic neighbor in existing memory via cosine similarity
        let bestId: string | null = null;
        let bestSim = 0.22;
        for (const [eid, node] of Object.entries(workingState.concepts)) {
          if (eid === cid) continue;
          const sim = cosineSimilarity(vec, node.vector);
          if (sim > bestSim) {
            bestSim = sim;
            bestId = eid;
          }
        }
        if (bestId) {
          nextEdges.push({
            id: makeId('me'),
            source: cid,
            target: bestId,
            relation: 'relates_to',
            weight: Math.min(0.8, 0.38 + bestSim * 0.5),
            reinforcements: 1,
            myelination: 0.3,
            polarity: 1,
            decayRate: 0.08,
            strengthHistory: [{timestamp: now, weight: 0.48, reason: 'ogrenme'}],
            origin: 'otomatik',
            verificationStatus: 'hipotez',
            sourceLabel: worker.name,
            reviewIntervalHours: 6,
            easeFactor: 2.5,
            nextReviewAt: now + 6 * 3_600_000,
            correctStreak: 0,
            lapses: 0,
            createdAt: now,
            lastActivatedAt: now,
          });
          matchedExisting.push(`${label} ↔ ${workingState.concepts[bestId].label}`);
        }
      } else {
        nextConcepts[cid] = {
          ...nextConcepts[cid],
          frequency: nextConcepts[cid].frequency + 1,
          activation: Math.min(1, nextConcepts[cid].activation + 0.15),
          lastSeenAt: now,
        };
      }
    }

    workingState = {
      ...workingState,
      concepts: nextConcepts,
      edges: nextEdges,
      updatedAt: now,
    };
    if (added.length > 0) artifacts.conceptsAdded = added;
    findings.push(
      added.length > 0
        ? `${added.length} yeni kavram hafızaya alındı (${added.join(', ')})${matchedExisting.length ? `; semantik köprü: ${matchedExisting.slice(0, 2).join(', ')}` : ''}.`
        : 'Girdideki kavramlar zaten hafızada mevcut; frekansları tazelendi.',
    );
    confidenceSum += uniqueContent.length > 0 ? 87 : 62;
    skillChecks += 1;
  }

  if (skills.has('yurutme')) {
    const proposed: string[] = [];
    const now = Date.now();
    const nextEdges = [...workingState.edges];
    const cids = uniqueContent
      .map((w) => foldTurkish(w).replace(/\s+/g, '_').slice(0, 36))
      .filter((id) => Boolean(workingState.concepts[id]));

    const isCausal = /(neden olur|yol açar|sonucu|etkiler|sağlar|causes|leads to)/i.test(input);
    const isTaxonomic = /(bir tür|bir çeşittir|bir |is a |türüdür)/i.test(input);
    const relType = isCausal ? 'triggers' : isTaxonomic ? 'is_a' : 'relates_to';

    for (let i = 0; i < Math.min(3, cids.length - 1); i++) {
      const a = cids[i];
      const b = cids[i + 1];
      const exists = nextEdges.some(
        (e) => (e.source === a && e.target === b) || (e.source === b && e.target === a),
      );
      if (!exists) {
        nextEdges.push({
          id: makeId('yr'),
          source: a,
          target: b,
          relation: relType,
          weight: 0.56,
          reinforcements: 1,
          myelination: 0.28,
          polarity: 1,
          decayRate: 0.08,
          strengthHistory: [{timestamp: now, weight: 0.56, reason: 'ogrenme'}],
          origin: 'cikarim',
          verificationStatus: 'hipotez',
          sourceLabel: worker.name,
          evidenceSentence: input.slice(0, 180),
          reviewIntervalHours: 6,
          easeFactor: 2.5,
          nextReviewAt: now + 6 * 3_600_000,
          correctStreak: 0,
          lapses: 0,
          createdAt: now,
          lastActivatedAt: now,
        });
        proposed.push(`${workingState.concepts[a].label} —(${relType})→ ${workingState.concepts[b].label}`);
      }
    }
    workingState = {...workingState, edges: nextEdges, updatedAt: now};
    if (proposed.length > 0) artifacts.relationsProposed = proposed;
    findings.push(
      proposed.length > 0
        ? `Akıl yürütme ile ${proposed.length} hipotez bağı türetildi: ${proposed.join('; ')}.`
        : 'Kavram çiftleri arasındaki mevcut bağlantılar korundu.',
    );
    confidenceSum += proposed.length > 0 ? 85 : 75;
    skillChecks += 1;
  }

  if (skills.has('dogrulama')) {
    const conflicts: string[] = [];
    const hasNegation = /\b(değil|yoktur|olamaz|tersine|yanlış|contradict|not)\b/i.test(input);
    const hasPositive = /\b(kesin|her zaman|mutlaka|doğrudur|sağlar)\b/i.test(input);
    if (hasNegation && hasPositive) {
      conflicts.push('Aynı metin içinde hem kesinleştirici hem olumsuzlayıcı ifade tespit edildi.');
    }
    const activeIds = uniqueContent
      .map((w) => foldTurkish(w).replace(/\s+/g, '_'))
      .filter((id) => Boolean(workingState.concepts[id]));
    const inhibHits = findInhibitoryHits(workingState, activeIds);
    if (inhibHits.length > 0) {
      conflicts.push(`Çelişki / baskılayıcı bağ saptandı: ${inhibHits.join(', ')}.`);
    }
    if (conflicts.length > 0) artifacts.contradictions = conflicts;
    findings.push(
      conflicts.length > 0
        ? `Doğrulama uyarısı (${conflicts.length}): ${conflicts.join(' ')}`
        : 'Yerel tutarlılık denetimi geçti; çelişki görülmedi.',
    );
    confidenceSum += conflicts.length > 0 ? 72 : 91;
    skillChecks += 1;
  }

  if (skills.has('dil')) {
    const vocabAdded: string[] = [];
    const nextVocab = [...(workingState.vocabularyEntries || [])];
    for (const word of uniqueContent.filter((w) => w.length >= 5).slice(0, 2)) {
      const exists = nextVocab.some((v) => foldTurkish(v.word) === foldTurkish(word));
      if (!exists) {
        const stem = stemTurkish(word);
        const isTr = /[çğıöşüİı]/i.test(word) || /[çğıöşüİı]/i.test(input);
        nextVocab.unshift(
          createVocabularyEntry({
            word: capitalizeTurkish(word),
            lang: isTr ? 'tr' : 'en',
            partOfSpeech: 'terim',
            meaning: `${capitalizeTurkish(word)} (kök: ${stem}) — ${worker.name} çıkarımı`,
            root: stem,
            exampleSentence: input.slice(0, 140),
          }),
        );
        vocabAdded.push(`${word} [kök:${stem}]`);
      }
    }
    workingState = {...workingState, vocabularyEntries: nextVocab};
    if (vocabAdded.length > 0) artifacts.vocabCandidates = vocabAdded;
    findings.push(
      vocabAdded.length > 0
        ? `Sözlüğe morfolojik terimler işlendi: ${vocabAdded.join(', ')}.`
        : 'Yeni sözlük terimi gerekmedi; kök çözümlemesi tamamlandı.',
    );
    confidenceSum += 88;
    skillChecks += 1;
  }

  if (skills.has('sinama')) {
    const evalRes = runBenchmarkEvaluation(workingState);
    workingState = evalRes.state;
    const pruned = applySynapticPruning(workingState, {forceDecayAllUnverified: false});
    workingState = pruned.state;
    artifacts.testAccuracy = evalRes.report.accuracyPercent;
    findings.push(
      `Bağımsız öz-sınama: %${evalRes.report.accuracyPercent} doğruluk (Brier: ${evalRes.report.measuredErrorRate}), ${pruned.prunedCount} zayıf bağ budandı.`,
    );
    confidenceSum += evalRes.report.accuracyPercent >= 60 ? 90 : 70;
    skillChecks += 1;
  }

  const avgConfidence = skillChecks > 0 ? Math.round(confidenceSum / skillChecks) : 75;
  const order: WorkOrder = {
    orderNo,
    workerId: worker.id,
    workerName: worker.name,
    requiredSkills: worker.skills,
    instruction,
    status: artifacts.contradictions?.length ? 'uyari' : 'tamamlandi',
    confidence: avgConfidence,
    durationMs: Math.max(1, Date.now() - t0),
    findings,
    artifacts,
  };
  return {order, state: workingState};
}

/**
 * Full 3-Tier Command Chain Execution (ZERO external APIs!):
 * 1) BAŞKAN analyzes the raw input, checks memory state & gaps, and issues a Strategic Directive.
 * 2) USTA BAŞI decomposes the directive into Work Orders, picks exact specialist Micro-Brain workers
 *    (including any custom user-created agents matching the required skills!), runs them independently,
 *    and triggers extra verification if confidence is low or conflicts arise.
 * 3) BAŞKAN conducts Final Quality Sign-Off and updates memory & worker autonomy scores.
 */
export function runPresidentForemanWorkers(
  prevState: KozaMemoryState,
  rawInput: string,
  customAgents: MicroBrainAgent[] = [],
  preferredWorkerIds?: string[],
): {
  state: KozaMemoryState;
  report: HierarchyExecutionReport;
  updatedCustomAgents: MicroBrainAgent[];
} {
  const startedAt = Date.now();
  const input = rawInput.trim() || 'Öz değerlendirme ve bilgi ağı kontrolü';

  // --- TIER 1: BAŞKAN (President) Strategic Assessment ---
  const calcs = findCalculationsInText(input);
  const conceptCount = Object.keys(prevState.concepts).length;
  const conflictCount = prevState.edges.filter((e) => e.verificationStatus === 'celiskili').length;

  let mode: PresidentDirective['mode'] = 'coklu_beceri';
  const requiredSkills: MicroSkillId[] = ['algi'];

  if (calcs.length > 0 || /\b(hesapla|toplam|ortalama|kaç|oran)\b/i.test(input)) {
    mode = 'hesaplama_mantik';
    requiredSkills.push('hesap', 'dogrulama');
  } else if (/\b(kelime|dil|kök|ek|gramer|çeviri|terim)\b/i.test(input)) {
    mode = 'dil_analiz';
    requiredSkills.push('dil', 'kavram');
  } else if (/\b(doğrula|çelişki|test|sına|kanıt|kontrol)\b/i.test(input)) {
    mode = 'dogrulama_denetim';
    requiredSkills.push('dogrulama', 'sinama');
  } else {
    mode = 'ogrenme_harita';
    requiredSkills.push('kavram', 'yurutme', 'dogrulama', 'sinama');
  }

  const systemHealthNote = `${conceptCount} kavram, ${prevState.edges.length} bağ, ${conflictCount} açık çelişki.`;
  const objective =
    preferredWorkerIds && preferredWorkerIds.length > 0
      ? `"${input.slice(0, 80)}" işini seçilen özel ajan ekibine devret ve sonucu denetle.`
      : `"${input.slice(0, 80)}" girdisini sıfır API ile tamamen yerel becerilerle çözümle, yapılandır ve doğrula.`;

  // --- TIER 2: USTA BAŞI (Foreman) Selects & Dispatches Micro-Brain Workers ---
  const pool = [...customAgents, ...CORE_MICRO_AGENTS];
  let selectedWorkers: MicroBrainAgent[];

  if (preferredWorkerIds && preferredWorkerIds.length > 0) {
    selectedWorkers = preferredWorkerIds
      .map((id) => pool.find((w) => w.id === id))
      .filter((w): w is MicroBrainAgent => Boolean(w));
    if (selectedWorkers.length === 0) selectedWorkers = [CORE_MICRO_AGENTS[0]];
  } else {
    const picked: MicroBrainAgent[] = [];
    const covered = new Set<MicroSkillId>();
    // Prefer custom user agents first if they match a required skill!
    for (const sk of requiredSkills) {
      if (covered.has(sk)) continue;
      const candidate = pool.find((w) => w.skills.includes(sk) && !picked.some((p) => p.id === w.id));
      if (candidate) {
        picked.push(candidate);
        candidate.skills.forEach((s) => covered.add(s));
      }
    }
    selectedWorkers = picked;
  }

  let workingState = prevState;
  const workOrders: WorkOrder[] = [];
  let recheckTriggered = false;
  const jobCounts = new Map<string, {outcome: string; passed: boolean}>();

  selectedWorkers.forEach((worker, idx) => {
    const instruction = `İş Emri #${idx + 1}: ${worker.specialty} becerinle girdiyi işle (${worker.skills.join(', ')}).`;
    const res = executeMicroWorker(worker, input, workingState, instruction, idx + 1);
    workingState = res.state;
    workOrders.push(res.order);
    jobCounts.set(worker.id, {
      outcome: res.order.findings[0] || 'Tamamlandı',
      passed: res.order.confidence >= 75,
    });
  });

  // Foreman supervision rule: if any worker confidence < 78 or surfaced a contradiction, dispatch Doğrulama/Sınama if not yet run
  const needsSupervisionCheck = workOrders.some(
    (o) => o.confidence < 78 || (o.artifacts.contradictions && o.artifacts.contradictions.length > 0),
  );
  const alreadyHasAudit = selectedWorkers.some((w) => w.skills.includes('dogrulama'));
  if (needsSupervisionCheck && !alreadyHasAudit) {
    const inspector = CORE_MICRO_AGENTS.find((w) => w.id === 'worker-dogrulama');
    if (inspector) {
      recheckTriggered = true;
      const res = executeMicroWorker(
        inspector,
        input,
        workingState,
        `Ek Denetim Emri: Usta Başı düşük güven/çelişki şüphesi nedeniyle doğrulama istedi.`,
        workOrders.length + 1,
      );
      res.order.status = 'yeniden_denendi';
      workingState = res.state;
      workOrders.push(res.order);
    }
  }

  const avgConf =
    workOrders.length > 0
      ? Math.round(workOrders.reduce((s, o) => s + o.confidence, 0) / workOrders.length)
      : 75;

  const foreman: ForemanPlan = {
    foremanName: 'Atölye Usta Başı',
    workOrders,
    dispatchedWorkers: workOrders.length,
    recheckTriggered,
    consolidatedReport: `${workOrders.length} bağımsız küçük zeka işçisi görevlendirildi; ortalama güven %${avgConf}${recheckTriggered ? ' (ek doğrulama denetimi tetiklendi)' : ''}.`,
  };

  // --- TIER 1 AGAIN: BAŞKAN (President) Final Quality Sign-Off ---
  const minAcc = 70;
  const approved = avgConf >= minAcc;
  const president: PresidentDirective = {
    objective,
    strategicPriority: mode === 'dogrulama_denetim' ? 5 : 4,
    mode,
    minAcceptanceConfidence: minAcc,
    systemHealthNote,
    approvedByPresident: approved,
    verdictSummary: approved
      ? `Başkan Onayı: Usta Başı raporu %${avgConf} güvenle kabul edildi; kalıcı yerel hafıza güncellendi.`
      : `Başkan Revizyon Notu: Güven %${avgConf} sınırın altında; ek kanıt toplama önerildi.`,
  };

  const totalDurationMs = Math.max(1, Date.now() - startedAt);
  const report: HierarchyExecutionReport = {
    id: makeId('hrep'),
    timestamp: Date.now(),
    inputMaterial: input,
    zeroApiVerified: true,
    president,
    foreman,
    totalDurationMs,
    overallConfidence: avgConf,
  };

  // Update worker autonomy metrics
  const updatedCustomAgents = customAgents.map((ca) => {
    const stat = jobCounts.get(ca.id);
    if (!stat) return ca;
    return {
      ...ca,
      completedJobs: ca.completedJobs + 1,
      autonomyScore: Math.max(50, Math.min(100, ca.autonomyScore + (stat.passed ? 2 : -1))),
      lastJobSummary: stat.outcome.slice(0, 120),
    };
  });

  // Record real agent execution in Koza state
  const now = Date.now();
  const nextState: KozaMemoryState = {
    ...workingState,
    agentRunHistory: [
      ...(workingState.agentRunHistory || []).slice(-75),
      {
        id: makeId('arun'),
        agent: 'ana_ajan',
        topic: input.slice(0, 80),
        action: `Başkan → Usta Başı (${workOrders.length} küçük zeka)`,
        outcome: `Güven %${avgConf} · Sıfır API · ${approved ? 'Onaylandı' : 'Revizyon'}`,
        ok: approved,
        durationMs: totalDurationMs,
        timestamp: now,
      },
    ],
    experiences: [
      ...workingState.experiences,
      {
        id: makeId('exp-mb'),
        kind: 'arastirma',
        summary: `Başkan ve Usta Başı "${input.slice(0, 60)}" işini ${workOrders.length} API-bağımsız küçük zeka işçisine dağıttı (%${avgConf}).`,
        conceptIds: [],
        timestamp: now,
        resolved: approved,
      },
    ],
    updatedAt: now,
  };

  return {state: nextState, report, updatedCustomAgents};
}
