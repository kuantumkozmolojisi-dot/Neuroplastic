import {
  ExperienceRecord,
  KozaMemoryState,
  LabBenchmarkItem,
  LabRunReport,
  RelationType,
  ResearchReport,
  SynapticEdge,
} from './types';
import {
  foldTurkish,
  normalizedSimilarity,
  stemTurkish,
  tokenizeRaw,
  TURKISH_STOPWORDS,
} from './turkishNlp';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// Independent answer lookup: queries ONLY Koza's semantic graph & notes (never peeks at expectedKeywords!)
function queryKnowledgeGraph(
  state: KozaMemoryState,
  subjectLabel: string,
  relationHint?: RelationType,
): {answer: string; confidence: number; matchedEdgeIds: string[]} {
  const sid = foldTurkish(subjectLabel);
  // Concept IDs are stable slugs and do not necessarily equal normalized labels.
  // Resolve the node once instead of recursively retrying the same fuzzy match.
  const stem = stemTurkish(subjectLabel);
  const node = state.concepts[sid] || Object.values(state.concepts).find(
    (candidate) => candidate.stem === stem || normalizedSimilarity(candidate.normalized, sid) >= 0.78,
  );
  if (!node) {
    return {answer: 'Bilmiyorum (hafızamda kayıtlı değil).', confidence: 0.05, matchedEdgeIds: []};
  }

  const edges = state.edges.filter(
    (e) =>
      (e.source === node.id || e.target === node.id) &&
      e.verificationStatus !== 'celiskili',
  );

  // Rank edges: exact relation match first, then verification, then weight
  const scored = edges
    .map((e) => {
      let score = e.weight;
      if (relationHint && e.relation === relationHint) score += 0.9;
      if (e.verificationStatus === 'dogrulandi') score += 0.25;
      if (e.source === node.id) score += 0.1;
      return {edge: e, score};
    })
    .sort((a, b) => b.score - a.score);

  const top = scored.slice(0, 3);
  const targetLabels = top
    .map((t) => {
      const otherId = t.edge.source === node.id ? t.edge.target : t.edge.source;
      return state.concepts[otherId]?.label || '';
    })
    .filter(Boolean);

  const answerParts: string[] = [];
  if (targetLabels.length > 0) answerParts.push(targetLabels.join(', '));
  if (node.notes.length > 0 && (!relationHint || targetLabels.length === 0)) {
    answerParts.push(node.notes[node.notes.length - 1]);
  }

  if (answerParts.length === 0) {
    return {
      answer: `${node.label} kavramını tanıyorum ama yeterli kanıtlı bağım yok.`,
      confidence: 0.18,
      matchedEdgeIds: [],
    };
  }

  const topConfidence = top[0]
    ? Math.min(0.98, Math.max(0.25, top[0].edge.weight * 0.7 + node.confidence * 0.3))
    : 0.45;

  return {
    answer: answerParts.join(' — '),
    confidence: Number(topConfidence.toFixed(3)),
    matchedEdgeIds: top.map((t) => t.edge.id),
  };
}

