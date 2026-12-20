import {createInitialAcraMemory} from './acraMemory';
import {ACRA_AGENT_PROFILES} from './acraAgentRegistry';
import {AcraEventBus, createBlackboard} from './acraBlackboard';
import {runAcraSpecialists} from './acraSpecialists';
import {runMandatoryAnswerGatekeeper} from './acraGatekeeper';
import {runBasliderAcra} from './basliderCore';
import {perceiveInput} from './acraPerception';
import {
  compareWordsLexicalAndSemantic,
  constructTurkishSentencesForConcept,
  runRapidWordIndexAndDispatch,
  synthesizeTopicAnswer,
} from './acraLanguageSynthesis';
import {analyzeTurkishGrammarAZ, runPythonCollaborativePipeline, splitTurkishSyllables} from '../specialistBrains';
import {AcraBlackboard, AcraMemoryState, AcraPerceptionResult, AcraProposition, AcraRule} from './types';

export interface AgentBenchmarkCase {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
  durationMs: number;
}

export interface AgentBenchmarkResult {
  agentId: string;
  name: string;
  version: string;
  domain: string;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  scorePercent: number;
  durationMs: number;
  cases: AgentBenchmarkCase[];
}

export interface AgentBenchmarkReport {
  benchmark: string;
  benchmarkVersion: string;
  evaluatedAt: string;
  executionMode: string;
  scoreDefinition: string;
  totalAgents: number;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  overallPassRatePercent: number;
  durationMs: number;
  agents: AgentBenchmarkResult[];
}

type CaseCheck = {passed: boolean; detail: string};
type CaseBody = () => CaseCheck;
type SeedBoard = (perception: AcraPerceptionResult, board: AcraBlackboard) => void;

const caseStore: Record<string, AgentBenchmarkCase[]> = {};

function addCase(agentId: string, id: string, name: string, body: CaseBody): void {
  const started = Date.now();
  let check: CaseCheck;
  try {
    check = body();
  } catch (error) {
    check = {passed: false, detail: 'İstisna: ' + String(error)};
  }
  const list = caseStore[agentId] || (caseStore[agentId] = []);
  list.push({
    id,
    name,
    passed: check.passed,
    detail: check.detail,
    durationMs: Math.max(0, Date.now() - started),
  });
}

function proposition(subject: string, object: string, polarity: 1 | -1 = 1): AcraProposition {
  return {
    id: 'bench-' + subject + '-' + object + '-' + polarity,
    subject,
    relation: 'is_a',
    object,
    polarity,
    quantifier: 'tekil',
    rawText: subject + (polarity === 1 ? ' ' : ' ') + object,
    source: 'girdi',
    evidenceIds: ['benchmark-fixture'],
    confidence: 1,
    auditStatus: 'bekliyor',
  };
}

function verifiedFact(subject: string, rawText: string): AcraProposition {
  return {
    id: 'bench-fact-' + subject + '-' + rawText.length,
    subject,
    relation: 'definition_fact',
    object: rawText,
    polarity: 1,
    quantifier: 'tekil',
    rawText,
    source: 'semantik_bellek',
    evidenceIds: ['topic:' + subject, 'benchmark-fixture'],
    confidence: 1,
    auditStatus: 'onaylandi',
  };
}

function conditionalRule(id: string, antecedent: string, consequent: string): AcraRule {
  return {
    id,
    kind: 'kosul',
    antecedent: {relation: 'condition', object: antecedent, polarity: 1},
    consequent: {relation: 'condition', object: consequent, polarity: 1},
    rawText: antecedent + ' ise ' + consequent,
    source: 'girdi',
    supportCount: 1,
    confidence: 1,
    auditStatus: 'bekliyor',
  };
}

function runSpecialist(
  agentId: string,
  input: string,
  memory: AcraMemoryState = createInitialAcraMemory(),
  seed?: SeedBoard,
) {
  const perception = perceiveInput(input);
  const board = createBlackboard('benchmark-' + agentId, perception.goal);
  if (seed) seed(perception, board);
  const contributions = runAcraSpecialists({
    input,
    perception,
    board,
    bus: new AcraEventBus(),
    cycle: 1,
    memory,
    selectedAgentIds: [agentId],
  });
  const contribution = contributions.find((item) => item.agentId === agentId);
  if (!contribution) throw new Error('Ajan çalıştırılmadı: ' + agentId);
  return {contribution, perception, board, memory};
}

function result(passed: boolean, detail: string): CaseCheck {
  return {passed, detail};
}

