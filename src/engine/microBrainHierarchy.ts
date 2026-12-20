import {
  buildCharNgramVector,
  capitalizeTurkish,
  cosineSimilarity,
  foldTurkish,
  stemTurkish,
  tokenizeRaw,
  TURKISH_STOPWORDS,
} from './turkishNlp';
import {applySynapticPruning, findInhibitoryHits} from './mindEngine';
import {runBenchmarkEvaluation} from './labEngine';
import {createVocabularyEntry} from './languageEngine';
import {KozaMemoryState} from './types';
import {
  analyzeTurkishGrammarAZ,
  PythonCollaborativeReport,
  runPythonCollaborativePipeline,
  TurkishGrammarReport,
} from './specialistBrains';

export type MicroSkillId =
  | 'algi'
  | 'hesap'
  | 'kavram'
  | 'yurutme'
  | 'dogrulama'
  | 'dil'
  | 'sinama'
  | 'dil_az'
  | 'dil_cumle'
  | 'py_sozdizimi'
  | 'py_veri'
  | 'py_algoritma'
  | 'py_guvenlik'
  | 'py_uretim';

export type HierarchyTaskMode = 'auto' | 'grammar_az' | 'python_5team' | 'hard_multi';

export interface ChiefForemanNode {
  id: 'chief-muhendislik' | 'chief-dil-bilgi';
  name: string;
  title: string;
  division: string;
  foremenIds: string[];
}

export interface FieldForemanNode {
  id:
    | 'foreman-dilbilgisi'
    | 'foreman-python'
    | 'foreman-matematik'
    | 'foreman-kavram'
    | 'foreman-dogrulama';
  name: string;
  chiefId: ChiefForemanNode['id'];
  specialty: string;
  workerIds: string[];
}

export interface MicroBrainAgent {
  id: string;
  name: string;
  specialty: string;
  mission: string;
  skills: MicroSkillId[];
  foremanId?: FieldForemanNode['id'];
  origin: 'cekirdek' | 'ozel_uretim';
  autonomyScore: number;
  completedJobs: number;
  lastJobSummary?: string;
  createdAt: number;
}

export interface WorkOrder {
  orderNo: number;
  workerId: string;
  workerName: string;
  foremanName: string;
  chiefName: string;
  requiredSkills: MicroSkillId[];
  instruction: string;
  handoffFrom?: string;
  status: 'tamamlandi' | 'yeniden_denendi' | 'uyari';
  confidence: number;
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
  commanderName: string;
  objective: string;
  strategicPriority: number;
  mode: 'coklu_beceri' | 'hesaplama_mantik' | 'ogrenme_harita' | 'dogrulama_denetim' | 'dil_analiz' | 'python_muhendislik';
  minAcceptanceConfidence: number;
  systemHealthNote: string;
  approvedByPresident: boolean;
  verdictSummary: string;
}

export interface ForemanPlan {
  foremanName: string;
  activeChiefs: string[];
  activeForemen: string[];
  workOrders: WorkOrder[];
  dispatchedWorkers: number;
  recheckTriggered: boolean;
  consolidatedReport: string;
}

export interface HierarchyPyramidSummary {
  supremeCommanders: number;
  chiefForemen: number;
  fieldForemen: number;
  totalWorkers: number;
  dispatchedChiefs: string[];
  dispatchedForemen: string[];
  handoffs: string[];
}

export interface HierarchyExecutionReport {
  id: string;
  timestamp: number;
  inputMaterial: string;
  requestedMode: HierarchyTaskMode;
  zeroApiVerified: true;
  president: PresidentDirective;
  foreman: ForemanPlan;
  pyramid: HierarchyPyramidSummary;
  grammarReport?: TurkishGrammarReport;
  pythonReport?: PythonCollaborativeReport;
  totalDurationMs: number;
  overallConfidence: number;
}