// Run genuine independent benchmark evaluation and compute real Accuracy % & Brier error rate
export function runBenchmarkEvaluation(prevState: KozaMemoryState): {
  state: KozaMemoryState;
  report: LabRunReport;
} {
  const now = Date.now();
  const concepts = {...prevState.concepts};
  const edges = prevState.edges.map((e) => ({...e}));
  const experiences: ExperienceRecord[] = [...prevState.experiences];
  const benchmarkItems: LabBenchmarkItem[] = prevState.benchmarkItems.map((b) => ({...b}));

  const stateDraft: KozaMemoryState = {
    ...prevState,
    concepts,
    edges,
    experiences,
    benchmarkItems,
  };

  let correctCount = 0;
  let errorSum = 0;
  let newlyVerifiedCount = 0;
  const details: LabRunReport['details'] = [];

  for (const item of benchmarkItems) {
    const query = queryKnowledgeGraph(stateDraft, item.subjectLabel, item.expectedRelation);
    const ansFold = foldTurkish(query.answer);
    const matched = item.expectedKeywords.some((kw) => {
      const kFold = foldTurkish(kw);
      return ansFold.includes(kFold);
    });

    const outcome = matched ? 1 : 0;
    // Real Brier score contribution: (predicted_confidence - actual_outcome)^2
    const brier = Number(Math.pow(query.confidence - outcome, 2).toFixed(4));
    errorSum += brier;

    if (matched) {
      correctCount += 1;
      for (const eid of query.matchedEdgeIds) {
        const edge = edges.find((e) => e.id === eid);
        if (edge) {
          if (edge.verificationStatus !== 'dogrulandi') {
            edge.verificationStatus = 'dogrulandi';
            newlyVerifiedCount += 1;
          }
          edge.correctStreak += 1;
          edge.weight = Math.min(1.0, edge.weight + 0.04);
          edge.myelination = Math.min(1.0, edge.myelination + 0.03);
          edge.reviewIntervalHours = Math.min(720, Math.round(edge.reviewIntervalHours * edge.easeFactor));
          edge.nextReviewAt = now + edge.reviewIntervalHours * 3600 * 1000;
        }
      }
      const subjId = foldTurkish(item.subjectLabel);
      if (concepts[subjId]) {
        concepts[subjId] = {
          ...concepts[subjId],
          verificationStatus: 'dogrulandi',
        };
      }
    } else {
      for (const eid of query.matchedEdgeIds) {
        const edge = edges.find((e) => e.id === eid);
        if (edge && edge.relation === item.expectedRelation) {
          edge.lapses += 1;
          edge.correctStreak = 0;
          edge.easeFactor = Math.max(1.3, edge.easeFactor - 0.15);
          edge.reviewIntervalHours = 1;
          edge.nextReviewAt = now;
        }
      }
      experiences.push({
        id: makeId('exp'),
        kind: 'test_hatasi',
        summary: `Test hatası: "${item.question}" → yanıt: "${query.answer.slice(0, 60)}"`,
        conceptIds: [foldTurkish(item.subjectLabel)],
        timestamp: now,
        resolved: false,
      });
    }

    item.lastCorrect = matched;
    item.lastAnswer = query.answer;
    item.lastConfidence = query.confidence;
    item.lastTestedAt = now;

    details.push({
      itemId: item.id,
      question: item.question,
      answer: query.answer,
      expectedHint: item.expectedKeywords[0] || '',
      correct: matched,
      confidence: query.confidence,
      errorContribution: brier,
    });
  }

  const totalCount = Math.max(1, benchmarkItems.length);
  const accuracyPercent = Math.round((correctCount / totalCount) * 100);
  const measuredErrorRate = Number((errorSum / totalCount).toFixed(4));
  const contradictionCount = edges.filter((e) => e.verificationStatus === 'celiskili').length;

  const report: LabRunReport = {
    id: makeId('lab'),
    timestamp: now,
    accuracyPercent,
    correctCount,
    totalCount: benchmarkItems.length,
    measuredErrorRate,
    errorsCorrectedCount: prevState.errorsCorrectedCount,
    newlyVerifiedCount,
    contradictionCount,
    details,
  };

  const nextTrainingHistory = [
    ...prevState.trainingHistory,
    {
      epoch: prevState.totalEpochs,
      timestamp: now,
      vocabularySize: Object.keys(concepts).length,
      edgeCount: edges.length,
      avgConfidence:
        Object.values(concepts).reduce((s, c) => s + c.confidence, 0) /
        Math.max(1, Object.keys(concepts).length),
      networkDensity: Math.min(1, edges.length / Math.max(1, Object.keys(concepts).length * 2.5)),
      measuredErrorRate,
      benchmarkAccuracy: accuracyPercent,
      inferredCount: 0,
      prunedCount: 0,
      alignedPairs: 0,
    },
  ];

  return {
    state: {
      ...stateDraft,
      labReports: [...prevState.labReports, report].slice(-40),
      trainingHistory: nextTrainingHistory.slice(-140),
      updatedAt: now,
    },
    report,
  };
}

