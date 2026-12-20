import {
  ConceptNode,
  KozaMemoryState,
  RelationType,
  ResearchTask,
  WebSourceRecord,
} from './types';
import {buildCharNgramVector, capitalizeTurkish, foldTurkish, stemTurkish, TURKISH_STOPWORDS} from './turkishNlp';
import {computeCuriosityQueue} from './mindEngine';
import {appendEventLog, canPerformWebQuery, consumeWebQueryQuota} from './securityManager';
import {runMultiSourceWebSearch, WebAdapterId} from './webSearchAdapters';

const DEFAULT_SUBTOPIC_TEMPLATES = [
  'temel tanım ve kapsam',
  'mekanizma ve ilkeler',
  'güncel bilimsel bulgular',
];

const CURATED_AUTONOMOUS_TOPICS = [
  'Nöroplastisite ve sinaptik öğrenme',
  'Fotosentez ve klorofil mekanizması',
  'Kuantum dolanıklık ve bilgi kuramı',
  'Epigenetik ve çevresel uyum',
  'Türkçe eklemeli dil yapısı',
  'Bilimsel yöntem ve yanlışlanabilirlik',
  'Uzay-zaman eğriliği ve kara delikler',
  'İnsan belleği ve aralıklı tekrar',
  'Yenilenebilir enerji ve depolama',
  'Biyoçeşitlilik ve ekosistem dengesi',
  'Bilişsel önyargılar ve karar verme',
  'Enzim kinetiği ve hücresel solunum',
];

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createResearchTask(
  topic: string,
  origin: ResearchTask['origin'] = 'kullanici',
  priority = 3,
  adapters: WebAdapterId[] = ['wikipedia_tr', 'openalex', 'crossref', 'wikipedia_en'],
  customSubtopics?: string[],
): ResearchTask {
  const clean = topic.trim();
  const now = Date.now();
  return {
    id: makeId('rtask'),
    topic: clean,
    origin,
    status: 'planlandi',
    priority: Math.max(1, Math.min(5, priority)),
    adapters,
    subtopics:
      customSubtopics && customSubtopics.length > 0
        ? customSubtopics
        : DEFAULT_SUBTOPIC_TEMPLATES.map((t) => `${clean} ${t}`),
    completedSubtopics: [],
    sources: [],
    learnedConceptLabels: [],
    extractedHypotheses: [],
    contradictions: [],
    followUpQuestions: [],
    synthesizedSummary: '',
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Selects up to `count` distinct autonomous research topics combining Koza's real
 * Curiosity Queue gaps + curated multidisciplinary science & language subjects.
 */
export function planAutonomousTopics(
  prevState: KozaMemoryState,
  count = 10,
): {state: KozaMemoryState; addedCount: number} {
  const existingTopics = new Set(
    (prevState.researchTasks || []).map((t) => foldTurkish(t.topic)),
  );
  const nextTasks = [...(prevState.researchTasks || [])];
  let addedCount = 0;

  const curiosity = computeCuriosityQueue(prevState);
  const candidates: Array<{topic: string; origin: ResearchTask['origin']; priority: number}> = [];

  for (const c of curiosity) {
    if (c.conceptLabel.length >= 3) {
      candidates.push({
        topic: capitalizeTurkish(c.conceptLabel),
        origin: 'koza_merak',
        priority: c.kind === 'celiski' ? 5 : 4,
      });
    }
  }
  for (const t of CURATED_AUTONOMOUS_TOPICS) {
    candidates.push({topic: t, origin: 'otonom_plan', priority: 2});
  }

  for (const cand of candidates) {
    if (addedCount >= count) break;
    const key = foldTurkish(cand.topic);
    if (!key || existingTopics.has(key)) continue;
    existingTopics.add(key);
    nextTasks.push(createResearchTask(cand.topic, cand.origin, cand.priority));
    addedCount += 1;
  }

  const nextState: KozaMemoryState = {
    ...prevState,
    researchTasks: nextTasks,
    updatedAt: Date.now(),
  };
  appendEventLog(
    nextState,
    'info',
    'ResearchScheduler',
    `${addedCount} yeni otonom araştırma hedefi kuyruğa eklendi.`,
  );
  return {state: nextState, addedCount};
}

/**
 * Detects simple cross-source numeric/polarity contradictions across retrieved excerpts.
 */
export function detectCrossSourceContradictions(sources: WebSourceRecord[]): string[] {
  const alerts: string[] = [];
  if (sources.length < 2) return alerts;

  const yearsFound = new Set<string>();
  const negStatements: WebSourceRecord[] = [];
  const posStatements: WebSourceRecord[] = [];

  for (const s of sources) {
    const low = s.excerpt.toLocaleLowerCase('tr-TR');
    const yearMatch = low.match(/\b(1[89]\d{2}|20[0-2]\d)\b/);
    if (yearMatch) yearsFound.add(yearMatch[1]);
    if (/\b(değildir|yoktur|not\s+|never\s+|cannot\s+)\b/.test(low)) {
      negStatements.push(s);
    } else {
      posStatements.push(s);
    }
  }

  if (negStatements.length > 0 && posStatements.length > 0) {
    alerts.push(
      `Olası ifade çelişkisi: "${negStatements[0].title}" olumsuz/istisna içerirken "${posStatements[0].title}" doğrudan sav sunuyor; kaynakları karşılaştırmalı inceleyin.`,
    );
  }
  const outdated = sources.filter((s) => s.outdated);
  if (outdated.length > 0 && sources.some((s) => !s.outdated)) {
    alerts.push(
      `Güncellik farkı: ${outdated.length} kaynak 12 yıldan eski (${outdated
        .map((o) => o.publishedYear)
        .filter(Boolean)
        .join(', ')}); güncel yayınlara öncelik verilmeli.`,
    );
  }
  return alerts;
}

/**
 * Extracts key terms & causal/definition hypotheses from sanitized real source excerpts.
 */
function extractConceptsAndHypotheses(
  topic: string,
  sources: WebSourceRecord[],
): {
  concepts: string[];
  hypotheses: Array<{source: string; relation: RelationType; target: string; evidence: string}>;
  followUps: string[];
} {
  const freq = new Map<string, number>();
  const hypotheses: Array<{source: string; relation: RelationType; target: string; evidence: string}> = [];
  const stopExtra = new Set([
    'that', 'with', 'from', 'this', 'have', 'were', 'which', 'their', 'about', 'also',
    'been', 'into', 'more', 'than', 'such', 'other', 'study', 'paper', 'results', 'using',
    'olan', 'olarak', 'için', 'gibi', 'daha', 'olarak', 'tarafından', 'ancak', 'sonra',
    'biri', 'üzerine', 'şekilde', 'arasında', 'kendi', 'edil', 'olan', 'yeni',
  ]);

  const topicFold = foldTurkish(topic).split(' ')[0] || 'konu';

  for (const src of sources) {
    const tokens = src.excerpt
      .replace(/[.,;:!?()[\]{}"'’“”]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 5 && !/^\d+$/.test(t));

    for (const tok of tokens) {
      const low = foldTurkish(tok);
      if (!low || TURKISH_STOPWORDS.has(low) || stopExtra.has(low) || low === topicFold) continue;
      freq.set(tok.toLocaleLowerCase('tr-TR'), (freq.get(tok.toLocaleLowerCase('tr-TR')) || 0) + 1);
    }

    // Simple evidence-backed sentence extraction for relations
    const sentences = src.excerpt.split(/(?<=[.!?])\s+/).filter((s) => s.length >= 20);
    for (const sent of sentences.slice(0, 2)) {
      const low = sent.toLocaleLowerCase('tr-TR');
      if (low.includes('neden olur') || low.includes('causes') || low.includes('yol açar')) {
        hypotheses.push({
          source: topic,
          relation: 'causal',
          target: src.title.split(':')[0].slice(0, 32),
          evidence: sent.slice(0, 180),
        });
      } else if (low.includes('destek') || low.includes('supports') || low.includes('kanıt')) {
        hypotheses.push({
          source: topic,
          relation: 'supports',
          target: src.title.split(':')[0].slice(0, 32),
          evidence: sent.slice(0, 180),
        });
      } else {
        hypotheses.push({
          source: topic,
          relation: 'relates_to',
          target: src.title.split(':')[0].slice(0, 32),
          evidence: sent.slice(0, 180),
        });
      }
    }
  }

  const topConcepts = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([w]) => w);

  const followUps = topConcepts
    .slice(0, 3)
    .map((c) => `${topic} ile ${c} arasındaki ilişki nasıl çalışır?`);

  return {
    concepts: topConcepts,
    hypotheses: hypotheses.slice(0, 6),
    followUps,
  };
}

function integrateSourcesIntoMemory(
  state: KozaMemoryState,
  task: ResearchTask,
  newSources: WebSourceRecord[],
  concepts: string[],
  hypotheses: Array<{source: string; relation: RelationType; target: string; evidence: string}>,
): void {
  const now = Date.now();
  const topicId = foldTurkish(task.topic).replace(/\s+/g, '_').slice(0, 40) || 'arastirma';

  if (!state.concepts[topicId]) {
    const node: ConceptNode = {
      id: topicId,
      label: task.topic,
      normalized: foldTurkish(task.topic),
      stem: stemTurkish(task.topic),
      category: 'kavram',
      frequency: 1,
      activation: 0.9,
      membranePotential: 0.6,
      confidence: 0.65,
      sentiment: 0.1,
      vector: buildCharNgramVector(task.topic),
      notes: newSources.slice(0, 2).map((s) => `${s.title}: ${s.excerpt.slice(0, 140)}`),
      senses: [],
      origin: 'arastirma',
      sourceLabel: newSources[0]?.venue || 'Web araştırması',
      verificationStatus: 'hipotez',
      revisions: [],
      memoryStrength: 0.55,
      firingThreshold: 0.35,
      createdAt: now,
      lastSeenAt: now,
    };
    state.concepts[topicId] = node;
  } else {
    state.concepts[topicId].frequency += 1;
    state.concepts[topicId].lastSeenAt = now;
  }

  for (const label of concepts) {
    const id = foldTurkish(label).replace(/\s+/g, '_').slice(0, 36);
    if (!id || id === topicId) continue;
    if (!state.concepts[id]) {
      state.concepts[id] = {
        id,
        label,
        normalized: foldTurkish(label),
        stem: stemTurkish(label),
        category: 'kavram',
        frequency: 1,
        activation: 0.6,
        membranePotential: 0.35,
        confidence: 0.55,
        sentiment: 0,
        vector: buildCharNgramVector(label),
        notes: [`"${task.topic}" araştırmasından çıkarıldı.`],
        senses: [],
        origin: 'arastirma',
        sourceLabel: newSources[0]?.venue || 'Web araştırması',
        verificationStatus: 'hipotez',
        revisions: [],
        memoryStrength: 0.45,
        firingThreshold: 0.38,
        createdAt: now,
        lastSeenAt: now,
      };
    }

    const exists = state.edges.some(
      (e) =>
        (e.source === topicId && e.target === id) || (e.source === id && e.target === topicId),
    );
    if (!exists) {
      state.edges.push({
        id: makeId('re'),
        source: topicId,
        target: id,
        relation: 'relates_to',
        weight: 0.58,
        reinforcements: 1,
        myelination: 0.38,
        polarity: 1,
        decayRate: 0.08,
        strengthHistory: [{timestamp: now, weight: 0.58, reason: 'ogrenme'}],
        origin: 'arastirma',
        verificationStatus: 'hipotez',
        sourceLabel: newSources[0]?.venue || 'Web araştırması',
        evidenceSentence: hypotheses[0]?.evidence,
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

  // Record saved unique web sources in unified memory
  const seenUrls = new Set((state.webSources || []).map((s) => s.url));
  const merged = [...(state.webSources || [])];
  for (const s of newSources) {
    if (!seenUrls.has(s.url)) {
      seenUrls.add(s.url);
      merged.push(s);
    }
  }
  state.webSources = merged.slice(-200);

  // Add a real independent Lab benchmark question if none exists for this topic
  const alreadyTested = state.benchmarkItems.some(
    (b) => foldTurkish(b.subjectLabel) === foldTurkish(task.topic),
  );
  if (!alreadyTested && concepts.length >= 2) {
    state.benchmarkItems.push({
      id: makeId('rbm'),
      question: `${task.topic} araştırmasında hangi temel kavramlar öne çıkar?`,
      subjectLabel: task.topic,
      expectedRelation: 'relates_to',
      expectedKeywords: concepts.slice(0, 3),
      source: 'kullanici_test',
      createdAt: now,
    });
  }

  state.experiences.push({
    id: makeId('exp-res'),
    kind: 'arastirma',
    summary: `"${task.topic}" için ${newSources.length} gerçek kaynak incelendi; ${concepts.length} kavram hipotez olarak hafızaya eklendi.`,
    conceptIds: [topicId],
    timestamp: now,
    resolved: true,
  });
}

/**
 * Executes ONE resumable step of a real web research task using zero-key public APIs
 * (Wikipedia TR/EN, OpenAlex, Crossref). Can be paused, resumed, or retried cleanly!
 */
export async function executeResearchTaskStep(
  prevState: KozaMemoryState,
  taskId: string,
): Promise<{state: KozaMemoryState; summaryNote: string; ok: boolean}> {
  const tasks = [...(prevState.researchTasks || [])];
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) {
    return {state: prevState, summaryNote: 'Görev bulunamadı.', ok: false};
  }

  const quota = canPerformWebQuery(prevState);
  if (!quota.allowed) {
    const next: KozaMemoryState = {
      ...prevState,
      researchTasks: tasks.map((t, i) =>
        i === idx
          ? {...t, status: 'duraklatildi', errorMessage: 'Günlük güvenlik arama kotasına ulaşıldı.'}
          : t,
      ),
    };
    appendEventLog(next, 'guvenlik', 'SecurityManager', 'Günlük web arama limiti dolduğu için görev duraklatıldı.');
    return {state: next, summaryNote: 'Günlük web arama güvenlik kotasına ulaşıldı.', ok: false};
  }

  const task = {...tasks[idx]};
  const pendingSub = task.subtopics.find((s) => !task.completedSubtopics.includes(s)) || task.topic;

  const {sources: found, errors} = await runMultiSourceWebSearch(
    pendingSub === task.topic ? task.topic : `${task.topic} ${pendingSub.replace(task.topic, '').trim()}`.trim(),
    task.adapters,
  );

  const now = Date.now();
  const nextState: KozaMemoryState = {
    ...prevState,
    concepts: {...prevState.concepts},
    edges: [...prevState.edges],
    experiences: [...prevState.experiences],
    benchmarkItems: [...prevState.benchmarkItems],
    webSources: [...(prevState.webSources || [])],
    researchTasks: tasks,
    eventLog: [...(prevState.eventLog || [])],
    modelConfig: prevState.modelConfig ? {...prevState.modelConfig} : undefined,
    updatedAt: now,
  };

  consumeWebQueryQuota(nextState, task.adapters.length);

  const existingUrls = new Set(task.sources.map((s) => s.url));
  const uniqueNew = found.filter((s) => !existingUrls.has(s.url));
  const combinedSources = [...task.sources, ...uniqueNew].sort(
    (a, b) => b.credibilityScore - a.credibilityScore,
  );

  const extracted = extractConceptsAndHypotheses(task.topic, uniqueNew.length > 0 ? uniqueNew : combinedSources);
  const contradictions = detectCrossSourceContradictions(combinedSources);

  if (uniqueNew.length > 0) {
    integrateSourcesIntoMemory(nextState, task, uniqueNew, extracted.concepts, extracted.hypotheses);
  }

  const nextCompleted = task.completedSubtopics.includes(pendingSub)
    ? task.completedSubtopics
    : [...task.completedSubtopics, pendingSub];
  const isAllDone = nextCompleted.length >= task.subtopics.length;

  const summaryParts: string[] = [];
  if (combinedSources.length > 0) {
    const avgCred = Math.round(
      combinedSources.reduce((acc, s) => acc + s.credibilityScore, 0) / combinedSources.length,
    );
    summaryParts.push(
      `"${task.topic}" için toplam ${combinedSources.length} gerçek kaynak incelendi (ortalama güvenilirlik: ${avgCred}/100).`,
    );
    if (extracted.concepts.length > 0) {
      summaryParts.push(`Öne çıkan kavramlar: ${extracted.concepts.slice(0, 6).join(', ')}.`);
    }
    const best = combinedSources[0];
    summaryParts.push(`En güçlü kaynak: "${best.title}" (${best.venue || best.adapter}).`);
  } else {
    summaryParts.push(
      'Bu adımda erişilebilir çevrimiçi kaynak bulunamadı. İnternet bağlantınızı kontrol edip görevi yeniden deneyebilirsiniz.',
    );
  }

  const updatedTask: ResearchTask = {
    ...task,
    status: combinedSources.length === 0 && errors.length > 0 ? 'hata' : isAllDone ? 'tamamlandi' : 'duraklatildi',
    completedSubtopics: nextCompleted,
    sources: combinedSources,
    learnedConceptLabels: Array.from(new Set([...task.learnedConceptLabels, ...extracted.concepts])).slice(0, 24),
    extractedHypotheses: [...task.extractedHypotheses, ...extracted.hypotheses].slice(0, 18),
    contradictions,
    followUpQuestions: Array.from(new Set([...task.followUpQuestions, ...extracted.followUps])).slice(0, 6),
    synthesizedSummary: summaryParts.join(' '),
    errorMessage: errors.length > 0 && combinedSources.length === 0 ? errors[0] : undefined,
    updatedAt: now,
    lastStepAt: now,
  };

  nextState.researchTasks = tasks.map((t, i) => (i === idx ? updatedTask : t));
  appendEventLog(
    nextState,
    uniqueNew.length > 0 ? 'info' : 'warn',
    'ResearchAgent',
    `"${task.topic}" (${nextCompleted.length}/${task.subtopics.length}): ${uniqueNew.length} yeni kaynak alındı.`,
  );

  return {
    state: nextState,
    summaryNote: `${task.topic}: ${uniqueNew.length} yeni kaynak işlendi (${nextCompleted.length}/${task.subtopics.length} alt başlık).`,
    ok: combinedSources.length > 0 || errors.length === 0,
  };
}

export function exportResearchTaskMarkdown(task: ResearchTask): string {
  const lines: string[] = [
    `# Koza Araştırma Raporu: ${task.topic}`,
    '',
    `- Durum: ${task.status}`,
    `- Kaynak sayısı: ${task.sources.length}`,
    `- Tamamlanan alt başlıklar: ${task.completedSubtopics.length}/${task.subtopics.length}`,
    '',
    '## Özet',
    task.synthesizedSummary || 'Henüz sentezlenmedi.',
    '',
    '## Öğrenilen Kavram Hipotezleri',
    task.learnedConceptLabels.length > 0 ? task.learnedConceptLabels.join(', ') : 'Yok',
    '',
    '## Kaynaklar',
    ...task.sources.map(
      (s, i) =>
        `${i + 1}. **${s.title}** (${s.venue || s.adapter}, ${s.publishedYear || 'tarihsiz'}, güvenilirlik: ${s.credibilityScore}/100) — ${s.url}\n   > ${s.excerpt.slice(0, 220)}`,
    ),
  ];
  if (task.contradictions.length > 0) {
    lines.push('', '## Tespit Edilen Çelişkiler / Uyarılar', ...task.contradictions.map((c) => `- ${c}`));
  }
  if (task.followUpQuestions.length > 0) {
    lines.push('', '## Takip Soruları', ...task.followUpQuestions.map((q) => `- ${q}`));
  }
  return lines.join('\n');
}
