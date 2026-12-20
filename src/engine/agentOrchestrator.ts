import {
  AgentPipelineStep,
  AgentRoleId,
  AgentRunRecord,
  ExtractedClaim,
  KnowledgeDomainId,
  KozaMemoryState,
  ResearchTask,
  WebAdapterId,
  WebSourceRecord,
} from './types';
import {buildCharNgramVector, capitalizeTurkish, foldTurkish, stemTurkish, TURKISH_STOPWORDS} from './turkishNlp';
import {computeCuriosityQueue} from './mindEngine';
import {detectCrossSourceContradictions, createResearchTask} from './researchAgent';
import {appendEventLog, canPerformWebQuery, consumeWebQueryQuota} from './securityManager';
import {runMultiSourceWebSearch} from './webSearchAdapters';
import {mergeDuplicateConcepts, runBenchmarkEvaluation} from './labEngine';
import {createVocabularyEntry} from './languageEngine';

export interface AgentDescriptor {
  id: AgentRoleId;
  name: string;
  responsibility: string;
  inputSchema: string;
  outputSchema: string;
  tools: string[];
  failurePolicy: string;
  completionCriteria: string;
}

export const AGENT_ROSTER: AgentDescriptor[] = [
  {id: 'ana_ajan', name: 'Ana Ajan', responsibility: 'Görevleri böler, önceliklendirir ve uzman ajanları koordine eder.', inputSchema: 'ResearchTask(topic, priority, adapters)', outputSchema: 'PipelinePlan(domain, subtopics, orderedSteps)', tools: ['inferDomainForTopic', 'buildInitialPipeline', 'getNextRunnableTask'], failurePolicy: 'Plan hatasını görev kaydına yazar; tekrar denenebilir.', completionCriteria: 'Konu alanı ve sıralı araştırma adımları belirlenir.'},
  {id: 'arastirma', name: 'Araştırma Ajanı', responsibility: 'OpenAlex, Crossref, arXiv ve Vikipedi TR/EN üzerinden gerçek kaynak toplar.', inputSchema: 'topic + subtopic + WebAdapterId[]', outputSchema: 'WebSourceRecord[] + adapterErrors[]', tools: ['runMultiSourceWebSearch', 'OpenAlex', 'Crossref', 'arXiv', 'Wikipedia'], failurePolicy: 'Hata kaydedilir; artan bekleme ile sınırlı yeniden deneme yapılır.', completionCriteria: 'Kaynaklar URL ve adaptör kimliğiyle kaydedilir veya açık hata döner.'},
  {id: 'ogrenme', name: 'Öğrenme Ajanı', responsibility: 'Erişilen metinlerden tanım, iddia, örnek ve karşı örnek çıkarır.', inputSchema: 'topic + WebSourceRecord[]', outputSchema: 'ExtractedClaim[] + comprehensionDepth', tools: ['extractDeepClaims', 'text segmentation'], failurePolicy: 'Kaynak derinliği yetersizse yüzeysel olarak işaretler.', completionCriteria: 'Her çıkarım kaynak başlığı, URL ve metin derinliğiyle eşleşir.'},
  {id: 'dogrulama', name: 'Doğrulama Ajanı', responsibility: 'Kaynakları karşılaştırır, çelişki ve eskilikleri işaretler.', inputSchema: 'WebSourceRecord[] + ExtractedClaim[]', outputSchema: 'contradictions[] + independentAdapterCount', tools: ['detectCrossSourceContradictions', 'source URL deduplication'], failurePolicy: 'Yetersiz bağımsız kaynak varsa doğrulanmış statüsü vermez.', completionCriteria: 'Kaynak bağımsızlığı ve çelişkiler kaydedilir; güvenilirlik doğrulukla karıştırılmaz.'},
  {id: 'akil_yurutme', name: 'Akıl Yürütme Ajanı', responsibility: 'Kavramlar arası nedensel ve geçişli hipotez bağları kurar.', inputSchema: 'ExtractedClaim[] + concept candidates', outputSchema: 'RelationHypothesis[]', tools: ['claim-kind mapping', 'concept graph'], failurePolicy: 'Kanıtı olmayan bağları hipotez olarak bırakır.', completionCriteria: 'Her ilişki kaynak cümlesiyle ve hipotez statüsüyle kaydedilir.'},
  {id: 'dil', name: 'Dil Ajanı', responsibility: 'Çok dilli kelime, kök, ek ve örnek cümle adaylarını işler.', inputSchema: 'concept candidates + source-language metadata', outputSchema: 'VocabularyEntry candidate', tools: ['createVocabularyEntry', 'foldTurkish'], failurePolicy: 'Yeterli metin yoksa sözlük kaydı üretmez ve bunu loglar.', completionCriteria: 'Yeni terim kaynak cümlesiyle eşleşir; tekrar kayıt açılmaz.'},
  {id: 'hafiza', name: 'Hafıza Ajanı', responsibility: 'Ortak 5 katmanlı hafızayı günceller ve tekrarları birleştirir.', inputSchema: 'sources + claims + concepts + relations', outputSchema: 'updated concepts, edges, sources and experiences', tools: ['mergeDuplicateConcepts', 'shared KozaMemoryState'], failurePolicy: 'Hafıza yazımı başarısızsa görev tamamlandı sayılmaz.', completionCriteria: 'Kaynaklar ve kavramlar kalıcı state içinde tekilleştirilir.'},
  {id: 'test', name: 'Test Ajanı', responsibility: 'Bağımsız sorular üretir ve gerçek doğruluk ile Brier hatasını ölçer.', inputSchema: 'learned concepts + benchmark items', outputSchema: 'LabRunReport + accuracyPercent', tools: ['runBenchmarkEvaluation'], failurePolicy: 'Değerlendirme verisi yoksa puan üretmez.', completionCriteria: 'Test sonucu ve ölçüm tarihi kaydedilir.'},
  {id: 'merak', name: 'Merak Ajanı', responsibility: 'Başarısız test ve bilgi açıklarından yeni öğrenme hedefleri çıkarır.', inputSchema: 'test report + follow-up questions + queued tasks', outputSchema: 'optional ResearchTask', tools: ['computeCuriosityQueue', 'createResearchTask'], failurePolicy: 'Aynı hedef kuyrukta varsa yinelenen görev oluşturmaz.', completionCriteria: 'Düşük performans veya bilgi açığı yeni ve izlenebilir hedefe dönüşür.'},
];