export const SKILL_LABELS: Record<MicroSkillId, {label: string; desc: string}> = {
  algi: {label: 'Algı & Çözümleme', desc: 'Metin, dil, soru, tanım ve anahtar öğe ayrıştırma'},
  hesap: {label: 'Matematik & İstatistik', desc: 'Güvenli aritmetik ifade ve sayısal seri analizi'},
  kavram: {label: 'Kavram & Hafıza', desc: 'Vektör benzerliği ile nöron ve sinaptik bağ kurma'},
  yurutme: {label: 'Akıl Yürütme', desc: 'Nedensel, geçişli ve çok adımlı çıkarım üretme'},
  dogrulama: {label: 'Doğrulama & Çelişki', desc: 'Ters/zıt sav ve eksiklik denetimi'},
  dil: {label: 'Dil & Sözlük', desc: 'Kök, terim ve örnek cümle kaydı'},
  sinama: {label: 'Öz-Sınama & Test', desc: 'Bağımsız kontrol sorusuyla doğruluk ölçümü'},
  dil_az: {label: 'Türkçe A–Z Ek/Ses', desc: 'Hece, büyük/küçük ünlü uyumu, ses olayı, kök & tüm ekler'},
  dil_cumle: {label: 'Türkçe A–Z Cümle Ögesi', desc: 'Özne, yüklem, tümleç ayrımı ve yazım/noktalama kontrolü'},
  py_sozdizimi: {label: 'Python 1: Sözdizimi', desc: 'AST, fonksiyon imzası, sınıf ve girinti çözümleme'},
  py_veri: {label: 'Python 2: Veri & Tip', desc: 'Değişken, liste/sözlük/küme ve tip ipucu analizi'},
  py_algoritma: {label: 'Python 3: Algoritma', desc: 'Big-O karmaşıklık ve döngü optimizasyonu'},
  py_guvenlik: {label: 'Python 4: Hata & Güvenlik', desc: 'eval/exec, bare except ve kenar durum denetimi'},
  py_uretim: {label: 'Python 5: Sentez & Test', desc: 'PEP 8 uyumlu kod üretimi ve assert birim testleri'},
};

export const SUPREME_COMMANDER = {
  id: 'supreme-commander',
  name: 'Büyük Zihin Başkanı',
  roleTitle: '1 · Başkomutan (Ustabaşının Başının Başı)',
  mission: 'Tüm 2 Şef, 5 Usta Başı ve işçi ordusuna stratejik görev verir, yüksek zorlukta ekipleri birleştirir ve nihai onayı verir.',
};

export const CHIEF_FOREMEN: ChiefForemanNode[] = [
  {
    id: 'chief-muhendislik',
    name: 'Mühendislik Baş Usta Başı',
    title: 'Ustabaşının Başı · Kod & Sayısal Sistemler',
    division: 'Python 5’li Takım ve Matematik/Mantık birimlerini koordine eder.',
    foremenIds: ['foreman-python', 'foreman-matematik'],
  },
  {
    id: 'chief-dil-bilgi',
    name: 'Dil & Biliş Baş Usta Başı',
    title: 'Ustabaşının Başı · Dil Bilgisi, Hafıza & Denetim',
    division: 'A–Z Türkçe Dil Bilgisi, Kavram Hafızası ve Doğrulama birimlerini koordine eder.',
    foremenIds: ['foreman-dilbilgisi', 'foreman-kavram', 'foreman-dogrulama'],
  },
];

export const FIELD_FOREMEN: FieldForemanNode[] = [
  {
    id: 'foreman-dilbilgisi',
    name: 'Dil Bilgisi (A–Z) Usta Başı',
    chiefId: 'chief-dil-bilgi',
    specialty: 'Türkçe Ek, Ses Olayı ve Cümle Ögeleri',
    workerIds: ['worker-dilbilgisi-morfoloji', 'worker-dilbilgisi-cumle'],
  },
  {
    id: 'foreman-python',
    name: 'Python 5’li Takım Usta Başı',
    chiefId: 'chief-muhendislik',
    specialty: '5 Aşamalı Birbirini Tamamlayan Python Mühendisliği',
    workerIds: [
      'worker-py-1-sozdizimi',
      'worker-py-2-veri',
      'worker-py-3-algoritma',
      'worker-py-4-guvenlik',
      'worker-py-5-uretim',
    ],
  },
  {
    id: 'foreman-matematik',
    name: 'Matematik & Mantık Usta Başı',
    chiefId: 'chief-muhendislik',
    specialty: 'Güvenli Hesaplama & Nedensel Çıkarım',
    workerIds: ['worker-hesap', 'worker-yurutme'],
  },
  {
    id: 'foreman-kavram',
    name: 'Kavram & Hafıza Usta Başı',
    chiefId: 'chief-dil-bilgi',
    specialty: 'Algı Çözümleme & 5 Katmanlı Anlamsal Ağ',
    workerIds: ['worker-algi', 'worker-kavram'],
  },
  {
    id: 'foreman-dogrulama',
    name: 'Doğrulama & Sınama Usta Başı',
    chiefId: 'chief-dil-bilgi',
    specialty: 'Çelişki Denetimi, Öz-Sınama & Budama',
    workerIds: ['worker-dogrulama', 'worker-sinama'],
  },
];