// Detect genuine logical contradictions inside the semantic memory graph
export function detectContradictions(prevState: KozaMemoryState): {
  state: KozaMemoryState;
  conflictsFound: number;
} {
  const now = Date.now();
  const edges = prevState.edges.map((e) => ({...e}));
  const experiences = [...prevState.experiences];
  let conflictsFound = 0;

  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const a = edges[i];
      const b = edges[j];
      const samePair =
        (a.source === b.source && a.target === b.target) ||
        (a.source === b.target && a.target === b.source);
      if (!samePair) continue;

      const isConflict =
        (a.relation === 'opposite' && (b.relation === 'is_a' || b.relation === 'means' || b.relation === 'relates_to')) ||
        (b.relation === 'opposite' && (a.relation === 'is_a' || a.relation === 'means' || a.relation === 'relates_to'));

      if (isConflict) {
        if (a.verificationStatus !== 'celiskili' || b.verificationStatus !== 'celiskili') {
          a.verificationStatus = 'celiskili';
          b.verificationStatus = 'celiskili';
          a.conflictWithId = b.id;
          b.conflictWithId = a.id;
          conflictsFound += 1;
          const sLabel = prevState.concepts[a.source]?.label || a.source;
          const tLabel = prevState.concepts[a.target]?.label || a.target;
          experiences.push({
            id: makeId('conf'),
            kind: 'celiski_tespit',
            summary: `Çelişki: "${sLabel}" ve "${tLabel}" hem "${a.relation}" hem "${b.relation}" olarak kayıtlı.`,
            conceptIds: [a.source, a.target],
            timestamp: now,
            resolved: false,
          });
        }
      }
    }
  }

  return {
    state: {
      ...prevState,
      edges,
      experiences,
      updatedAt: now,
    },
    conflictsFound,
  };
}

export function resolveContradiction(
  prevState: KozaMemoryState,
  edgeId: string,
  action: 'keep' | 'reject',
): KozaMemoryState {
  const now = Date.now();
  const targetEdge = prevState.edges.find((e) => e.id === edgeId);
  if (!targetEdge) return prevState;

  let edges: SynapticEdge[] = prevState.edges.map((e) => ({...e}));
  const experiences = [...prevState.experiences];
  let errorsCorrectedCount = prevState.errorsCorrectedCount;

  if (action === 'reject') {
    edges = edges.filter((e) => e.id !== edgeId);
    if (targetEdge.conflictWithId) {
      const other = edges.find((e) => e.id === targetEdge.conflictWithId);
      if (other) {
        other.verificationStatus = 'dogrulandi';
        other.conflictWithId = undefined;
      }
    }
    errorsCorrectedCount += 1;
    experiences.push({
      id: makeId('res'),
      kind: 'celiski_cozum',
      summary: `Çelişkili bağ kaldırıldı ve doğru bağ doğrulandı (${targetEdge.source} ↔ ${targetEdge.target}).`,
      conceptIds: [targetEdge.source, targetEdge.target],
      timestamp: now,
      resolved: true,
    });
  } else {
    const keep = edges.find((e) => e.id === edgeId);
    if (keep) {
      keep.verificationStatus = 'dogrulandi';
      keep.conflictWithId = undefined;
    }
    if (targetEdge.conflictWithId) {
      edges = edges.filter((e) => e.id !== targetEdge.conflictWithId);
    }
    errorsCorrectedCount += 1;
    experiences.push({
      id: makeId('res'),
      kind: 'celiski_cozum',
      summary: `Doğru bağ onaylandı, karşıt çelişkili bağ silindi (${targetEdge.source} ↔ ${targetEdge.target}).`,
      conceptIds: [targetEdge.source, targetEdge.target],
      timestamp: now,
      resolved: true,
    });
  }

  return {
    ...prevState,
    edges,
    experiences,
    errorsCorrectedCount,
    updatedAt: now,
  };
}

// SM-2 spaced repetition review queue
export function getDueReviewEdges(state: KozaMemoryState): SynapticEdge[] {
  const now = Date.now();
  return state.edges
    .filter((e) => e.origin !== 'otomatik' && (e.nextReviewAt <= now || e.verificationStatus === 'celiskili'))
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt)
    .slice(0, 12);
}