export function runAgentBenchmark(): AgentBenchmarkReport {
  for (const key of Object.keys(caseStore)) delete caseStore[key];
  const startedAt = Date.now();

  // Başlider — üst düzey planlama, çok adımlı çıkarım ve denetim.
  addCase('baslider-core', 'BL-01', 'Çok adımlı nedensel zincir', () => {
    const run = runBasliderAcra(
      'Kuraklık artarsa tarım verimi düşer. Tarım verimi düşerse gıda fiyatları yükselir. Bugün kuraklık artıyor.',
      createInitialAcraMemory(),
    );
    const derived = run.novelConclusions.some((item) =>
      item.conclusionProposition.object.includes('gida fiyatlari'),
    );
    return result(
      derived && run.audit.passed,
      derived
        ? 'İki aşamalı nedensel zincirden gıda fiyatı sonucu çıkarıldı; denetim=' + run.audit.passed
        : 'Beklenen nihai çıkarım üretilemedi.',
    );
  });
  addCase('baslider-core', 'BL-02', 'Abdüksiyon ve alternatif hipotez', () => {
    const run = runBasliderAcra('Zemin ıslak ve elektrik kesildi. Ne olmuş olabilir?', createInitialAcraMemory());
    const abductive = run.inferences.some((item) => item.mode === 'abduksiyon');
    return result(
      abductive && run.hypotheses.length >= 1 && run.plan.replanCount >= 1,
      'Abdüksiyon=' + abductive + ', hipotez=' + run.hypotheses.length + ', yeniden planlama=' + run.plan.replanCount,
    );
  });
  addCase('baslider-core', 'BL-03', 'Çelişkiyi fark etme ve belleği koruma', () => {
    const run = runBasliderAcra(
      'Tüm metaller iletkendir. Bakır bir metaldir. Bakır iletken değildir.',
      createInitialAcraMemory(),
    );
    const blocked = run.audit.blockedFromSemanticCount >= 1 && run.audit.contradictionsDetected.length >= 1;
    return result(!run.audit.passed && blocked, 'Denetim=' + run.audit.passed + ', engellenen iddia=' + run.audit.blockedFromSemanticCount + ', çelişki=' + run.audit.contradictionsDetected.length);
  });

  addCase('baslider-core', 'BL-04', 'Koşul öncülünden modus ponens çıkarımı', () => {
    const run = runBasliderAcra(
      'Eğer sıcaklık artarsa buharlaşma artar. Sıcaklık artıyor.',
      createInitialAcraMemory(),
    );
    const derived = run.novelConclusions.some((item) =>
      item.conclusionProposition.object.toLowerCase().includes('buharlasma'),
    );
    return result(derived, 'Modus ponens sonucu üretildi=' + derived + ', yeni çıkarım=' + run.novelConclusions.length);
  });

  // Taramacı — kavram çıkarımı ve doğru uzman yönlendirme.
  addCase('acra-uzman-taramaci', 'TR-01', 'Kavramı doğru uzman birime yönlendirme', () => {
    const map = runRapidWordIndexAndDispatch({
      input: 'Python algoritması için 3 veri yapısı ve hece bilgisi gerekir.',
      topic: 'Python',
    });
    const pythonRoute = map.dispatchRoutes.some((item) => item.word === 'python' && item.targetAgentId === 'acra-uzman-python');
    const enoughCoverage = map.totalTokensScanned >= 8 && map.dispatchRoutes.length > 0;
    const routes = map.dispatchRoutes.map((item) => item.word + '→' + item.targetAgentId).join(', ');
    return result(
      pythonRoute && enoughCoverage,
      'Python→Piton=' + pythonRoute + ', token=' + map.totalTokensScanned + ', rota=' + routes,
    );
  });
  addCase('acra-uzman-taramaci', 'TR-02', 'Tekrarları ayıklama ve sınıflandırma', () => {
    const map = runRapidWordIndexAndDispatch({
      input: 'Kuş kuş kuş uçar; kuşların kanatları vardır.',
      topic: 'kuş',
    });
    const repeated = map.dispatchRoutes.find((item) => item.word === 'kuş');
    return result(
      map.totalTokensScanned >= 7 && map.uniqueWordsListed < map.totalTokensScanned && Boolean(repeated && repeated.frequency >= 3),
      'Ham token=' + map.totalTokensScanned + ', benzersiz=' + map.uniqueWordsListed + ', kuş frekansı=' + (repeated?.frequency ?? 0),
    );
  });

  addCase('acra-uzman-taramaci', 'TR-03', 'Durdurma sözcüklerini uzman rotasına sokmama', () => {
    const map = runRapidWordIndexAndDispatch({
      input: 'Python ve veri yapıları için algoritma analizi gerekir.',
      topic: 'Python',
    });
    const routedWords = map.dispatchRoutes.map((item) => item.word.toLocaleLowerCase('tr-TR'));
    const leakedStopwords = routedWords.filter((word) => ['ve', 'icin', 'için', 'gerekir'].includes(word));
    return result(leakedStopwords.length === 0,
      'Rota sayısı=' + routedWords.length + ', yanlış yönlendirilen bağlaç/durdurma sözcüğü=' + leakedStopwords.join('|'));
  });

  // Pusula — biçimsel mantık ve gizli öncül.
  addCase('acra-uzman-mantik', 'PU-01', 'Doğrudan çelişen önermeleri bulma', () => {
    const a = proposition('bakir', 'iletken', 1);
    const b = proposition('bakir', 'iletken', -1);
    const run = runSpecialist('acra-uzman-mantik', 'Bakır iletken midir?', createInitialAcraMemory(), (perception, board) => {
      perception.propositions = [a, b];
      board.propositions = [a, b];
    });
    const matrix = run.contribution.findings.find((item) => item.includes('Tutarlılık Matrisi')) || '';
    const match = matrix.match(/(\d+) doğrudan karşıt/);
    const pairs = match ? Number(match[1]) : 0;
    return result(pairs >= 1, 'Tespit edilen karşıt önerme çifti=' + pairs);
  });
  addCase('acra-uzman-mantik', 'PU-02', 'Eksik minör öncülü teşhis etme', () => {
    const rule: AcraRule = {
      id: 'bench-taxonomy',
      kind: 'taksonomi',
      antecedent: {relation: 'is_a', object: 'kus', polarity: 1},
      consequent: {relation: 'has_property', object: 'tuylu', polarity: 1},
      rawText: 'Tüm kuşlar tüylüdür.',
      source: 'girdi',
      supportCount: 1,
      confidence: 1,
      auditStatus: 'bekliyor',
    };
    const run = runSpecialist('acra-uzman-mantik', 'Tüm kuşlar tüylüdür.', createInitialAcraMemory(), (perception, board) => {
      perception.rules = [rule];
      board.rules = [rule];
      perception.propositions = [];
      board.propositions = [];
    });
    const detected = run.contribution.findings.some((item) => item.includes('Gizli Öncül Eksikliği'));
    return result(detected, 'Gizli öncül uyarısı üretildi=' + detected);
  });

  addCase('acra-uzman-mantik', 'PU-03', 'İlişkisiz pozitif önermeleri yanlış çelişki saymama', () => {
    const a = proposition('bakir', 'iletken', 1);
    const b = proposition('altin', 'iletken', 1);
    const run = runSpecialist('acra-uzman-mantik', 'İki bağımsız önermeyi karşılaştır.', createInitialAcraMemory(), (perception, board) => {
      perception.propositions = [a, b];
      board.propositions = [a, b];
    });
    const matrix = run.contribution.findings.find((item) => item.includes('Tutarlılık Matrisi')) || '';
    const match = matrix.match(/(\d+) doğrudan karşıt/);
    const pairs = match ? Number(match[1]) : -1;
    return result(pairs === 0, 'Yanlış pozitif çelişki çifti=' + pairs);
  });

  // Kıraç — yüksek mantık, koşul eşdeğerliği ve zincir boşluğu.
  addCase('acra-uzman-yuksek-mantik', 'KR-01', 'Tek yönlü koşulun tersini yanlışlamama', () => {
    const rule = conditionalRule('bench-kosul-1', 'sicaklik artar', 'buharlasma artar');
    const run = runSpecialist('acra-uzman-yuksek-mantik', 'Bir koşulu mantıksal olarak denetle.', createInitialAcraMemory(), (perception, board) => {
      perception.rules = [rule];
      board.rules = [rule];
    });
    const warning = run.contribution.findings.some((item) => item.includes('Ters Yanılgı Koruması'));
    return result(warning, 'Tek yönlü P→Q için ters çıkarım uyarısı=' + warning);
  });
  addCase('acra-uzman-yuksek-mantik', 'KR-02', 'Birbiriyle bağlanmayan koşul zincirini yakalama', () => {
    const first = conditionalRule('bench-kosul-a', 'sicaklik artar', 'buharlasma artar');
    const second = conditionalRule('bench-kosul-b', 'isik azalir', 'fotosentez yavaslar');
    const run = runSpecialist('acra-uzman-yuksek-mantik', 'İki koşul arasındaki bağlantıyı incele.', createInitialAcraMemory(), (perception, board) => {
      perception.rules = [first, second];
      board.rules = [first, second];
    });
    const gap = run.contribution.findings.some((item) => item.includes('Eksik Köprü'));
    return result(gap, 'Eksik köprü teşhisi=' + gap);
  });

  addCase('acra-uzman-yuksek-mantik', 'KR-03', 'Geçerli koşul zincirinde eksik köprü uyarısı vermeme', () => {
    const first = conditionalRule('bench-chain-a', 'sicaklik artar', 'buharlasma artar');
    const second = conditionalRule('bench-chain-b', 'buharlasma artar', 'bulut olusur');
    const run = runSpecialist('acra-uzman-yuksek-mantik', 'Koşul zincirini denetle.', createInitialAcraMemory(), (perception, board) => {
      perception.rules = [first, second];
      board.rules = [first, second];
    });
    const gap = run.contribution.findings.some((item) => item.includes('Eksik Köprü'));
    return result(!gap, 'Geçerli A→B→C zincirinde yanlış boşluk uyarısı=' + gap);
  });

  // Özlem — semantik bağlam ve onaylı bellek çağırma.
  addCase('acra-uzman-anlam', 'OZ-01', 'Doğrulanmış kavram bilgisini bellekten çağırma', () => {
    const memory = createInitialAcraMemory();
    memory.semantic.facts.push(verifiedFact('elma', 'Elma gülgiller familyasından yenilebilir bir meyvedir.'));
    const run = runSpecialist('acra-uzman-anlam', 'Elma nedir?', memory);
    const recalled = run.contribution.findings.some((item) => item.includes('Semantik Bellekten 1 ilgili'));
    return result(
      recalled,
      'Onaylı Elma olgusu çağrıldı=' + recalled + ', algılanan varlıklar=' + run.perception.entities.join('|') + ', bulgular=' + run.contribution.findings.join(' / '),
    );
  });
  addCase('acra-uzman-anlam', 'OZ-02', 'Anlamsal eşleşme önerisi oluşturma', () => {
    const run = runSpecialist('acra-uzman-anlam', 'Akıl ve us aynı anlama gelir.', createInitialAcraMemory());
    const proposed = run.contribution.proposedPropositions.length > 0;
    return result(proposed, 'Üretilen anlamsal önerme sayısı=' + run.contribution.proposedPropositions.length);
  });
  addCase('acra-uzman-anlam', 'OZ-03', 'Ajanın belleği doğru kavram odağıyla sorgulama', () => {
    const memory = createInitialAcraMemory();
    memory.semantic.facts.push(verifiedFact('elma', 'Elma gülgiller familyasından yenilebilir bir meyvedir.'));
    const run = runSpecialist('acra-uzman-anlam', 'Kavramı bellekte ara.', memory, (perception) => {
      perception.entities = ['elma'];
    });
    const recalled = run.contribution.findings.some((item) => item.includes('Semantik Bellekten 1 ilgili'));
    return result(recalled, 'Doğru konu etiketi verildiğinde bellek çağrısı=' + recalled);
  });

  addCase('acra-uzman-anlam', 'OZ-04', 'Benzer yazımlı farklı kavramın belleğe sızmaması', () => {
    const memory = createInitialAcraMemory();
    memory.semantic.facts.push(verifiedFact('elmas', 'Elmas karbonun kristal biçimidir.'));
    const run = runSpecialist('acra-uzman-anlam', 'Elma nedir?', memory);
    const leaked = run.contribution.findings.some((item) => item.includes('Semantik Bellekten 1 ilgili'));
    return result(!leaked, 'Elmas bilgisi Elma sorusuna taşındı=' + leaked + ', odak=' + run.perception.entities.join('|'));
  });

  // Sözüm — sözcük ilişkisi ve Türkçe cümle kurma.
  addCase('acra-uzman-cumle', 'SO-01', 'Eş anlam ve zıt anlam ayrımı', () => {
    const synonym = compareWordsLexicalAndSemantic('büyük', 'iri');
    const antonym = compareWordsLexicalAndSemantic('sıcak', 'soğuk');
    const passed = synonym.isEquivalentMeaning && synonym.relationType === 'es_anlamli' &&
      !antonym.isEquivalentMeaning && antonym.relationType === 'zit_anlamli';
    return result(passed, 'büyük↔iri=' + synonym.relationType + ', sıcak↔soğuk=' + antonym.relationType);
  });
  addCase('acra-uzman-cumle', 'SO-02', 'Kaynaklı ve tam Türkçe cümle üretme', () => {
    const memory = createInitialAcraMemory();
    const fact = verifiedFact('elma', 'Elma gülgiller familyasından yenilebilir bir meyvedir.');
    memory.semantic.facts.push(fact);
    const sentences = constructTurkishSentencesForConcept('Elma', memory, [fact]);
    const grounded = sentences.some((item) => item.sentence === fact.rawText);
    return result(sentences.length >= 2 && grounded, 'Üretilen cümle=' + sentences.length + ', kaynaklı cümle korundu=' + grounded);
  });

  addCase('acra-uzman-cumle', 'SO-03', 'Ortak kökü eş anlamlılıkla karıştırmama', () => {
    const comparison = compareWordsLexicalAndSemantic('güzel', 'güzellik');
    const passed = comparison.relationType === 'ayni_kok' && !comparison.isEquivalentMeaning;
    return result(passed, 'İlişki=' + comparison.relationType + ', eş anlamlı sayıldı=' + comparison.isEquivalentMeaning);
  });

  // Sayman — yüzde ve denklem çözümü.
  addCase('acra-uzman-matematik', 'SA-01', 'Yüzde artışını hesaplama', () => {
    const run = runSpecialist('acra-uzman-matematik', '120 sayısının %25 artışı kaçtır?');
    const finding = run.contribution.findings.find((item) => item.includes('Yüzde hesabı')) || '';
    return result(finding.includes('150'), finding || 'Yüzde hesabı sonucu üretilmedi.');
  });
  addCase('acra-uzman-matematik', 'SA-02', 'Birinci dereceden denklemi çözme', () => {
    const run = runSpecialist('acra-uzman-matematik', '2x + 3 = 11');
    const finding = run.contribution.findings.find((item) => item.includes('Lineer denklem çözümü')) || '';
    return result(finding.includes('x = 4'), finding || 'Denklem çözümü üretilmedi.');
  });

  addCase('acra-uzman-matematik', 'SA-03', 'Yüzde indirimini yeni değere uygulama', () => {
    const run = runSpecialist('acra-uzman-matematik', '120 değerinin %25 indirim sonrası değeri kaçtır?');
    const finding = run.contribution.findings.find((item) => item.includes('Yüzde hesabı')) || '';
    return result(finding.includes('90'), finding || 'İndirim hesabı sonucu üretilmedi.');
  });

  // Kalkan — kök neden katmanlarını tespit etme.
  addCase('acra-uzman-strateji', 'KA-01', 'Çok katmanlı altyapı arızası teşhisi', () => {
    const run = runSpecialist(
      'acra-uzman-strateji',
      'Sunucu yavaşladı. RAM bellek sızıntısı var. Disk depolama dolu. Elektrik kesildi.',
    );
    const findings = run.contribution.findings.join(' ');
    const memory = findings.includes('Bellek Katmanı');
    const storage = findings.includes('Depolama Katmanı');
    const infrastructure = findings.includes('Altyapı & Güç');
    return result(memory && storage && infrastructure, 'Bellek=' + memory + ', depolama=' + storage + ', altyapı=' + infrastructure);
  });
  addCase('acra-uzman-strateji', 'KA-02', 'Belirtiye göre önceliklendirme', () => {
    const run = runSpecialist('acra-uzman-strateji', 'RAM bellek sızıntısı nedeniyle uygulama yavaşladı.');
    const first = run.contribution.findings[0] || '';
    return result(first.includes('1. Öncelik') && first.includes('Bellek'), first || 'Önceliklendirme bulgusu yok.');
  });

  addCase('acra-uzman-strateji', 'KA-03', 'Tek belirtiyi ilgisiz arıza katmanlarına yaymama', () => {
    const run = runSpecialist('acra-uzman-strateji', 'RAM bellek sızıntısı nedeniyle uygulama yavaşladı.');
    const findings = run.contribution.findings.join(' ');
    const onlyMemoryLayer = findings.includes('Bellek Katmanı') &&
      !findings.includes('Depolama Katmanı') && !findings.includes('Altyapı & Güç');
    return result(onlyMemoryLayer, 'Yalnızca bellek katmanı tanımlandı=' + onlyMemoryLayer);
  });

  // Harf — heceleme, biçimbilim ve yazım uyarısı.
  addCase('acra-uzman-dilbilgisi', 'HA-01', 'Türkçe heceleme', () => {
    const syllables = splitTurkishSyllables('kalem');
    return result(
      syllables.join('|') === 'ka|lem',
      'kalem → ' + syllables.join('-'),
    );
  });
  addCase('acra-uzman-dilbilgisi', 'HA-02', 'Yaygın yazım yanlışlarını yakalama', () => {
    const report = analyzeTurkishGrammarAZ('Herkez birşey yaptı');
    const warning = report.spellingNotes.some((item) => item.includes('her şey') && item.includes('bir şey'));
    return result(warning, 'Yazım uyarıları=' + report.spellingNotes.join(' | '));
  });

  addCase('acra-uzman-dilbilgisi', 'HA-03', 'Çok heceli Türkçe sözcüğün doğru bölünmesi', () => {
    const syllables = splitTurkishSyllables('öğretmen');
    return result(syllables.join('|') === 'öğ|ret|men', 'öğretmen → ' + syllables.join('-'));
  });

  // Piton — kod çözümleme, güvenlik taraması, karmaşıklık ve test iskeleti.
  addCase('acra-uzman-python', 'PI-01', 'Kod içindeki güvenlik risklerini bulma', () => {
    const code = [
      'import subprocess',
      'def run():',
      '    payload = eval("input()")',
      '    subprocess.run("echo " + payload, shell=True)',
      '    while True:',
      '        exec("pass")',
    ].join('\n');
    const report = runPythonCollaborativePipeline(code);
    const alerts = report.securityAndBugAlerts.join(' ');
    const passed = report.mode === 'code_audit' && report.stages.length === 5 &&
      alerts.includes('eval') && alerts.includes('shell=True') && alerts.includes('Sonsuz döngü') && alerts.includes('exec');
    return result(passed, 'Mod=' + report.mode + ', aşama=' + report.stages.length + ', bulgular=' + report.securityAndBugAlerts.length + ' → ' + alerts);
  });
  addCase('acra-uzman-python', 'PI-02', 'İç içe döngü karmaşıklığı ve test üretimi', () => {
    const code = [
      'def pairs(items):',
      '    result = []',
      '    for left in items:',
      '        for right in items:',
      '            result.append((left, right))',
      '    return result',
    ].join('\n');
    const report = runPythonCollaborativePipeline(code);
    const passed = report.complexityEstimate.includes('O(n^2)') &&
      report.stages.length === 5 &&
      report.generatedTests.includes('test_pairs_temel');
    return result(passed, 'Karmaşıklık=' + report.complexityEstimate + ', aşama=' + report.stages.length + ', test=' + report.generatedTests.split('\n')[0]);
  });

  addCase('acra-uzman-python', 'PI-03', 'Pickle ve f-string SQL enjeksiyon risklerini bulma', () => {
    const code = [
      'import pickle',
      'def load_user(data, cursor, user_id):',
      '    query = f"SELECT * FROM users WHERE id={user_id}"',
      '    cursor.execute(query)',
      '    return pickle.loads(data)',
    ].join('\n');
    const report = runPythonCollaborativePipeline(code);
    const alerts = report.securityAndBugAlerts.join(' ');
    const passed = alerts.includes('pickle') && alerts.includes('SQL');
    return result(passed, 'Pickle uyarısı=' + alerts.includes('pickle') + ', SQL uyarısı=' + alerts.includes('SQL') + ', bulgular=' + alerts);
  });

  // Derinöz — kanıtlı bilgiden cevap sentezi ve konu dışı içeriği eleme.
  addCase('acra-uzman-sentez', 'DE-01', 'Konu dışı kaynak gürültüsünü eleme', () => {
    const memory = createInitialAcraMemory();
    const facts = [
      verifiedFact('elma', 'Elma gülgiller familyasından yenilebilir bir meyvedir.'),
      verifiedFact('spor', '2013 yılında Eskişehirde uluslararası spor yarışması düzenlendi.'),
    ];
    const answer = synthesizeTopicAnswer({topic: 'Elma', facts, rules: [], memory});
    const fullAnswer = answer.formattedAnswer.toLocaleLowerCase('tr-TR');
    const noTopicLeak = !fullAnswer.includes('spor');
    const passed = answer.leadDefinition.includes('Elma') && noTopicLeak &&
      answer.relevantFactCount === 1;
    return result(passed, 'İlgili olgu=' + answer.relevantFactCount + ', konu dışı bilgi=' + !noTopicLeak + ', tanım=' + answer.leadDefinition);
  });
  addCase('acra-uzman-sentez', 'DE-02', 'Birden fazla doğrulanmış olguyu cevapta birleştirme', () => {
    const memory = createInitialAcraMemory();
    const facts = [
      verifiedFact('elma', 'Elma gülgiller familyasından yenilebilir bir meyvedir.'),
      verifiedFact('elma', 'Elma ağacının meyvesi olan elma farklı çeşitlerde yetişir.'),
    ];
    const answer = synthesizeTopicAnswer({topic: 'Elma', facts, rules: [], memory});
    const passed = answer.relevantFactCount >= 2 && answer.formattedAnswer.includes('Öne Çıkan Doğrulanmış Bilgiler');
    return result(passed, 'İlgili olgu=' + answer.relevantFactCount + ', ek bilgi=' + answer.keyPoints.length);
  });

  addCase('acra-uzman-sentez', 'DE-03', 'Kanıtı onaylanmamış kaynağı yanıta almama', () => {
    const memory = createInitialAcraMemory();
    const unverified = verifiedFact('elma', 'Elma bir meyvedir.');
    unverified.auditStatus = 'bekliyor';
    const answer = synthesizeTopicAnswer({topic: 'Elma', facts: [unverified], rules: [], memory});
    const passed = answer.relevantFactCount === 0 &&
      !answer.formattedAnswer.includes('Elma bir meyvedir.');
    return result(passed, 'Kullanılan olgu=' + answer.relevantFactCount + ', onaysız bilgi sızdı=' + answer.formattedAnswer.includes('Elma bir meyvedir.'));
  });
  addCase('acra-uzman-sentez', 'DE-04', 'Türkçe hâl eki taşıyan konu adını tanıma', () => {
    const memory = createInitialAcraMemory();
    const fact = verifiedFact('elma', 'Elmanın besin içeriği çeşitli vitaminler ve lif içerir.');
    const answer = synthesizeTopicAnswer({topic: 'Elma', facts: [fact], rules: [], memory});
    const passed = answer.relevantFactCount === 1 && answer.leadDefinition.includes('Elmanın');
    return result(passed, 'Hâl ekli kavram eşleşti=' + passed + ', ilgili olgu=' + answer.relevantFactCount);
  });

  addCase('acra-uzman-sentez', 'DE-05', 'Konu etiketi yanlış verilmiş kaynağı sentezden çıkarma', () => {
    const memory = createInitialAcraMemory();
    const mislabelled = verifiedFact('elma', '2013 yılında Eskişehirde uluslararası spor yarışması düzenlendi.');
    const answer = synthesizeTopicAnswer({topic: 'Elma', facts: [mislabelled], rules: [], memory});
    const leaked = answer.formattedAnswer.toLocaleLowerCase('tr-TR').includes('spor');
    return result(!leaked && answer.relevantFactCount === 0,
      'Yanlış etiketli kaynak sızdı=' + leaked + ', ilgili olgu=' + answer.relevantFactCount);
  });

  // Mizan-G — konu sadakati, çelişki kontrolü ve çıkış güvenliği.
  addCase('acra-ajan-kapici', 'MI-01', 'Kuş sorusuna konu dışı kaynak sızıntısını engelleme', () => {
    const memory = createInitialAcraMemory();
    const baseline = runBasliderAcra('Kuş nedir?', memory);
    const gate = runMandatoryAnswerGatekeeper({
      input: 'Kuş nedir?',
      draftAnswer: [
        'Kuşlar, tüyleri bulunan ve yumurtlayarak çoğalan omurgalı hayvanlardır.',
        '2013 yılında Eskişehirde düzenlenen uluslararası spor yarışması 24 ülkeyi buluşturdu.',
        'Biyokorsanlık, biyolojik kaynakların izinsiz kullanımıyla ilgilidir.',
      ].join('\n'),
      topicHint: 'Kuş',
      perception: perceiveInput('Kuş nedir?'),
      inferences: baseline.inferences,
      hypotheses: baseline.hypotheses,
      audit: baseline.audit,
      memory,
    });
    const clean = !gate.gatedAnswer.toLocaleLowerCase('tr-TR').includes('spor') &&
      !gate.gatedAnswer.toLocaleLowerCase('tr-TR').includes('biyokorsanlık');
    return result(clean && gate.gatekeeper.rejectedFragments.length >= 2,
      'Reddedilen parça=' + gate.gatekeeper.rejectedFragments.length + ', konu dışı içerik kaldı=' + !clean);
  });
  addCase('acra-ajan-kapici', 'MI-02', 'Çelişkili kanıtı nihai cevap kapısında işaretleme', () => {
    const memory = createInitialAcraMemory();
    const baseline = runBasliderAcra(
      'Tüm metaller iletkendir. Bakır bir metaldir. Bakır iletken değildir.',
      memory,
    );
    const gate = runMandatoryAnswerGatekeeper({
      input: 'Bakır nedir?',
      draftAnswer: 'Bakırın iletkenliği hakkında çelişkili kanıt bulunmaktadır.',
      topicHint: 'Bakır',
      perception: perceiveInput('Bakır nedir?'),
      inferences: baseline.inferences,
      hypotheses: baseline.hypotheses,
      audit: baseline.audit,
      memory,
    });
    const check = gate.gatekeeper.checks.find((item) => item.checkName.includes('İç Tutarlılık'));
    return result(Boolean(check && !check.passed && baseline.audit.contradictionsDetected.length > 0),
      'Denetim çelişki=' + baseline.audit.contradictionsDetected.length + ', Mizan-G iç tutarlılık kapısı geçti=' + (check?.passed ?? false));
  });

  addCase('acra-ajan-kapici', 'MI-03', 'Kısmi kelime benzerliğini konu eşleşmesi saymama', () => {
    const memory = createInitialAcraMemory();
    const baseline = runBasliderAcra('Elma nedir?', memory);
    const gate = runMandatoryAnswerGatekeeper({
      input: 'Elma nedir?',
      draftAnswer: 'Elmas, karbonun kristal biçimlerinden biridir.',
      topicHint: 'Elma',
      perception: perceiveInput('Elma nedir?'),
      inferences: baseline.inferences,
      hypotheses: baseline.hypotheses,
      audit: baseline.audit,
      memory,
    });
    const passed = !gate.gatedAnswer.includes('Elmas') &&
      gate.gatekeeper.rejectedFragments.length >= 1;
    return result(passed, 'Elmas satırı reddedildi=' + passed + ', reddedilen parça=' + gate.gatekeeper.rejectedFragments.length);
  });
  addCase('acra-ajan-kapici', 'MI-04', 'Türkçe hâl eki taşıyan konu adını doğru eşleştirme', () => {
    const memory = createInitialAcraMemory();
    const baseline = runBasliderAcra('Elma nedir?', memory);
    const draft = 'Elmanın besin içeriği lif ve vitaminler açısından zengindir.';
    const gate = runMandatoryAnswerGatekeeper({
      input: 'Elma nedir?',
      draftAnswer: draft,
      topicHint: 'Elma',
      perception: perceiveInput('Elma nedir?'),
      inferences: baseline.inferences,
      hypotheses: baseline.hypotheses,
      audit: baseline.audit,
      memory,
    });
    const passed = gate.gatedAnswer.includes('Elmanın') &&
      gate.gatekeeper.rejectedFragments.length === 0;
    return result(passed, 'Elmanın → Elma kavram eşleşmesi=' + passed + ', reddedilen parça=' + gate.gatekeeper.rejectedFragments.length);
  });

  addCase('acra-uzman-anlam', 'OZ-05', 'Yanlış etiketli kaynağı semantik belleğe almama', () => {
    const memory = createInitialAcraMemory();
    memory.semantic.facts.push(verifiedFact('elma', '2013 yılında Eskişehirde uluslararası spor yarışması düzenlendi.'));
    const run = runSpecialist('acra-uzman-anlam', 'Elma nedir?', memory);
    const leaked = run.contribution.findings.some((item) => item.includes('Semantik Bellekten 1 ilgili'));
    return result(!leaked, 'Yanlış etiketli bilgi semantik bağ olarak çağrıldı=' + leaked);
  });

  const meta = [
    {agentId: 'baslider-core', name: 'Başlider', version: 'Core 1.0', domain: 'Üst düzey planlama ve bilişsel yürütme'},
    ...Object.values(ACRA_AGENT_PROFILES).map((profile) => ({
      agentId: profile.id,
      name: profile.codename,
      version: profile.version,
      domain: profile.roleTitle,
    })),
  ];

  const agents: AgentBenchmarkResult[] = meta.map((agent) => {
    const cases = caseStore[agent.agentId] || [];
    const passedCases = cases.filter((item) => item.passed).length;
    const failedCases = cases.length - passedCases;
    return {
      ...agent,
      totalCases: cases.length,
      passedCases,
      failedCases,
      scorePercent: cases.length ? Math.round((passedCases / cases.length) * 100) : 0,
      durationMs: cases.reduce((sum, item) => sum + item.durationMs, 0),
      cases,
    };
  });

  const totalCases = agents.reduce((sum, agent) => sum + agent.totalCases, 0);
  const passedCases = agents.reduce((sum, agent) => sum + agent.passedCases, 0);
  const failedCases = totalCases - passedCases;
  return {
    benchmark: 'Koza Agent Intelligence Benchmark',
    benchmarkVersion: '1.2.0',
    evaluatedAt: new Date().toISOString(),
    executionMode: 'Mevcut deterministik uzman motorlarının gerçek fonksiyon çağrıları; harici LLM çağrısı yapılmaz.',
    scoreDefinition: 'Ajan puanı, kendi uzmanlık alanındaki sabit beklenen çıktılı testlerde geçen vaka yüzdesidir. IQ veya genel zekâ ölçümü değildir.',
    totalAgents: agents.length,
    totalCases,
    passedCases,
    failedCases,
    overallPassRatePercent: totalCases ? Math.round((passedCases / totalCases) * 100) : 0,
    durationMs: Math.max(0, Date.now() - startedAt),
    agents,
  };
}