export const CORE_MICRO_AGENTS: MicroBrainAgent[] = [
  // 2 A-to-Z Turkish Grammar Specialists
  {
    id: 'worker-dilbilgisi-morfoloji',
    name: 'Türkçe Ek & Ses Bilgisi Uzmanı (A–Z)',
    specialty: 'Hece, Ünlü Uyumu, Ses Olayları & Kök/Ek',
    mission: 'Verilen her sözcüğü hecelerine ayırır; büyük/küçük ünlü uyumunu, ses olaylarını, yapım ve çekim eklerini A’dan Z’ye çözer.',
    skills: ['dil_az', 'dil'],
    foremanId: 'foreman-dilbilgisi',
    origin: 'cekirdek',
    autonomyScore: 95,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-dilbilgisi-cumle',
    name: 'Türkçe Cümle Ögeleri & İmla Uzmanı',
    specialty: 'Özne, Yüklem, Tümleçler & Yazım Kuralları',
    mission: 'Cümledeki yüklem, gerçek/gizli özne, nesne, dolaylı tümleç ve zarf tümlecini ayırır; imla hatalarını denetler.',
    skills: ['dil_cumle', 'dil_az'],
    foremanId: 'foreman-dilbilgisi',
    origin: 'cekirdek',
    autonomyScore: 93,
    completedJobs: 0,
    createdAt: 1,
  },
  // 5 Collaborative Python Workers
  {
    id: 'worker-py-1-sozdizimi',
    name: 'Python 1 · Sözdizimi & İskelet İşçisi',
    specialty: 'AST, İmza & Blok Ayrıştırma',
    mission: 'Python kodunu veya görevi ayrıştırıp fonksiyon imzalarını, sınıfları, importları ve girinti iskeletini kurar.',
    skills: ['py_sozdizimi'],
    foremanId: 'foreman-python',
    origin: 'cekirdek',
    autonomyScore: 94,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-py-2-veri',
    name: 'Python 2 · Veri Yapıları & Tip İşçisi',
    specialty: 'Koleksiyon, Tip İpucu & Kapsam',
    mission: '1. işçinin iskeletini devralır; list/dict/set/tuple seçimi, tip ekleri ve yerleşik ad gölgeleme denetimi yapar.',
    skills: ['py_veri'],
    foremanId: 'foreman-python',
    origin: 'cekirdek',
    autonomyScore: 92,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-py-3-algoritma',
    name: 'Python 3 · Algoritma & Big-O İşçisi',
    specialty: 'Karmaşıklık & Performans Mühendisi',
    mission: '2. işçinin veri modelini alıp döngü derinliğini, Big-O zaman/uzay maliyetini ve optimizasyon yolunu hesaplar.',
    skills: ['py_algoritma'],
    foremanId: 'foreman-python',
    origin: 'cekirdek',
    autonomyScore: 93,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-py-4-guvenlik',
    name: 'Python 4 · Hata & Güvenlik Müfettişi',
    specialty: 'Statik Denetim & Kenar Durumlar',
    mission: '3. işçinin algoritmasını eval/exec, çıplak except, mutable argüman ve sınır değer hatalarına karşı denetler.',
    skills: ['py_guvenlik'],
    foremanId: 'foreman-python',
    origin: 'cekirdek',
    autonomyScore: 96,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-py-5-uretim',
    name: 'Python 5 · Kod Sentez & Test İşçisi',
    specialty: 'Çalışan Python Kodu & Assert Testi',
    mission: 'İlk 4 Python işçisinin çıktısını tek bütünsel PEP 8 Python modülüne ve çalıştırılabilir assert testlerine dönüştürür.',
    skills: ['py_uretim'],
    foremanId: 'foreman-python',
    origin: 'cekirdek',
    autonomyScore: 95,
    completedJobs: 0,
    createdAt: 1,
  },
  // 6 Core Cognition, Math, Validation & Testing Workers
  {
    id: 'worker-hesap',
    name: 'Sayısal Zeka & Aritmetik İşçisi',
    specialty: 'Güvenli İfade & İstatistik',
    mission: 'Özyinelemeli güvenli ayrıştırıcıyla matematik ifadelerini çözer ve sayı dizilerini özetler.',
    skills: ['hesap', 'algi'],
    foremanId: 'foreman-matematik',
    origin: 'cekirdek',
    autonomyScore: 95,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-yurutme',
    name: 'Akıl Yürütme & Hipotez İşçisi',
    specialty: 'Nedensel & İlişkisel Mantık',
    mission: 'Kavramlar arasında neden-sonuç, tür ve destek bağlarını yerel kurallarla inşa eder.',
    skills: ['yurutme', 'kavram'],
    foremanId: 'foreman-matematik',
    origin: 'cekirdek',
    autonomyScore: 88,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-algi',
    name: 'Algı & Yapı Çözümleme İşçisi',
    specialty: 'Soru, Niyet & Anahtar Öğe',
    mission: 'Ham metni dil, cümle yapısı ve temel kavram öbeklerine ayırır.',
    skills: ['algi'],
    foremanId: 'foreman-kavram',
    origin: 'cekirdek',
    autonomyScore: 92,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-kavram',
    name: 'Kavram Mimarı & Hafıza İşçisi',
    specialty: 'Anlamsal Ağ & Vektör Eşleme',
    mission: 'Yeni kavramları mevcut 5 katmanlı hafızayla kosinüs benzerliği üzerinden bağlar.',
    skills: ['kavram', 'algi'],
    foremanId: 'foreman-kavram',
    origin: 'cekirdek',
    autonomyScore: 90,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-dogrulama',
    name: 'Doğrulama Müfettişi İşçisi',
    specialty: 'Çelişki & Kanıt Denetimi',
    mission: 'Olumsuzluk, baskılayıcı bağ ve tutarsızlıkları yakalayarak sahte güveni önler.',
    skills: ['dogrulama', 'yurutme'],
    foremanId: 'foreman-dogrulama',
    origin: 'cekirdek',
    autonomyScore: 91,
    completedJobs: 0,
    createdAt: 1,
  },
  {
    id: 'worker-sinama',
    name: 'Öz-Sınama & Kalibrasyon İşçisi',
    specialty: 'Bağımsız Test & Sinaptik Budama',
    mission: 'Öğrenilen bilgiyi bağımsız sorularla ölçer; Brier hatasını hesaplar ve zayıf hipotezleri budar.',
    skills: ['sinama', 'dogrulama'],
    foremanId: 'foreman-dogrulama',
    origin: 'cekirdek',
    autonomyScore: 92,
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

function findCalculationsInText(text: string): Array<{expr: string; value: number}> {
  const matches =
    text.match(/(?<!\w)(\(?\s*-?\d+(?:[.,]\d+)?(?:\s*[+\-*/^]\s*\(?\s*-?\d+(?:[.,]\d+)?\)?)+\s*\)?)/g) ||
    [];
  const results: Array<{expr: string; value: number}> = [];
  for (const m of matches.slice(0, 6)) {
    const val = evaluateSafeArithmetic(m);
    if (val !== null) results.push({expr: m.trim(), value: val});
  }
  return results;
}

export function buildMicroAgentCodeBlueprint(agent: MicroBrainAgent): string {
  const foreman = FIELD_FOREMEN.find((f) => f.id === agent.foremanId);
  const chief = foreman ? CHIEF_FOREMEN.find((c) => c.id === foreman.chiefId) : undefined;
  return [
    `// Özerk Küçük Zeka Çekirdeği — Sıfır Dış API`,
    `// Komuta Zinciri: Büyük Zihin Başkanı → ${chief?.name || 'Genel Şef'} → ${foreman?.name || 'Özel Takım'}`,
    `export const ${agent.id.replace(/[^a-zA-Z0-9_]/g, '_')} = {`,
    `  name: ${JSON.stringify(agent.name)},`,
    `  specialty: ${JSON.stringify(agent.specialty)},`,
    `  embeddedSkills: ${JSON.stringify(agent.skills)},`,
    `  zeroExternalApi: true,`,
    `  execute(input: string, context: LocalKnowledgeAndPipeline) {`,
    `    return runEmbeddedIntelligence(input, this.embeddedSkills, context);`,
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
  // Automatically attach to the best matching Field Foreman based on primary skill
  let foremanId: FieldForemanNode['id'] = 'foreman-kavram';
  if (cleanSkills.some((s) => s.startsWith('py_'))) foremanId = 'foreman-python';
  else if (cleanSkills.some((s) => s === 'dil_az' || s === 'dil_cumle' || s === 'dil')) foremanId = 'foreman-dilbilgisi';
  else if (cleanSkills.some((s) => s === 'hesap' || s === 'yurutme')) foremanId = 'foreman-matematik';
  else if (cleanSkills.some((s) => s === 'dogrulama' || s === 'sinama')) foremanId = 'foreman-dogrulama';

  return {
    id: makeId('micro'),
    name: params.name.trim().slice(0, 60) || 'Özel Küçük Ajan',
    specialty: params.specialty.trim().slice(0, 80) || 'Tek Amaçlı Uzman',
    mission: params.mission.trim().slice(0, 220) || 'Verilen görevi sıfır API ile bağımsız yürütür.',
    skills: cleanSkills,
    foremanId,
    origin: 'ozel_uretim',
    autonomyScore: 84,
    completedJobs: 0,
    createdAt: Date.now(),
  };
}

function getForemanAndChiefLabels(worker: MicroBrainAgent): {foremanName: string; chiefName: string} {
  const foreman = FIELD_FOREMEN.find((f) => f.id === worker.foremanId) || FIELD_FOREMEN[3];
  const chief = CHIEF_FOREMEN.find((c) => c.id === foreman.chiefId) || CHIEF_FOREMEN[1];
  return {foremanName: foreman.name, chiefName: chief.name};
}

function executeMicroWorker(
  worker: MicroBrainAgent,
  input: string,
  state: KozaMemoryState,
  instruction: string,
  orderNo: number,
  shared: {
    grammar?: TurkishGrammarReport;
    python?: PythonCollaborativeReport;
    handoffFrom?: string;
  },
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

  // --- Turkish A-Z Morphology & Phonetics ---
  if (skills.has('dil_az') && shared.grammar) {
    const g = shared.grammar;
    for (const w of g.words.slice(0, 5)) {
      const sfxText =
        [...w.derivationalSuffixes, ...w.inflectionalSuffixes].join(' + ') || 'Ek yok (yalın kök)';
      findings.push(
        `"${w.word}" → Heceler: [${w.syllables.join('-')}] · Kök: "${w.root}" (${w.wordType}) · Ekler: ${sfxText} · ${w.harmonySummary}.`,
      );
    }
    confidenceSum += g.words.length > 0 ? 95 : 70;
    skillChecks += 1;
  }

  // --- Turkish A-Z Sentence Syntax & Spelling ---
  if (skills.has('dil_cumle') && shared.grammar) {
    const g = shared.grammar;
    const elems = g.sentenceElements.map((e) => `${e.role}: "${e.phrase}"`).join(' · ');
    findings.push(`Cümle tipi: ${g.sentenceType} → Ögeler: ${elems || 'Tek sözcük / ad öbeği'}.`);
    findings.push(`İmla & Noktalama: ${g.spellingNotes.join(' ')}`);
    confidenceSum += 93;
    skillChecks += 1;
  }

  // --- 5 Collaborative Python Stages ---
  const pythonStageMap: Array<[MicroSkillId, 1 | 2 | 3 | 4 | 5]> = [
    ['py_sozdizimi', 1],
    ['py_veri', 2],
    ['py_algoritma', 3],
    ['py_guvenlik', 4],
    ['py_uretim', 5],
  ];
  for (const [sk, stNum] of pythonStageMap) {
    if (skills.has(sk) && shared.python) {
      const stageData = shared.python.stages.find((st) => st.stage === stNum);
      if (stageData) {
        findings.push(`${stageData.title}: ${stageData.summary}`);
        stageData.details.forEach((d) => findings.push(d));
        confidenceSum += 94;
        skillChecks += 1;
      }
    }
  }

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
    const now = Date.now();
    const proposed: string[] = [];
    const cids = uniqueContent
      .slice(0, 4)
      .map((w) => foldTurkish(w).replace(/\s+/g, '_').slice(0, 36))
      .filter((id) => Boolean(workingState.concepts[id]));

    const nextEdges = [...workingState.edges];
    const relType = /neden|yol aç|sağlar|üretir|causes/i.test(input)
      ? 'causal'
      : /tür|çeşit|is_a|biridir/i.test(input)
        ? 'is_a'
        : 'supports';

    for (let i = 0; i < cids.length - 1; i++) {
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

  if (skills.has('dil') && !skills.has('dil_az')) {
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
  const {foremanName, chiefName} = getForemanAndChiefLabels(worker);

  const order: WorkOrder = {
    orderNo,
    workerId: worker.id,
    workerName: worker.name,
    foremanName,
    chiefName,
    requiredSkills: worker.skills,
    instruction,
    handoffFrom: shared.handoffFrom,
    status: artifacts.contradictions?.length ? 'uyari' : 'tamamlandi',
    confidence: avgConfidence,
    durationMs: Math.max(1, Date.now() - t0),
    findings,
    artifacts,
  };
  return {order, state: workingState};
}

/**
 * Full 4-Tier Command Pyramid Execution (ZERO external APIs!):
 * 1) 1 Büyük Zihin Başkanı (Ustabaşının Başının Başı)
 * 2) 2 Şef Usta Başı (Mühendislik Baş Usta Başı & Dil/Biliş Baş Usta Başı)
 * 3) 5 Saha Usta Başı (Dil Bilgisi, Python 5'li, Matematik, Kavram, Doğrulama)
 * 4) 13 Çekirdek İşçi + Kullanıcı Özel İşçileri
 */
export function runPresidentForemanWorkers(
  prevState: KozaMemoryState,
  rawInput: string,
  customAgents: MicroBrainAgent[] = [],
  preferredWorkerIds?: string[],
  requestedMode: HierarchyTaskMode = 'auto',
): {
  state: KozaMemoryState;
  report: HierarchyExecutionReport;
  updatedCustomAgents: MicroBrainAgent[];
} {
  const startedAt = Date.now();
  const input = rawInput.trim() || 'Öz değerlendirme ve bilgi ağı kontrolü';

  // Intent classification by Supreme Commander
  const calcs = findCalculationsInText(input);
  const looksLikePython =
    requestedMode === 'python_5team' ||
    /\b(python|def |class |import |asal|fibonacci|palindrom|ikili arama|kod yaz|fonksiyon|algoritma)\b/i.test(input);
  const looksLikeGrammar =
    requestedMode === 'grammar_az' ||
    /\b(dil bilgisi|dilbilgisi|hece|kök|ek|özne|yüklem|tümleç|ünlü uyumu|ses olayı|ayır|çözümle)\b/i.test(input);

  const conceptCount = Object.keys(prevState.concepts).length;
  const conflictCount = prevState.edges.filter((e) => e.verificationStatus === 'celiskili').length;

  let mode: PresidentDirective['mode'] = 'coklu_beceri';
  const requiredWorkerIds: string[] = [];

  if (requestedMode === 'hard_multi') {
    mode = 'coklu_beceri';
    requiredWorkerIds.push(
      'worker-algi',
      'worker-dilbilgisi-morfoloji',
      'worker-kavram',
      'worker-yurutme',
      'worker-dogrulama',
      'worker-sinama',
    );
    if (looksLikePython) {
      requiredWorkerIds.push(
        'worker-py-1-sozdizimi',
        'worker-py-3-algoritma',
        'worker-py-5-uretim',
      );
    }
    if (calcs.length > 0) requiredWorkerIds.push('worker-hesap');
  } else if (looksLikePython) {
    mode = 'python_muhendislik';
    requiredWorkerIds.push(
      'worker-py-1-sozdizimi',
      'worker-py-2-veri',
      'worker-py-3-algoritma',
      'worker-py-4-guvenlik',
      'worker-py-5-uretim',
    );
  } else if (looksLikeGrammar) {
    mode = 'dil_analiz';
    requiredWorkerIds.push('worker-dilbilgisi-morfoloji', 'worker-dilbilgisi-cumle', 'worker-dogrulama');
  } else if (calcs.length > 0 || /\b(hesapla|toplam|ortalama|kaç|oran)\b/i.test(input)) {
    mode = 'hesaplama_mantik';
    requiredWorkerIds.push('worker-algi', 'worker-hesap', 'worker-dogrulama');
  } else if (/\b(doğrula|çelişki|test|sına|kanıt|kontrol)\b/i.test(input)) {
    mode = 'dogrulama_denetim';
    requiredWorkerIds.push('worker-algi', 'worker-dogrulama', 'worker-sinama');
  } else {
    mode = 'ogrenme_harita';
    requiredWorkerIds.push('worker-algi', 'worker-kavram', 'worker-yurutme', 'worker-dogrulama', 'worker-sinama');
  }

  const pool = [...customAgents, ...CORE_MICRO_AGENTS];
  let selectedWorkers: MicroBrainAgent[];

  if (preferredWorkerIds && preferredWorkerIds.length > 0) {
    selectedWorkers = preferredWorkerIds
      .map((id) => pool.find((w) => w.id === id))
      .filter((w): w is MicroBrainAgent => Boolean(w));
    if (selectedWorkers.length === 0) selectedWorkers = [CORE_MICRO_AGENTS[0]];
  } else {
    const picked: MicroBrainAgent[] = [];
    // Give priority to user-crafted custom agents whose skills cover any target skill
    const neededSkills = new Set<MicroSkillId>();
    for (const wid of requiredWorkerIds) {
      const ref = CORE_MICRO_AGENTS.find((c) => c.id === wid);
      ref?.skills.forEach((s) => neededSkills.add(s));
    }
    for (const ca of customAgents) {
      if (ca.skills.some((s) => neededSkills.has(s))) {
        picked.push(ca);
      }
    }
    for (const wid of requiredWorkerIds) {
      const w = CORE_MICRO_AGENTS.find((c) => c.id === wid);
      if (w && !picked.some((p) => p.id === w.id)) {
        // Skip core worker only if custom agent shares the exact primary skill on simple tasks
        const customCoversPrimary =
          requestedMode !== 'python_5team' &&
          w.skills.length > 0 &&
          picked.some((p) => p.origin === 'ozel_uretim' && p.skills.includes(w.skills[0]));
        if (!customCoversPrimary) picked.push(w);
      }
    }
    selectedWorkers = picked;
  }

  // Run dedicated real engines when corresponding specialists are involved
  const runsGrammar =
    looksLikeGrammar ||
    selectedWorkers.some((w) => w.skills.includes('dil_az') || w.skills.includes('dil_cumle'));
  const runsPython =
    looksLikePython ||
    selectedWorkers.some((w) => w.skills.some((s) => s.startsWith('py_')));

  const grammarReport = runsGrammar ? analyzeTurkishGrammarAZ(input) : undefined;
  const pythonReport = runsPython ? runPythonCollaborativePipeline(input) : undefined;

  let workingState = prevState;
  const workOrders: WorkOrder[] = [];
  let recheckTriggered = false;
  const jobCounts = new Map<string, {outcome: string; passed: boolean}>();
  const handoffs: string[] = [];

  selectedWorkers.forEach((worker, idx) => {
    const prevWorker = idx > 0 ? selectedWorkers[idx - 1] : null;
    const isCollaborative =
      (worker.foremanId === 'foreman-python' && prevWorker?.foremanId === 'foreman-python') ||
      (worker.foremanId === 'foreman-dilbilgisi' && prevWorker?.foremanId === 'foreman-dilbilgisi') ||
      requestedMode === 'hard_multi';
    const handoffFrom = isCollaborative && prevWorker ? prevWorker.name : undefined;
    if (handoffFrom) {
      handoffs.push(`${handoffFrom} → ${worker.name}`);
    }

    const instruction = handoffFrom
      ? `İş Emri #${idx + 1}: ${handoffFrom} çıktısını devral ve ${worker.specialty} ile tamamla.`
      : `İş Emri #${idx + 1}: ${worker.specialty} becerinle girdiyi işle.`;

    const res = executeMicroWorker(worker, input, workingState, instruction, idx + 1, {
      grammar: grammarReport,
      python: pythonReport,
      handoffFrom,
    });
    workingState = res.state;
    workOrders.push(res.order);
    jobCounts.set(worker.id, {
      outcome: res.order.findings[0] || 'Tamamlandı',
      passed: res.order.confidence >= 75,
    });
  });

  // Foreman supervision rule: auto-dispatch Doğrulama if low confidence or conflict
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
        'Ek Denetim Emri: Usta Başı düşük güven veya çelişki şüphesi nedeniyle doğrulama istedi.',
        workOrders.length + 1,
        {grammar: grammarReport, python: pythonReport},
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

  const activeChiefs = Array.from(new Set(workOrders.map((w) => w.chiefName)));
  const activeForemen = Array.from(new Set(workOrders.map((w) => w.foremanName)));

  const foreman: ForemanPlan = {
    foremanName: activeForemen.join(' · ') || 'Saha Usta Başı',
    activeChiefs,
    activeForemen,
    workOrders,
    dispatchedWorkers: workOrders.length,
    recheckTriggered,
    consolidatedReport: `${activeChiefs.length} Şef Usta Başı ve ${activeForemen.length} Usta Başı koordinasyonunda ${workOrders.length} işçi çalıştı · ortalama güven %${avgConf}.`,
  };

  const minAcc = 70;
  const approved = avgConf >= minAcc;
  const systemHealthNote = `${conceptCount} kavram, ${prevState.edges.length} bağ, ${conflictCount} açık çelişki.`;
  const objective =
    preferredWorkerIds && preferredWorkerIds.length > 0
      ? `"${input.slice(0, 75)}" görevi seçilen ${selectedWorkers.length} özel uzman işçiye devredildi.`
      : `"${input.slice(0, 75)}" görevi 4 katmanlı hiyerarşiyle (${activeChiefs.length} Şef · ${activeForemen.length} Usta Başı · ${workOrders.length} İşçi) yürütüldü.`;

  const president: PresidentDirective = {
    commanderName: SUPREME_COMMANDER.name,
    objective,
    strategicPriority: mode === 'python_muhendislik' || requestedMode === 'hard_multi' ? 5 : 4,
    mode,
    minAcceptanceConfidence: minAcc,
    systemHealthNote,
    approvedByPresident: approved,
    verdictSummary: approved
      ? `Büyük Zihin Başkanı Onayı: Tüm raporlar %${avgConf} güvenle kabul edildi ve kalıcı yerel belleğe işlendi.`
      : `Başkan Revizyon Notu: Güven %${avgConf} sınırın altında; ek doğrulama önerildi.`,
  };

  const totalDurationMs = Math.max(1, Date.now() - startedAt);
  const report: HierarchyExecutionReport = {
    id: makeId('hrep'),
    timestamp: Date.now(),
    inputMaterial: input,
    requestedMode,
    zeroApiVerified: true,
    president,
    foreman,
    pyramid: {
      supremeCommanders: 1,
      chiefForemen: CHIEF_FOREMEN.length,
      fieldForemen: FIELD_FOREMEN.length,
      totalWorkers: CORE_MICRO_AGENTS.length + customAgents.length,
      dispatchedChiefs: activeChiefs,
      dispatchedForemen: activeForemen,
      handoffs,
    },
    grammarReport,
    pythonReport,
    totalDurationMs,
    overallConfidence: avgConf,
  };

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

  const now = Date.now();
  const nextState: KozaMemoryState = {
    ...workingState,
    agentRunHistory: [
      ...(workingState.agentRunHistory || []).slice(-75),
      {
        id: makeId('arun'),
        agent: 'ana_ajan',
        topic: input.slice(0, 80),
        action: `Başkomutan → 2 Şef → ${activeForemen.length} Usta Başı (${workOrders.length} işçi)`,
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
        summary: `4 katmanlı hiyerarşi "${input.slice(0, 60)}" işini ${workOrders.length} işçiye dağıttı (%${avgConf}).`,
        conceptIds: [],
        timestamp: now,
        resolved: approved,
      },
    ],
    updatedAt: now,
  };

  return {state: nextState, report, updatedCustomAgents};
}