export function recordEdgeReview(
  prevState: KozaMemoryState,
  edgeId: string,
  remembered: boolean,
): KozaMemoryState {
  const now = Date.now();
  const edges = prevState.edges.map((e) => {
    if (e.id !== edgeId) return e;
    if (remembered) {
      const nextInterval = Math.min(720, Math.max(6, Math.round(e.reviewIntervalHours * e.easeFactor)));
      return {
        ...e,
        verificationStatus: 'dogrulandi' as const,
        correctStreak: e.correctStreak + 1,
        reviewIntervalHours: nextInterval,
        easeFactor: Math.min(3.2, Number((e.easeFactor + 0.1).toFixed(2))),
        nextReviewAt: now + nextInterval * 3600 * 1000,
        weight: Math.min(1.0, e.weight + 0.05),
        myelination: Math.min(1.0, e.myelination + 0.04),
        lastActivatedAt: now,
      };
    } else {
      return {
        ...e,
        verificationStatus: 'duzeltildi' as const,
        correctStreak: 0,
        lapses: e.lapses + 1,
        reviewIntervalHours: 1,
        easeFactor: Math.max(1.3, Number((e.easeFactor - 0.2).toFixed(2))),
        nextReviewAt: now + 3600 * 1000,
        weight: Math.max(0.15, e.weight - 0.06),
        lastActivatedAt: now,
      };
    }
  });

  const experiences = remembered
    ? prevState.experiences
    : [
        ...prevState.experiences,
        {
          id: makeId('lap'),
          kind: 'duzeltme' as const,
          summary: `Tekrar sırasında unutulan bağ işaretlendi: ${edgeId}`,
          conceptIds: [],
          timestamp: now,
          resolved: false,
        },
      ];

  return {
    ...prevState,
    edges,
    experiences,
    errorsCorrectedCount: remembered ? prevState.errorsCorrectedCount : prevState.errorsCorrectedCount + 1,
    updatedAt: now,
  };
}

// Merge near-duplicate concepts safely (same stem or very close normalized spelling)
export function mergeDuplicateConcepts(prevState: KozaMemoryState): {
  state: KozaMemoryState;
  mergedCount: number;
} {
  const concepts = {...prevState.concepts};
  let edges = prevState.edges.map((e) => ({...e}));
  const list = Object.values(concepts).sort((a, b) => b.frequency - a.frequency);
  const removed = new Set<string>();
  let mergedCount = 0;

  for (let i = 0; i < list.length; i++) {
    const keep = list[i];
    if (removed.has(keep.id)) continue;
    for (let j = i + 1; j < list.length; j++) {
      const dup = list[j];
      if (removed.has(dup.id)) continue;
      const sameFold = keep.normalized === dup.normalized;
      const nearExact =
        keep.normalized.length >= 5 &&
        dup.normalized.length >= 5 &&
        normalizedSimilarity(keep.normalized, dup.normalized) >= 0.9;
      if (sameFold || nearExact) {
        keep.frequency += dup.frequency;
        keep.notes = Array.from(new Set([...keep.notes, ...dup.notes])).slice(0, 8);
        keep.senses = [...keep.senses, ...dup.senses].slice(0, 6);
        edges = edges
          .map((e) => ({
            ...e,
            source: e.source === dup.id ? keep.id : e.source,
            target: e.target === dup.id ? keep.id : e.target,
          }))
          .filter((e) => e.source !== e.target);
        delete concepts[dup.id];
        removed.add(dup.id);
        mergedCount += 1;
      }
    }
  }

  return {
    state: {
      ...prevState,
      concepts,
      edges,
      updatedAt: Date.now(),
    },
    mergedCount,
  };
}