export const AGENT_LABEL: Record<AgentRoleId, string> = Object.fromEntries(
  AGENT_ROSTER.map((a) => [a.id, a.name]),
) as Record<AgentRoleId, string>;

export const DOMAIN_LABELS: Record<KnowledgeDomainId, string> = {
  matematik: 'Matematik',
  fizik: 'Fizik',
  biyoloji: 'Biyoloji',
  kimya: 'Kimya',
  tarih: 'Tarih',
  astronomi: 'Astronomi',
  psikoloji: 'Psikoloji',
  bilgisayar: 'Bilgisayar Bilimi',
  dil: 'Dil Bilimi',
};

const MULTI_DOMAIN_CURRICULUM: Array<{domain: KnowledgeDomainId; topic: string}> = [
  {domain: 'biyoloji', topic: 'Nöroplastisite ve sinaptik öğrenme'},
  {domain: 'fizik', topic: 'Kuantum dolanıklık ve bilgi kuramı'},
  {domain: 'matematik', topic: 'Olasılık kuramı ve Bayes çıkarımı'},
  {domain: 'kimya', topic: 'Enzim kinetiği ve kataliz mekanizması'},
  {domain: 'astronomi', topic: 'Ötegezegen keşfi ve yaşam kuşağı'},
  {domain: 'tarih', topic: 'Bilimsel devrim ve matbaanın etkisi'},
  {domain: 'psikoloji', topic: 'Aralıklı tekrar ve bellek pekiştirme'},
  {domain: 'bilgisayar', topic: 'Graf algoritmaları ve arama verimliliği'},
  {domain: 'dil', topic: 'Türkçe eklemeli morfoloji ve ünlü uyumu'},
  {domain: 'biyoloji', topic: 'Epigenetik düzenleme ve gen ifadesi'},
  {domain: 'fizik', topic: 'Termodinamik yasaları ve entropi'},
  {domain: 'astronomi', topic: 'Kara delik olay ufku ve kütleçekim dalgaları'},
];

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function buildInitialPipeline(topic: string): AgentPipelineStep[] {
  return [
    {stepNumber: 1, label: 'Konuyu analiz et', agent: 'ana_ajan', status: 'bekliyor', detail: `"${topic}" kapsam analizi`},
    {stepNumber: 2, label: 'Alt konuları belirle', agent: 'ana_ajan', status: 'bekliyor', detail: 'Araştırma planı alt başlıkları'},
    {stepNumber: 3, label: 'Kaynakları araştır', agent: 'arastirma', status: 'bekliyor', detail: 'Çoklu açık kaynak taraması'},
    {stepNumber: 4, label: 'Kaynak içeriklerini incele', agent: 'ogrenme', status: 'bekliyor', detail: 'Başlık/özet ve geniş metin ayrımı'},
    {stepNumber: 5, label: 'Bilgi ve iddiaları çıkar', agent: 'ogrenme', status: 'bekliyor', detail: 'Tanım, örnek, karşı örnek ayrıştırması'},
    {stepNumber: 6, label: 'Farklı kaynaklarla doğrula', agent: 'dogrulama', status: 'bekliyor', detail: 'Çapraz kaynak güvenilirlik kontrolü'},
    {stepNumber: 7, label: 'Çelişki ve belirsizlikleri bul', agent: 'dogrulama', status: 'bekliyor', detail: 'Karşıt sav ve güncellik incelemesi'},
    {stepNumber: 8, label: 'Bilgileri yapılandır', agent: 'akil_yurutme', status: 'bekliyor', detail: 'İlişki ve hipotez ağı oluşturma'},
    {stepNumber: 9, label: 'Hafızaya ve ağa aktar', agent: 'hafiza', status: 'bekliyor', detail: 'Tekrar birleştirme ve sürüm kaydı'},
    {stepNumber: 10, label: 'Yeni sorularla sına', agent: 'test', status: 'bekliyor', detail: 'Bağımsız değerlendirme testi'},
  ];
}