// Offline Autonomous Research Analyzer: extracts subtopics, unknown concepts, hypotheses, and conflicts from pasted/uploaded notes
export function analyzeResearchSource(
  prevState: KozaMemoryState,
  topic: string,
  sourceText: string,
): {state: KozaMemoryState; report: ResearchReport} {
  const now = Date.now();
  const sentences = sourceText
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);

  const freqMap: Record<string, number> = {};
  const unknownSet = new Set<string>();
  const hypotheses: ResearchReport['candidateHypotheses'] = [];
  const contradictionsFound: string[] = [];

  for (const s of sentences) {
    const tokens = tokenizeRaw(s).filter((t) => {
      const f = foldTurkish(t);
      return f.length >= 4 && !TURKISH_STOPWORDS.has(f);
    });
    for (const t of tokens) {
      const f = foldTurkish(t);
      freqMap[f] = (freqMap[f] || 0) + 1;
      if (!prevState.concepts[f]) {
        unknownSet.add(t.toLocaleLowerCase('tr-TR'));
      }
    }

    // Simple evidence-backed hypothesis extraction
    const isA = s.match(/([a-zA-ZçğıöşüÇĞİÖŞÜ]{3,24})\s+bir\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{3,24}?)(?:['’]?(?:dir|dır|dur|dür|tir|tır|tur|tür))?(?:\s|$)/i);
    if (isA) {
      hypotheses.push({
        source: isA[1].toLocaleLowerCase('tr-TR'),
        relation: 'is_a',
        target: isA[2].toLocaleLowerCase('tr-TR'),
        evidence: s,
      });
    }
    const causes = s.match(/([a-zA-ZçğıöşüÇĞİÖŞÜ]{3,24})\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{3,24})\s+(?:oluşturur|üretir|sağlar|tetikler|neden olur)/i);
    if (causes) {
      hypotheses.push({
        source: causes[1].toLocaleLowerCase('tr-TR'),
        relation: 'triggers',
        target: causes[2].toLocaleLowerCase('tr-TR'),
        evidence: s,
      });
    }

    // Check against known opposite edges
    for (const e of prevState.edges) {
      if (e.relation !== 'opposite') continue;
      const sf = foldTurkish(s);
      const a = prevState.concepts[e.source]?.normalized;
      const b = prevState.concepts[e.target]?.normalized;
      if (a && b && sf.includes(a) && sf.includes(b) && sf.includes('aynı')) {
        contradictionsFound.push(
          `"${s.slice(0, 80)}" ifadesi mevcut "${a} ↔ ${b} (zıttıdır)" bilgisiyle çelişebilir.`,
        );
      }
    }
  }

  const subtopics = Object.entries(freqMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w);

  const report: ResearchReport = {
    id: makeId('resrep'),
    topic: topic.trim() || 'Genel araştırma',
    timestamp: now,
    subtopics,
    unknownConcepts: Array.from(unknownSet).slice(0, 14),
    candidateHypotheses: hypotheses.slice(0, 10),
    contradictionsFound,
    sourceExcerptCount: sentences.length,
    summary: `"${topic.trim() || 'Kaynak'}" için ${sentences.length} cümle tarandı: ${subtopics.length} alt başlık, ${unknownSet.size} yeni kavram ve ${hypotheses.length} sınanabilir hipotez bulundu.`,
  };

  const experiences: ExperienceRecord[] = [
    ...prevState.experiences,
    {
      id: makeId('expre'),
      kind: 'arastirma',
      summary: report.summary,
      conceptIds: subtopics.slice(0, 4),
      timestamp: now,
      resolved: true,
    },
  ];

  return {
    state: {
      ...prevState,
      researchReports: [...prevState.researchReports, report].slice(-25),
      experiences,
      updatedAt: now,
    },
    report,
  };
}

export interface DailyJournalSummary {
  dateLabel: string;
  learnedConceptsToday: string[];
  verifiedEdgesToday: number;
  conflictsOpen: number;
  errorsCorrected: number;
  weakTopics: string[];
  nextFocusSuggestion: string;
}

export function buildDailyJournal(state: KozaMemoryState): DailyJournalSummary {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const cutoff = startOfDay.getTime();

  const learnedConceptsToday = Object.values(state.concepts)
    .filter((c) => c.origin !== 'cekirdek' && c.createdAt >= cutoff)
    .map((c) => c.label)
    .slice(0, 16);

  const verifiedEdgesToday = state.edges.filter(
    (e) => e.verificationStatus === 'dogrulandi' && e.lastActivatedAt >= cutoff,
  ).length;

  const conflictsOpen = state.edges.filter((e) => e.verificationStatus === 'celiskili').length;

  const failedItems = state.benchmarkItems
    .filter((b) => b.lastCorrect === false)
    .map((b) => b.subjectLabel);
  const unverifiedSeeds = Object.values(state.concepts)
    .filter((c) => c.category === 'tohum' && c.verificationStatus !== 'dogrulandi')
    .slice(0, 5)
    .map((c) => c.label);

  const weakTopics = Array.from(new Set([...failedItems, ...unverifiedSeeds])).slice(0, 6);

  const nextFocusSuggestion =
    conflictsOpen > 0
      ? `Önce Laboratuvar sekmesindeki ${conflictsOpen} açık çelişkiyi çöz.`
      : weakTopics.length > 0
        ? `Yarın "${weakTopics[0]}" kavramı için kaynaklı bir açıklama ve test sorusu ekle.`
        : 'Mevcut testler dengeli görünüyor; Araştırma modülüyle yeni bir konu besleyebilirsin.';

  return {
    dateLabel: new Date().toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
    learnedConceptsToday,
    verifiedEdgesToday,
    conflictsOpen,
    errorsCorrected: state.errorsCorrectedCount,
    weakTopics,
    nextFocusSuggestion,
  };
}