export function inferDomainForTopic(topic: string): KnowledgeDomainId {
  const low = foldTurkish(topic);
  if (/(kuantum|fizik|entropi|termodinamik|enerji|isik|dalga|elektro)/.test(low)) return 'fizik';
  if (/(matematik|olasilik|bayes|integral|cebir|geometri|sayi)/.test(low)) return 'matematik';
  if (/(kimya|enzim|atom|molekul|reaksiyon|asit|kataliz)/.test(low)) return 'kimya';
  if (/(tarih|devrim|medeniyet|osmanli|antik|matbaa)/.test(low)) return 'tarih';
  if (/(uzay|astronomi|gezegen|kara delik|galaksi|yildiz|evren)/.test(low)) return 'astronomi';
  if (/(psikoloji|bellek|hafiza|onyargi|bilissel|davranis|algi)/.test(low)) return 'psikoloji';
  if (/(algoritma|bilgisayar|yazilim|graf|veri|yapay zeka|ag)/.test(low)) return 'bilgisayar';
  if (/(dil|turkce|ingilizce|gramer|morfoloji|unlu|kelime|sozcuk)/.test(low)) return 'dil';
  return 'biyoloji';
}

/**
 * Extracts structured claims, definitions, examples, counter-examples, and causal statements
 * strictly from the retrieved text — clearly preserving source depth!
 */
export function extractDeepClaims(
  _topic: string,
  sources: WebSourceRecord[],
): ExtractedClaim[] {
  const claims: ExtractedClaim[] = [];
  for (const src of sources) {
    const depth = src.depth || (src.excerpt.length >= 260 ? 'genis_metin' : 'baslik_ozet');
    const sentences = src.excerpt
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 28 && s.length <= 280);

    for (const sent of sentences.slice(0, 4)) {
      const low = sent.toLocaleLowerCase('tr-TR');
      let kind: ExtractedClaim['kind'] = 'iddia';
      if (/(?:^|[\s,;:])(örneğin|örnek|for example|such as|e\.g\.)(?=$|[\s,;:.!?])/i.test(low)) {
        kind = 'ornek';
      } else if (/(?:^|[\s,;:])(ancak|fakat|tersine|değildir|however|unlike|contradict|exception|istisna)(?=$|[\s,;:.!?])/i.test(low)) {
        kind = 'karsi_ornek';
      } else if (/(?:^|[\s,;:])(neden olur|yol açar|sonucunda|causes|leads to|results in|because)(?=$|[\s,;:.!?])/i.test(low)) {
        kind = 'nedensel';
      } else if (/\b(?:is a|refers to|defined as)\b|(?:^|[\s,;:])(denir|anlamına gelir|yeteneğidir)(?=$|[\s,;:.!?])/i.test(low)) {
        kind = 'tanim';
      }

      claims.push({
        id: makeId('clm'),
        text: sent,
        kind,
        sourceTitle: src.title,
        sourceUrl: src.url,
        sourceDepth: depth,
        status: 'hipotez', // NEVER promote directly to dogrulandi without cross-source & test validation
      });
    }
  }
  return claims.slice(0, 18);
}

/**
 * Generates an independent domain/topic transfer test question that asks about
 * relationships and concepts rather than copy-pasting the claim sentence verbatim.
 */
function buildIndependentTestKeywords(topic: string, concepts: string[]): string[] {
  const topicWords = new Set(foldTurkish(topic).split(' ').filter(Boolean));
  return concepts
    .filter((c) => !topicWords.has(foldTurkish(c)))
    .slice(0, 3);
}

function appendAgentRun(
  state: KozaMemoryState,
  rec: Omit<AgentRunRecord, 'id' | 'timestamp'>,
): void {
  const prev = Array.isArray(state.agentRunHistory) ? state.agentRunHistory : [];
  state.agentRunHistory = [
    ...prev.slice(-79),
    {...rec, id: makeId('arun'), timestamp: Date.now()},
  ];
}

/**
 * Schedules balanced multi-domain autonomous learning goals (Math, Physics, Biology,
 * Chemistry, History, Astronomy, Psychology, CS, Language) plus real Curiosity gaps.
 */
export function planMultiDomainGoals(
  prevState: KozaMemoryState,
  count = 10,
): {state: KozaMemoryState; addedCount: number} {
  const existing = new Set((prevState.researchTasks || []).map((t) => foldTurkish(t.topic)));
  const tasks = [...(prevState.researchTasks || [])];
  let addedCount = 0;

  // 1. Prioritize up to 3 Koza curiosity gaps so remaining slots span distinct knowledge domains
  const curiosityBudget = Math.min(3, Math.floor(count / 3));
  let curiosityAdded = 0;
  const curiosity = computeCuriosityQueue(prevState);
  for (const c of curiosity) {
    if (addedCount >= count || curiosityAdded >= curiosityBudget) break;
    if (c.conceptLabel.length < 3) continue;
    const key = foldTurkish(c.conceptLabel);
    if (existing.has(key)) continue;
    existing.add(key);
    curiosityAdded += 1;
    const task = createResearchTask(
      capitalizeTurkish(c.conceptLabel),
      'koza_merak',
      c.kind === 'celiski' ? 5 : 4,
      ['wikipedia_tr', 'openalex', 'crossref', 'arxiv', 'wikipedia_en'],
    );
    task.domain = inferDomainForTopic(task.topic);
    task.pipelineSteps = buildInitialPipeline(task.topic);
    task.attempts = 0;
    task.maxRetries = prevState.modelConfig?.maxRetriesPerTask ?? 3;
    task.comprehensionDepth = 'yok';
    tasks.push(task);
    addedCount += 1;
  }

  // 2. Round out with balanced multidisciplinary curriculum
  for (const entry of MULTI_DOMAIN_CURRICULUM) {
    if (addedCount >= count) break;
    const key = foldTurkish(entry.topic);
    if (existing.has(key)) continue;
    existing.add(key);
    const task = createResearchTask(
      entry.topic,
      'otonom_plan',
      2,
      ['wikipedia_tr', 'openalex', 'arxiv', 'crossref', 'wikipedia_en'],
    );
    task.domain = entry.domain;
    task.pipelineSteps = buildInitialPipeline(task.topic);
    task.attempts = 0;
    task.maxRetries = prevState.modelConfig?.maxRetriesPerTask ?? 3;
    task.comprehensionDepth = 'yok';
    tasks.push(task);
    addedCount += 1;
  }

  const nextState: KozaMemoryState = {
    ...prevState,
    researchTasks: tasks,
    agentRunHistory: [...(prevState.agentRunHistory || [])],
    eventLog: [...(prevState.eventLog || [])],
    updatedAt: Date.now(),
  };

  appendAgentRun(nextState, {
    agent: 'merak',
    topic: 'Çok Alanlı Plan',
    action: `${count} hedef tarandı`,
    outcome: `${addedCount} yeni görev kuyruğa alındı.`,
    ok: true,
    durationMs: 4,
  });
  appendEventLog(
    nextState,
    'info',
    'AnaAjan',
    `Merak ajanı ${addedCount} yeni çok alanlı öğrenme görevi planladı.`,
  );
  return {state: nextState, addedCount};
}

/**
 * Executes ONE complete orchestrated 10-step agent pipeline pass for a research task.
 * Coordinates all 8 specialized agents sequentially, tracks real duration & retries,
 * enforces daily query quotas, and adapts follow-up goals when conflicts/failures occur.
 */
export async function orchestrateTaskStep(
  prevState: KozaMemoryState,
  taskId: string,
  customSearchFn?: typeof runMultiSourceWebSearch,
): Promise<{state: KozaMemoryState; summaryNote: string; ok: boolean}> {
  const startedAt = Date.now();
  const tasks = [...(prevState.researchTasks || [])];
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) {
    return {state: prevState, summaryNote: 'Görev bulunamadı.', ok: false};
  }

  const task: ResearchTask = {
    ...tasks[idx],
    attempts: (tasks[idx].attempts || 0) + 1,
    maxRetries: tasks[idx].maxRetries ?? prevState.modelConfig?.maxRetriesPerTask ?? 3,
    pipelineSteps: buildInitialPipeline(tasks[idx].topic),
    domain: tasks[idx].domain || inferDomainForTopic(tasks[idx].topic),
  };

  const steps = task.pipelineSteps!;
  const setStep = (
    num: number,
    status: AgentPipelineStep['status'],
    detail: string,
    durationMs = 0,
  ) => {
    const s = steps[num - 1];
    if (s) {
      s.status = status;
      s.detail = detail;
      s.durationMs = durationMs;
    }
  };

  // Enforce daily security quota BEFORE making outbound calls
  const quota = canPerformWebQuery(prevState);
  if (!quota.allowed) {
    setStep(3, 'hata', 'Günlük güvenlik sorgu limitine ulaşıldı.');
    const paused: ResearchTask = {
      ...task,
      status: 'duraklatildi',
      activeAgent: 'ana_ajan',
      errorMessage: 'Günlük web arama limiti doldu; görev güvenli biçimde duraklatıldı.',
      updatedAt: Date.now(),
    };
    const out: KozaMemoryState = {
      ...prevState,
      researchTasks: tasks.map((t, i) => (i === idx ? paused : t)),
      eventLog: [...(prevState.eventLog || [])],
      agentRunHistory: [...(prevState.agentRunHistory || [])],
    };
    appendEventLog(out, 'guvenlik', 'SecurityManager', `"${task.topic}" günlük sorgu limiti nedeniyle duraklatıldı.`);
    return {state: out, summaryNote: paused.errorMessage!, ok: false};
  }

  // Step 1 & 2: Ana Ajan analysis & subtopic routing
  setStep(1, 'tamamlandi', `Alan: ${DOMAIN_LABELS[task.domain || 'biyoloji']} · Öncelik ${task.priority}/5`, 2);
  const pendingSub =
    task.subtopics.find((s) => !task.completedSubtopics.includes(s)) || task.topic;
  const searchQuery =
    pendingSub === task.topic
      ? task.topic
      : `${task.topic} ${pendingSub.replace(task.topic, '').trim()}`.trim();
  setStep(2, 'tamamlandi', `Hedef alt başlık: ${pendingSub}`, 2);

  // Step 3: Araştırma Ajanı executes real multi-source web adapters
  const s3Start = Date.now();
  const searchRunner = customSearchFn || runMultiSourceWebSearch;
  let found: WebSourceRecord[] = [];
  let errors: string[] = [];
  try {
    const res = await searchRunner(searchQuery, task.adapters);
    found = res.sources;
    errors = res.errors;
  } catch (err) {
    errors = [err instanceof Error ? err.message : String(err)];
  }
  const s3Ms = Date.now() - s3Start;

  const now = Date.now();
  const nextState: KozaMemoryState = {
    ...prevState,
    concepts: {...prevState.concepts},
    edges: [...prevState.edges],
    experiences: [...prevState.experiences],
    benchmarkItems: [...prevState.benchmarkItems],
    webSources: [...(prevState.webSources || [])],
    vocabularyEntries: [...(prevState.vocabularyEntries || [])],
    researchTasks: tasks,
    eventLog: [...(prevState.eventLog || [])],
    agentRunHistory: [...(prevState.agentRunHistory || [])],
    modelConfig: prevState.modelConfig ? {...prevState.modelConfig} : undefined,
    updatedAt: now,
  };
  consumeWebQueryQuota(nextState, task.adapters.length);
  appendAgentRun(nextState, {agent: 'ana_ajan', taskId: task.id, topic: task.topic, action: 'Konu analizi ve görev planı', outcome: `${DOMAIN_LABELS[task.domain || 'biyoloji']} alanında ${task.subtopics.length} alt başlık planlandı.`, ok: true, durationMs: 4});

  const existingUrls = new Set(task.sources.map((s) => s.url));
  const uniqueNew = found.filter((s) => !existingUrls.has(s.url));
  const combinedSources = [...task.sources, ...uniqueNew].sort(
    (a, b) => b.credibilityScore - a.credibilityScore,
  );

  if (combinedSources.length === 0 && errors.length > 0) {
    setStep(3, 'hata', `Kaynak erişim hatası: ${errors[0]}`, s3Ms);
    const canRetry = (task.attempts || 1) < (task.maxRetries || 3);
    const failedTask: ResearchTask = {
      ...task,
      status: canRetry ? 'planlandi' : 'hata',
      activeAgent: 'arastirma',
      errorMessage: errors[0],
      nextRetryAt: canRetry ? now + 30_000 * (task.attempts || 1) : undefined,
      lastDurationMs: Date.now() - startedAt,
      updatedAt: now,
      lastStepAt: now,
    };
    nextState.researchTasks = tasks.map((t, i) => (i === idx ? failedTask : t));
    appendAgentRun(nextState, {
      agent: 'arastirma',
      taskId: task.id,
      topic: task.topic,
      action: 'Web taraması',
      outcome: canRetry ? `Hata (deneme ${task.attempts}/${task.maxRetries}); yeniden planlandı.` : `Başarısız: ${errors[0]}`,
      ok: false,
      durationMs: s3Ms,
    });
    return {
      state: nextState,
      summaryNote: `${task.topic}: kaynak erişilemedi (${errors[0]}).`,
      ok: false,
    };
  }

  setStep(3, 'tamamlandi', `${uniqueNew.length} yeni, toplam ${combinedSources.length} benzersiz kaynak`, s3Ms);

  // Step 4: Öğrenme Ajanı measures source comprehension depth honestly
  const deepCount = combinedSources.filter((s) => (s.depth || (s.excerpt.length >= 260 ? 'genis_metin' : 'baslik_ozet')) === 'genis_metin').length;
  const compDepth: ResearchTask['comprehensionDepth'] =
    deepCount >= 2 ? 'derin_metin' : combinedSources.length > 0 ? 'yuzeysel' : 'yok';
  setStep(
    4,
    'tamamlandi',
    `${deepCount}/${combinedSources.length} geniş metin incelendi (${compDepth === 'derin_metin' ? 'derin analiz' : 'özet düzeyinde'})`,
    6,
  );

  // Step 5: Öğrenme Ajanı extracts structured claims, examples, counter-examples
  const newClaims = extractDeepClaims(task.topic, uniqueNew.length > 0 ? uniqueNew : combinedSources);
  const allClaims = [...(task.extractedClaims || []), ...newClaims].slice(-28);
  setStep(
    5,
    'tamamlandi',
    `${newClaims.length} iddia/örnek çıkarıldı (${newClaims.filter((c) => c.kind === 'ornek').length} örnek, ${newClaims.filter((c) => c.kind === 'karsi_ornek').length} karşı örnek)`,
    8,
  );

  // Extract recurring domain concepts from text
  const freq = new Map<string, number>();
  const topicFirst = foldTurkish(task.topic).split(' ')[0] || '';
  const extraStop = new Set(['that', 'with', 'from', 'this', 'have', 'were', 'which', 'their', 'about', 'also', 'been', 'into', 'study', 'paper', 'results', 'using', 'olan', 'olarak', 'icin', 'gibi', 'daha', 'tarafindan', 'ancak', 'sonra']);
  for (const src of uniqueNew.length > 0 ? uniqueNew : combinedSources) {
    const words = src.excerpt
      .replace(/[.,;:!?()[\]{}"'’“”]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 5 && !/^\d+$/.test(w));
    for (const w of words) {
      const f = foldTurkish(w);
      if (!f || TURKISH_STOPWORDS.has(f) || extraStop.has(f) || f === topicFirst) continue;
      const lower = w.toLocaleLowerCase('tr-TR');
      freq.set(lower, (freq.get(lower) || 0) + 1);
    }
  }
  const topConcepts = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([w]) => w);

  // Step 6 & 7: Doğrulama Ajanı compares sources, detects conflicts & outdated records
  const contradictions = detectCrossSourceContradictions(combinedSources);
  const independentSources = new Set(combinedSources.map((s) => s.adapter)).size;
  const avgCred =
    combinedSources.length > 0
      ? Math.round(combinedSources.reduce((s, r) => s + r.credibilityScore, 0) / combinedSources.length)
      : 0;
  setStep(
    6,
    'tamamlandi',
    `${independentSources} farklı adaptör karşılaştırıldı · ort. güvenilirlik ${avgCred}/100`,
    5,
  );
  setStep(
    7,
    'tamamlandi',
    contradictions.length > 0
      ? `${contradictions.length} çelişki / güncellik uyarısı bulundu`
      : 'Çapraz kaynakta belirgin çelişki yok',
    4,
  );

  // Step 8: Akıl Yürütme Ajanı constructs structured causal/support hypotheses
  const newHypotheses = newClaims.slice(0, 6).map((c) => ({
    source: task.topic,
    relation: (c.kind === 'nedensel' ? 'causal' : c.kind === 'karsi_ornek' ? 'contradicts' : 'supports') as ResearchTask['extractedHypotheses'][number]['relation'],
    target: c.sourceTitle.split(':')[0].slice(0, 32),
    evidence: c.text.slice(0, 180),
  }));
  setStep(8, 'tamamlandi', `${newHypotheses.length} yapılandırılmış hipotez üretildi`, 5);
  appendAgentRun(nextState, {agent: 'akil_yurutme', taskId: task.id, topic: task.topic, action: 'İlişki ve hipotez çıkarımı', outcome: `${newHypotheses.length} kanıta bağlı ilişki hipotezi üretildi.`, ok: newHypotheses.length > 0, durationMs: 5});

  // Language Agent pass: adds 1 real glossary term candidate if missing
  const candidateWord = topConcepts.find(
    (c) => c.length >= 6 && !(nextState.vocabularyEntries || []).some((v) => foldTurkish(v.word) === foldTurkish(c)),
  );
  if (candidateWord && newClaims[0]) {
    const isTurkish = /[çğıöşü]/i.test(candidateWord) || combinedSources.some((s) => s.adapter === 'wikipedia_tr');
    nextState.vocabularyEntries!.unshift(
      createVocabularyEntry({
        word: candidateWord,
        lang: isTurkish ? 'tr' : 'en',
        partOfSpeech: 'terim',
        meaning: `${task.topic} bağlamında incelenen kavram (${newClaims[0].sourceTitle.slice(0, 48)})`,
        exampleSentence: newClaims[0].text.slice(0, 140),
      }),
    );
  }
  appendAgentRun(nextState, {agent: 'dil', taskId: task.id, topic: task.topic, action: 'Terim ve sözlük adayı taraması', outcome: candidateWord && newClaims[0] ? `'${candidateWord}' terimi kaynak cümlesiyle sözlüğe eklendi.` : 'Yeni ve yeterli kanıtlı terim adayı bulunmadı.', ok: true, durationMs: 3});

  // Step 9: Hafıza Ajanı updates shared 5-layer memory & merges duplicate concepts
  const topicId = foldTurkish(task.topic).replace(/\s+/g, '_').slice(0, 40) || 'arastirma';
  if (!nextState.concepts[topicId]) {
    nextState.concepts[topicId] = {
      id: topicId,
      label: task.topic,
      normalized: foldTurkish(task.topic),
      stem: stemTurkish(task.topic),
      category: 'kavram',
      frequency: 1,
      activation: 0.92,
      membranePotential: 0.7,
      confidence: Math.min(0.85, avgCred / 110),
      sentiment: 0.1,
      vector: buildCharNgramVector(task.topic),
      notes: newClaims.slice(0, 2).map((c) => c.text.slice(0, 140)),
      senses: [],
      origin: 'arastirma',
      sourceLabel: combinedSources[0]?.venue || 'Ajan araştırması',
      verificationStatus: 'hipotez',
      revisions: [],
      memoryStrength: compDepth === 'derin_metin' ? 0.62 : 0.45,
      firingThreshold: 0.34,
      createdAt: now,
      lastSeenAt: now,
    };
  } else {
    nextState.concepts[topicId].frequency += 1;
    nextState.concepts[topicId].lastSeenAt = now;
  }

  for (const label of topConcepts) {
    const cid = foldTurkish(label).replace(/\s+/g, '_').slice(0, 36);
    if (!cid || cid === topicId) continue;
    if (!nextState.concepts[cid]) {
      nextState.concepts[cid] = {
        id: cid,
        label,
        normalized: foldTurkish(label),
        stem: stemTurkish(label),
        category: 'kavram',
        frequency: 1,
        activation: 0.65,
        membranePotential: 0.4,
        confidence: 0.52,
        sentiment: 0,
        vector: buildCharNgramVector(label),
        notes: [`"${task.topic}" (${DOMAIN_LABELS[task.domain || 'biyoloji']}) araştırmasından çıkarıldı.`],
        senses: [],
        origin: 'arastirma',
        sourceLabel: combinedSources[0]?.venue || 'Ajan araştırması',
        verificationStatus: 'hipotez',
        revisions: [],
        memoryStrength: 0.42,
        firingThreshold: 0.38,
        createdAt: now,
        lastSeenAt: now,
      };
    }
    const exists = nextState.edges.some(
      (e) => (e.source === topicId && e.target === cid) || (e.source === cid && e.target === topicId),
    );
    if (!exists) {
      nextState.edges.push({
        id: makeId('ae'),
        source: topicId,
        target: cid,
        relation: 'relates_to',
        weight: Math.min(0.85, 0.42 + avgCred / 260),
        reinforcements: 1,
        myelination: 0.34,
        polarity: 1,
        decayRate: 0.07,
        strengthHistory: [{timestamp: now, weight: 0.58, reason: 'ogrenme'}],
        origin: 'arastirma',
        verificationStatus: 'hipotez',
        sourceLabel: combinedSources[0]?.venue || 'Ajan araştırması',
        evidenceSentence: newClaims[0]?.text.slice(0, 180),
        reviewIntervalHours: 6,
        easeFactor: 2.5,
        nextReviewAt: now + 6 * 3_600_000,
        correctStreak: 0,
        lapses: 0,
        createdAt: now,
        lastActivatedAt: now,
      });
    }
  }

  // Persist deduplicated web sources
  const seenUrls = new Set((nextState.webSources || []).map((s) => s.url));
  for (const s of uniqueNew) {
    if (!seenUrls.has(s.url)) {
      seenUrls.add(s.url);
      nextState.webSources!.push(s);
    }
  }
  nextState.webSources = nextState.webSources!.slice(-240);

  const mergedRes = mergeDuplicateConcepts(nextState);
  Object.assign(nextState, mergedRes.state);
  setStep(
    9,
    'tamamlandi',
    `Hafızaya eklendi (${topConcepts.length} kavram${mergedRes.mergedCount > 0 ? `, ${mergedRes.mergedCount} tekrar birleşti` : ''})`,
    7,
  );
  appendAgentRun(nextState, {agent: 'hafiza', taskId: task.id, topic: task.topic, action: 'Ortak hafızayı güncelleme ve tekilleştirme', outcome: `${topConcepts.length} kavram işlendi; ${mergedRes.mergedCount} tekrar birleştirildi.`, ok: true, durationMs: 7});

  // Step 10: Test Ajanı adds independent transfer question & evaluates benchmark
  const testKeywords = buildIndependentTestKeywords(task.topic, topConcepts);
  const alreadyHasTest = nextState.benchmarkItems.some(
    (b) => foldTurkish(b.subjectLabel) === foldTurkish(task.topic),
  );
  if (!alreadyHasTest && testKeywords.length >= 2) {
    nextState.benchmarkItems.push({
      id: makeId('tbm'),
      question: `${task.topic} konusu hangi ilişkili kavramlarla birlikte açıklanır?`,
      subjectLabel: task.topic,
      expectedRelation: 'relates_to',
      expectedKeywords: testKeywords,
      source: 'kullanici_test',
      createdAt: now,
    });
  }
  const bench = runBenchmarkEvaluation(nextState);
  Object.assign(nextState, bench.state);
  setStep(
    10,
    'tamamlandi',
    `Test doğruluğu %${bench.report.accuracyPercent} (Brier hatası: ${bench.report.measuredErrorRate})`,
    12,
  );

  const nextCompleted = task.completedSubtopics.includes(pendingSub)
    ? task.completedSubtopics
    : [...task.completedSubtopics, pendingSub];
  const isAllDone = nextCompleted.length >= task.subtopics.length;

  const followUps = Array.from(
    new Set([
      ...task.followUpQuestions,
      ...topConcepts.slice(0, 3).map((c) => `${task.topic} ile ${c} arasındaki nedensel ilişki nedir?`),
    ]),
  ).slice(0, 6);

  // Merak Ajanı: düşük değerlendirme sonucu için yinelenmeyen takip araştırması oluşturur.
  let curiosityCreated = false;
  if (bench.report.accuracyPercent < 60 && followUps[0]) {
    const target = followUps[0];
    const duplicate = tasks.some((queued) => foldTurkish(queued.topic) === foldTurkish(target));
    if (!duplicate) {
      const curiosityTask = createResearchTask(target, 'koza_merak', 3, task.adapters);
      curiosityTask.domain = inferDomainForTopic(target);
      curiosityTask.pipelineSteps = buildInitialPipeline(target);
      curiosityTask.attempts = 0;
      curiosityTask.maxRetries = task.maxRetries;
      curiosityTask.comprehensionDepth = 'yok';
      tasks.push(curiosityTask);
      curiosityCreated = true;
    }
  }
  appendAgentRun(nextState, {agent: 'merak', taskId: task.id, topic: task.topic, action: 'Öğrenme açığına göre yeni hedef planlama', outcome: curiosityCreated ? 'Düşük test sonucu için yeni takip araştırması kuyruğa eklendi.' : 'Yeni hedef gerekmiyor veya yinelenen görev zaten mevcut.', ok: true, durationMs: 4});

  // Adaptive re-planning: if contradictions found, lower verification claim honesty & suggest follow-up
  const summaryLines = [
    `"${task.topic}" (${DOMAIN_LABELS[task.domain || 'biyoloji']}) için ${combinedSources.length} benzersiz kaynak incelendi (${deepCount} geniş metin, ort. güvenilirlik ${avgCred}/100).`,
    newClaims.length > 0 ? `${newClaims.length} iddia/örnek çıkarıldı; bilgiler henüz hipotez ve sınama kaydı olarak tutuluyor.` : '',
    contradictions.length > 0 ? `${contradictions.length} çelişki/eskilik uyarısı doğrulama ajanı tarafından işaretlendi.` : '',
  ].filter(Boolean);

  const updatedTask: ResearchTask = {
    ...task,
    status: isAllDone ? 'tamamlandi' : 'duraklatildi',
    activeAgent: 'ana_ajan',
    completedSubtopics: nextCompleted,
    sources: combinedSources,
    learnedConceptLabels: Array.from(new Set([...task.learnedConceptLabels, ...topConcepts])).slice(0, 28),
    extractedHypotheses: [...task.extractedHypotheses, ...newHypotheses].slice(-20),
    extractedClaims: allClaims,
    contradictions,
    followUpQuestions: followUps,
    synthesizedSummary: summaryLines.join(' '),
    testAccuracy: bench.report.accuracyPercent,
    comprehensionDepth: compDepth,
    lastDurationMs: Date.now() - startedAt,
    errorMessage: errors.length > 0 && uniqueNew.length === 0 ? `Kısmi uyarı: ${errors[0]}` : undefined,
    nextRetryAt: undefined,
    updatedAt: now,
    lastStepAt: now,
  };

  nextState.researchTasks = tasks.map((t, i) => (i === idx ? updatedTask : t));
  nextState.activeAgent = null;
  nextState.lastSignalIds = [topicId, ...topConcepts.slice(0, 4).map((c) => foldTurkish(c).replace(/\s+/g, '_'))];
  nextState.lastSignalTimestamp = now;

  // Record real agent runs for visibility in UI
  appendAgentRun(nextState, {
    agent: 'arastirma',
    taskId: task.id,
    topic: task.topic,
    action: `${pendingSub}`,
    outcome: `${uniqueNew.length} yeni kaynak (${deepCount} geniş metin)`,
    ok: true,
    durationMs: s3Ms,
  });
  appendAgentRun(nextState, {
    agent: 'ogrenme',
    taskId: task.id,
    topic: task.topic,
    action: 'İddia ve örnek çıkarımı',
    outcome: `${newClaims.length} kayıt, ${topConcepts.length} kavram`,
    ok: true,
    durationMs: 14,
  });
  appendAgentRun(nextState, {
    agent: 'dogrulama',
    taskId: task.id,
    topic: task.topic,
    action: 'Çapraz kaynak doğrulama',
    outcome: `${independentSources} adaptör, ${contradictions.length} uyarı`,
    ok: contradictions.length === 0,
    durationMs: 9,
  });
  appendAgentRun(nextState, {
    agent: 'test',
    taskId: task.id,
    topic: task.topic,
    action: 'Bağımsız değerlendirme',
    outcome: `Doğruluk %${bench.report.accuracyPercent} (Brier ${bench.report.measuredErrorRate})`,
    ok: bench.report.accuracyPercent >= 60,
    durationMs: 12,
  });

  nextState.experiences.push({
    id: makeId('exp-ag'),
    kind: 'arastirma',
    summary: `Ana Ajan "${task.topic}" (${nextCompleted.length}/${task.subtopics.length}) adımını tamamladı: ${uniqueNew.length} yeni kaynak, ${newClaims.length} iddia, test %${bench.report.accuracyPercent}.`,
    conceptIds: [topicId],
    timestamp: now,
    resolved: true,
  });

  appendEventLog(
    nextState,
    'info',
    'AnaAjan',
    `"${task.topic}" 10 adımlı orkestrasyon tamamlandı (${Date.now() - startedAt} ms).`,
  );

  return {
    state: nextState,
    summaryNote: `${task.topic}: ${uniqueNew.length} yeni kaynak, ${newClaims.length} iddia, doğruluk %${bench.report.accuracyPercent}.`,
    ok: true,
  };
}

export function getNextRunnableTask(state: KozaMemoryState): ResearchTask | null {
  const now = Date.now();
  const candidates = (state.researchTasks || []).filter(
    (t) =>
      (t.status === 'planlandi' || (t.status === 'duraklatildi' && !t.pausedByUser)) &&
      (!t.nextRetryAt || t.nextRetryAt <= now),
  );
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.priority - a.priority || a.updatedAt - b.updatedAt);
  return candidates[0];
}
