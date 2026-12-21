import {detectCrossSourceContradictions} from '../researchAgent';
import {foldTurkish, tokenizeRaw, TURKISH_STOPWORDS} from '../turkishNlp';
import {WebSourceRecord} from '../types';
import {filterRelevantSources, runMultiSourceWebSearch} from '../webSearchAdapters';
import {perceiveInput, normalizeEntityKey, textMentionsConcept} from './acraPerception';
import {runBasliderAcra} from './basliderCore';
import {
  evaluateTurkishSentenceQuality,
  runRapidWordIndexAndDispatch,
  synthesizeTopicAnswer,
} from './acraLanguageSynthesis';
import {ACRA_AGENT_PROFILES} from './acraAgentRegistry';
import {runMandatoryAnswerGatekeeper} from './acraGatekeeper';
import {
  AcraIgnoranceReport,
  AcraInferenceRecord,
  AcraLiveProgress,
  AcraMemoryState,
  AcraProposition,
  AcraRule,
  AutonomousKnowledgeTrace,
  DepotKnowledgePacket,
  DepotManifest,
  KnowledgeCategory,
  VerifiedDeliveryRecord,
} from './types';

export type WebSearchExecutor = (
  query: string,
) => Promise<{sources: WebSourceRecord[]; errors: string[]}>;

const AGENT_NAMES: Record<string, string> = Object.fromEntries(
  Object.values(ACRA_AGENT_PROFILES).map((p) => [p.id, p.name]),
);

function makePipeId(prefix: string, n: number): string {
  return `${prefix}-${Date.now().toString(36)}-${n}`;
}

/**
 * Adds only audited, evidence-backed deductions to a synthesized memory answer.
 * Stored source prose remains evidence; it is not itself treated as the agent's reasoning.
 */
export function appendAuditedReasoning(
  answer: string,
  inferences: AcraInferenceRecord[],
): string {
  const supported = inferences
    .filter((item) => item.auditStatus === 'onaylandi' && item.evidenceTrail.length > 0 && item.conclusionText.trim().length > 0)
    .filter((item, index, all) => all.findIndex((candidate) => candidate.conclusionText === item.conclusionText) === index)
    .slice(0, 4);

  if (supported.length === 0) return answer;
  return [
    answer.trim(),
    '',
    'Koza’nın kanıta dayalı çıkarımları:',
    ...supported.map((item) => `• ${item.conclusionText} (dayanak: ${item.ruleUsed}; güven: ${Math.round(item.confidence * 100)}%)`),
  ].join('\n');
}

/**
 * Extracts clean topic subject from questions like "Elma nedir?", "Kuantum dolanıklık nasıl çalışır?", etc.
 */
export function extractTargetTopicFromInput(rawInput: string): {
  topic: string;
  conceptKey: string;
  isDefinitionalOrExploratory: boolean;
} {
  const cleaned = rawInput.trim().replace(/[?!.]+$/g, '').trim();
  const f = foldTurkish(cleaned);

  const defMatch = cleaned.match(
    /^(.+?)\s+(?:nedir|ne demek|ne demektir|kimdir|nasıl çalışır|nasil calisir|ne işe yarar|ne ise yarar|hakkında bilgi ver|hakkinda bilgi ver|hakkında|hakkinda|nasıl oluşur|nasil olusur)$/i,
  );
  if (defMatch && defMatch[1].trim().length >= 2) {
    const topic = defMatch[1].trim();
    return {
      topic,
      conceptKey: normalizeEntityKey(topic),
      isDefinitionalOrExploratory: true,
    };
  }

  const words = tokenizeRaw(cleaned).filter((w) => !TURKISH_STOPWORDS.has(foldTurkish(w)));
  const isSingleBareTerm = words.length === 1 && !/\d/.test(words[0]);
  const isDiagnosticOrAnalyticalPrompt =
    /\b(ne olmus olabilir|neden olmus|kac |kaç |hesapla|kodu yaz|python|dil bilgisi|analiz et|bulun)\b/i.test(
      f,
    );
  const isQuestionOnly =
    rawInput.includes('?') &&
    !isDiagnosticOrAnalyticalPrompt &&
    !/\b(tum|butun|her|hicbir|ise|olursa|artarsa|veya)\b/i.test(f);

  const topic = words.slice(0, 3).join(' ') || cleaned;
  return {
    topic,
    conceptKey: normalizeEntityKey(topic),
    isDefinitionalOrExploratory: isSingleBareTerm || isQuestionOnly,
  };
}

/**
 * Determines which authoritative specialist agent is responsible for a domain/topic.
 */
export function classifyKnowledgeCategory(text: string): {
  category: KnowledgeCategory;
  agentId: string;
  agentName: string;
  reason: string;
} {
  const f = foldTurkish(text);

  if (/\b(python|algoritma|def |class |import |fonksiyon|kod|yazilim|veri yapisi|karmasiklik|bfs|yigin)\b/i.test(f)) {
    return {
      category: 'kod_algoritma',
      agentId: 'acra-uzman-python',
      agentName: AGENT_NAMES['acra-uzman-python'],
      reason: 'Yazılım/algoritma içeriği 5’li Python Mühendislik Ekibine ayrıldı.',
    };
  }
  if (/\b(dil bilgisi|dilbilgisi|hece|kok|ek|fiilimsi|unlu uyumu|ozne|yuklem|etimoloji|sozcuk|imla)\b/i.test(f)) {
    return {
      category: 'dil_yapi',
      agentId: 'acra-uzman-dilbilgisi',
      agentName: AGENT_NAMES['acra-uzman-dilbilgisi'],
      reason: 'Dil yapısı/morfoloji bulgusu Türkçe Dil Bilgisi Uzmanına ayrıldı.',
    };
  }
  if (/\b(hata|risk|ariza|yavaslama|kesinti|onlem|strateji|tehlike|hastalik|korunma|saldiri)\b/i.test(f)) {
    return {
      category: 'sistem_strateji',
      agentId: 'acra-uzman-strateji',
      agentName: AGENT_NAMES['acra-uzman-strateji'],
      reason: 'Risk/strateji/önlem bilgisi Kök Neden & Strateji Uzmanına ayrıldı.',
    };
  }
  if (/(%\s*\d+|\d+\s*(kcal|kalori|gram|mg|kg|litre|derece|yil|milyon|milyar|oran|yuzde|adet|kat))/i.test(f)) {
    return {
      category: 'nicel_veri',
      agentId: 'acra-uzman-matematik',
      agentName: AGENT_NAMES['acra-uzman-matematik'],
      reason: 'Ölçüm/nicel veri paketi Nicel Mantık & Denklem Uzmanına ayrıldı.',
    };
  }
  if (/\b(tum |her |eger |ise |neden olur|yol acar|sonucunda|kosuluyla|sinifina girer)\b/i.test(f)) {
    return {
      category: 'mantik_kural',
      agentId: 'acra-uzman-mantik',
      agentName: AGENT_NAMES['acra-uzman-mantik'],
      reason: 'Kural/koşul/nedensellik yapısı Mantık & Tutarlılık Uzmanına ayrıldı.',
    };
  }
  return {
    category: 'tanim_kavram',
    agentId: 'acra-uzman-anlam',
    agentName: AGENT_NAMES['acra-uzman-anlam'],
    reason: 'Kavramsal tanım ve özellik bilgisi Derin Anlam & Kavram Uzmanına ayrıldı.',
  };
}

/**
 * Step 1: Checks whether Başlider & Specialists actually know the concept in Verified Semantic Memory.
 * If NOT, produces an honest "Bunu bilmiyorum" + "Neden bilmiyorum?" diagnosis naming the needy agent!
 */
export function detectKnowledgeGap(
  rawInput: string,
  memory: AcraMemoryState,
): AcraIgnoranceReport | null {
  const {topic, conceptKey, isDefinitionalOrExploratory} = extractTargetTopicFromInput(rawInput);
  if (!isDefinitionalOrExploratory || !conceptKey || conceptKey.length < 2) {
    return null;
  }

  // Check if a numeric/arithmetic/ratio answer or multi-premise observation problem already drives reasoning locally
  const quickPercept = perceiveInput(rawInput);
  if (
    quickPercept.numericExpressions.length > 0 ||
    quickPercept.rules.length > 0 ||
    quickPercept.propositions.length >= 2
  ) {
    return null;
  }

  const topicTag = `topic:${conceptKey}`;
  // Check Verified Semantic Memory for direct facts or rules matching this topic
  const matchingFacts = memory.semantic.facts.filter(
    (f) =>
      f.auditStatus === 'onaylandi' &&
      (f.subject === conceptKey ||
        f.object === conceptKey ||
        f.evidenceIds.includes(topicTag) ||
        foldTurkish(f.rawText).includes(conceptKey)),
  );
  const matchingRules = memory.semantic.rules.filter(
    (r) =>
      r.auditStatus === 'onaylandi' &&
      (foldTurkish(r.antecedent.object).includes(conceptKey) ||
        foldTurkish(r.rawText).includes(conceptKey)),
  );

  if (matchingFacts.length > 0 || matchingRules.length > 0) {
    return null;
  }

  const targetOwner = classifyKnowledgeCategory(rawInput);
  return {
    isUnknown: true,
    targetTopic: topic,
    targetConceptKey: conceptKey,
    honestStatement: `Ben bunu bilmiyorum, bunu öğrenmeliyim: "${topic}" hakkında yanıt verebilmem için doğrulanmış bilgim yok.`,
    whyUnknown: [
      `Semantik bellekte "${topic}" kavramına ait 0 doğrulanmış olgu ve 0 kural bulunuyor.`,
      `Sorumlu birim (${targetOwner.agentName}) henüz bu konuda kaynaklı veri paketi almadı.`,
      `Tahmin yürütmek yerine hızlı otonom web araştırması, Taramacı kelime listeleme, Depo dağıtımı ve Çift Doğrulama başlatılıyor.`,
    ],
    missingForAgentId: targetOwner.agentId,
    missingForAgentName: targetOwner.agentName,
  };
}

/**
 * Step 2: Depo & Dağıtım Ajanı (Depot Intake & Routing Agent)
 * Parses researched external documents into structured atomic knowledge packets
 * and assigns each packet to the exact authoritative specialist agent.
 */
export function runDepotIntakeRouter(
  topic: string,
  sources: WebSourceRecord[],
  options?: {simulateMisrouteFirstPacket?: boolean},
): DepotManifest {
  const packets: DepotKnowledgePacket[] = [];
  const conceptKey = normalizeEntityKey(topic);
  let seq = 1;

  for (const src of sources) {
    // Protect common taxonomic/academic abbreviations & decimal numbers before sentence splitting
    const protectedExcerpt = src.excerpt
      .replace(/\b(Mill|L|Dr|Prof|vb|vs|ör|bkz|sf|st)\./gi, '$1§DOT§')
      .replace(/(\d)\.(\d)/g, '$1§DOT§$2');
    const rawSentences = protectedExcerpt
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.replace(/§DOT§/g, '.').trim())
      .filter((s) => {
        if (s.length < 18 || s.length > 360) return false;
        const f = foldTurkish(s);
        if (/baslikli akademik calisma|may refer to|anlam ayrimi/i.test(f)) return false;
        // Drop bare verbless parenthetical titles like "Ayva (Cydonia oblonga)." before storing
        const qCheck = evaluateTurkishSentenceQuality(s, topic);
        if (qCheck.isFragment && !qCheck.repairedSentence) return false;
        return true;
      })
      .slice(0, 5);

    for (const sent of rawSentences) {
      const target = classifyKnowledgeCategory(sent);
      const perc = perceiveInput(sent);

      const topicTag = `topic:${conceptKey || normalizeEntityKey(src.title)}`;
      const extractedProps: AcraProposition[] = perc.propositions
        .filter((p) => {
          // Keep full contradiction-detection triples, but replace broken chopped rawText with full sentence
          return p.subject && p.object;
        })
        .map((p, idx) => {
          const pVerdict = evaluateTurkishSentenceQuality(p.rawText, topic);
          return {
            ...p,
            rawText: pVerdict.isValid ? p.rawText : sent,
            id: makePipeId(`dprop-${seq}`, idx),
            evidenceIds: [`src:${src.id}`, src.url, topicTag],
            confidence: Number(Math.min(0.95, Math.max(0.65, src.credibilityScore / 100)).toFixed(2)),
          };
        });

      const hasFullSentenceProp = extractedProps.some((ep) => ep.rawText === sent);
      if (extractedProps.length === 0 || !hasFullSentenceProp) {
        extractedProps.unshift({
          id: makePipeId(`dprop-${seq}`, 99),
          subject: conceptKey || normalizeEntityKey(src.title),
          relation: 'definition_fact',
          object: sent,
          polarity: 1,
          quantifier: 'tekil',
          rawText: sent,
          source: 'girdi',
          evidenceIds: [`src:${src.id}`, src.url, topicTag],
          confidence: Number(Math.min(0.94, Math.max(0.68, src.credibilityScore / 100)).toFixed(2)),
          auditStatus: 'bekliyor',
        });
      }

      const extractedRules: AcraRule[] = perc.rules.map((r, idx) => ({
        ...r,
        id: makePipeId(`drule-${seq}`, idx),
        confidence: Number(Math.min(0.92, Math.max(0.68, src.credibilityScore / 100)).toFixed(2)),
      }));

      // Optional test hook to demonstrate Delivery Verifier catching & fixing a misrouted packet
      const useMisroute = Boolean(options?.simulateMisrouteFirstPacket) && seq === 1;
      const misroutedId =
        target.agentId === 'acra-uzman-python' ? 'acra-uzman-dilbilgisi' : 'acra-uzman-python';

      packets.push({
        id: makePipeId('pkt', seq++),
        category: target.category,
        rawText: sent,
        sourceTitle: src.title,
        sourceUrl: src.url,
        credibilityScore: src.credibilityScore,
        assignedAgentId: useMisroute ? misroutedId : target.agentId,
        assignedAgentName: useMisroute ? AGENT_NAMES[misroutedId] : target.agentName,
        expectedAgentId: target.agentId,
        extractedPropositions: extractedProps,
        extractedRules,
        routingReason: target.reason,
      });
    }
  }

  return {
    depotAgentName: 'Depo & Dağıtım Ajanı',
    verifierAgentName: 'Bilgi & Teslimat Doğrulama Ajanı',
    totalPacketsExtracted: packets.length,
    deliveredCount: 0,
    rejectedCount: 0,
    reroutedCount: 0,
    packets,
    verifications: [],
    crossSourceWarnings: detectCrossSourceContradictions(sources),
  };
}

/**
 * Step 3: Bilgi & Teslimat Doğrulama Ajanları (Content Truth + Routing Integrity Gate)
 * 1) Audits content credibility, URL provenance, and contradicts vs semantic memory.
 * 2) Audits routing integrity ("doğru ajana doğru bilgi mi gitti?"): detects & repairs misroutes,
 *    and issues explicit specialist delivery receipt ('teslim_alindi' vs 'iade_edildi').
 */
export function verifyDepotDispatchesAndDeliver(
  manifest: DepotManifest,
  prevMemory: AcraMemoryState,
): {
  verifiedManifest: DepotManifest;
  nextMemory: AcraMemoryState;
  acceptedFacts: AcraProposition[];
  acceptedRules: AcraRule[];
} {
  const verifications: VerifiedDeliveryRecord[] = [];
  const acceptedFacts: AcraProposition[] = [];
  const acceptedRules: AcraRule[] = [];
  const existingFacts = [...prevMemory.semantic.facts];
  const existingRules = [...prevMemory.semantic.rules];
  const existingFactKeys = new Set(
    existingFacts.map((f) => `${f.subject}|${f.relation}|${foldTurkish(f.object)}|${f.polarity}`),
  );
  const existingRuleKeys = new Set(existingRules.map((r) => foldTurkish(r.rawText)));

  let deliveredCount = 0;
  let rejectedCount = 0;
  let reroutedCount = 0;

  for (const pkt of manifest.packets) {
    const lowCredibility = pkt.credibilityScore < 40 || !pkt.sourceUrl;

    // Contradiction check against already-verified semantic knowledge or previously accepted packets in this batch
    const conflictFact = pkt.extractedPropositions.find((ep) => {
      const epObjNorm = normalizeEntityKey(ep.object);
      return [...existingFacts, ...acceptedFacts].some((kf) => {
        if (kf.subject !== ep.subject || kf.polarity === ep.polarity) return false;
        const kfObjNorm = normalizeEntityKey(kf.object);
        const sameObj =
          foldTurkish(kf.object) === foldTurkish(ep.object) ||
          (epObjNorm.length >= 3 && kfObjNorm === epObjNorm);
        return (
          sameObj &&
          (kf.relation === ep.relation ||
            ((kf.relation === 'has_property' || kf.relation === 'occurs_state') &&
              (ep.relation === 'has_property' || ep.relation === 'occurs_state')))
        );
      });
    });

    if (lowCredibility || conflictFact) {
      rejectedCount += 1;
      verifications.push({
        packetId: pkt.id,
        agentId: pkt.assignedAgentId,
        agentName: pkt.assignedAgentName,
        category: pkt.category,
        contentStatus: 'reddedildi',
        routingStatus: 'dogru_rota',
        deliveryReceipt: 'iade_edildi',
        verificationNote: conflictFact
          ? `Çelişki saptandı: "${pkt.rawText}" mevcut doğrulanmış olguyla ("${conflictFact.rawText}") çeliştiği için iade edildi.`
          : 'Kaynak güvenilirlik eşiği (<40) veya URL doğrulaması sağlanamadı.',
        summaryText: pkt.rawText,
        sourceTitle: pkt.sourceTitle,
        sourceUrl: pkt.sourceUrl,
      });
      continue;
    }

    // Routing Integrity Check: Verify assignedAgentId matches authoritative expectedAgentId
    let finalAgentId = pkt.assignedAgentId;
    let finalAgentName = pkt.assignedAgentName;
    let routingStatus: VerifiedDeliveryRecord['routingStatus'] = 'dogru_rota';

    if (pkt.assignedAgentId !== pkt.expectedAgentId) {
      reroutedCount += 1;
      routingStatus = 'yeniden_yonlendirildi';
      finalAgentId = pkt.expectedAgentId;
      finalAgentName = AGENT_NAMES[pkt.expectedAgentId] || pkt.assignedAgentName;
      pkt.assignedAgentId = finalAgentId;
      pkt.assignedAgentName = finalAgentName;
    }

    // Promote verified content with 'onaylandi' status & 'semantik_bellek' source
    for (const p of pkt.extractedPropositions) {
      const approvedProp: AcraProposition = {
        ...p,
        source: 'semantik_bellek',
        auditStatus: 'onaylandi',
      };
      const key = `${approvedProp.subject}|${approvedProp.relation}|${foldTurkish(approvedProp.object)}|${approvedProp.polarity}`;
      if (!existingFactKeys.has(key)) {
        existingFactKeys.add(key);
        acceptedFacts.push(approvedProp);
      }
    }
    for (const r of pkt.extractedRules) {
      const approvedRule: AcraRule = {
        ...r,
        source: 'semantik_bellek',
        auditStatus: 'onaylandi',
      };
      const rKey = foldTurkish(approvedRule.rawText);
      if (!existingRuleKeys.has(rKey)) {
        existingRuleKeys.add(rKey);
        acceptedRules.push(approvedRule);
      }
    }

    deliveredCount += 1;
    verifications.push({
      packetId: pkt.id,
      agentId: finalAgentId,
      agentName: finalAgentName,
      category: pkt.category,
      contentStatus: 'dogrulandi',
      routingStatus,
      deliveryReceipt: 'teslim_alindi',
      verificationNote:
        routingStatus === 'yeniden_yonlendirildi'
          ? `Rota hatası yakalandı ve doğru yetkili birime (${finalAgentName}) yönlendirilip teslim edildi.`
          : `İçerik ve kaynak (${pkt.sourceTitle}) doğrulandı; ${finalAgentName} teslim aldı.`,
      summaryText: pkt.rawText,
      sourceTitle: pkt.sourceTitle,
      sourceUrl: pkt.sourceUrl,
    });
  }

  const nextMemory: AcraMemoryState = {
    ...prevMemory,
    semantic: {
      facts: [...existingFacts, ...acceptedFacts].slice(-250),
      rules: [...existingRules, ...acceptedRules].slice(-150),
    },
    updatedAt: Date.now(),
  };

  return {
    verifiedManifest: {
      ...manifest,
      deliveredCount,
      rejectedCount,
      reroutedCount,
      verifications,
    },
    nextMemory,
    acceptedFacts,
    acceptedRules,
  };
}

async function defaultLiveWebSearch(
  query: string,
): Promise<{sources: WebSourceRecord[]; errors: string[]}> {
  // 1. Try direct browser CORS-friendly adapters (Wikipedia TR/EN, OpenAlex, Crossref)
  const direct = await runMultiSourceWebSearch(query, [
    'wikipedia_tr',
    'openalex',
    'crossref',
    'wikipedia_en',
  ]);
  if (direct.sources.length > 0) return direct;

  // 2. Fallback through Express backend proxy (/api/agent/search) if running in browser
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const resp = await fetch(`/api/agent/search?q=${encodeURIComponent(query)}`);
      if (resp.ok) {
        const data = (await resp.json()) as {sources?: WebSourceRecord[]; errors?: string[]};
        if (Array.isArray(data.sources) && data.sources.length > 0) {
          return {sources: data.sources, errors: data.errors || []};
        }
      }
    } catch {
      // ignore fallback errors
    }
  }
  return direct;
}

/**
 * Full End-to-End Autonomous Knowledge Loop:
 * 1) Checks local Verified Memory + Başlider reasoning.
 * 2) If unknown (e.g., "Elma nedir?"), honestly says "Bunu bilmiyorum" + explains WHY + identifies needy agent.
 * 3) Triggers real web search automation to retrieve sources.
 * 4) Depo Ajanı parses & routes knowledge packets by domain to authoritative specialists.
 * 5) Verification Agents validate facts & routing integrity (fixing any misroutes / blocking contradictions).
 * 6) Delivers verified knowledge to the ignorant agent & Semantic Memory, re-runs Başlider, and answers cleanly!
 */
export async function runAutonomousKnowledgePipeline(
  rawInput: string,
  prevMemory: AcraMemoryState,
  options?: {
    forceResearch?: boolean;
    selectedAgentIds?: string[];
    searchExecutor?: WebSearchExecutor;
    simulateMisrouteFirstPacket?: boolean;
    onProgress?: (progress: AcraLiveProgress) => void;
  },
): Promise<AutonomousKnowledgeTrace> {
  const emitProgress = (progress: AcraLiveProgress) => {
    try {
      options?.onProgress?.(progress);
    } catch {
      // ignore listener errors
    }
  };

  const {topic, conceptKey} = extractTargetTopicFromInput(rawInput);
  const ignoranceReport = detectKnowledgeGap(rawInput, prevMemory);

  // Immediately surface honest ignorance ("Ben bunu bilmiyorum, bunu öğrenmeliyim") BEFORE running web fetches!
  if (ignoranceReport) {
    emitProgress({
      input: rawInput,
      stage: 'bilinmiyor_arastiriliyor',
      honestStatement: ignoranceReport.honestStatement,
      whyUnknown: ignoranceReport.whyUnknown,
      missingForAgentName: ignoranceReport.missingForAgentName,
      steps: [
        {
          title: 'Bilgi Eksikliği Saptandı ("Ben bunu bilmiyorum")',
          detail: ignoranceReport.honestStatement,
          status: 'uyari',
        },
        {
          title: `"${topic}" İçin Hızlı Web Araştırması Başlatıldı`,
          detail: 'Vikipedi TR/EN ve bilimsel kaynaklar eşzamanlı taranıyor...',
          status: 'calisiyor',
        },
      ],
    });
  } else if (options?.forceResearch) {
    emitProgress({
      input: rawInput,
      stage: 'bilinmiyor_arastiriliyor',
      honestStatement: `"${topic}" için hızlı otonom araştırma ve Taramacı kelime dağıtımı başlatılıyor.`,
      whyUnknown: [],
      steps: [
        {
          title: `"${topic}" Doğrudan Web Araştırması`,
          detail: 'Gerçek kaynaklar taranıyor...',
          status: 'calisiyor',
        },
      ],
    });
  }

  const initialSession = runBasliderAcra(rawInput, prevMemory, {
    selectedAgentIds: options?.selectedAgentIds,
  });

  const steps: AutonomousKnowledgeTrace['pipelineSteps'] = [];

  // Case 1: Already known in Verified Memory or resolved locally without external research
  if (!options?.forceResearch && !ignoranceReport) {
    const topicTag = `topic:${conceptKey}`;
    const matchedSemantic = prevMemory.semantic.facts.filter(
      (f) =>
        f.auditStatus === 'onaylandi' &&
        (f.subject === conceptKey || f.evidenceIds.includes(topicTag)) &&
        textMentionsConcept(f.rawText, topic),
    );
    const localWordMap =
      matchedSemantic.length > 0
        ? runRapidWordIndexAndDispatch({
            input: rawInput,
            topic,
            corpusTexts: matchedSemantic.map((f) => f.rawText),
          })
        : null;
    // Always rebuild the answer from verified memory. New deductions are an additive,
    // explicitly labelled layer; they must never disable synthesis or be silently discarded.
    const syn =
      matchedSemantic.length > 0
        ? synthesizeTopicAnswer({
            topic,
            facts: matchedSemantic,
            rules: prevMemory.semantic.rules,
            memory: prevMemory,
            rapidWords: localWordMap || undefined,
          })
        : null;
    const draftSynthesized = appendAuditedReasoning(
      syn ? syn.formattedAnswer : initialSession.finalAnswer,
      initialSession.novelConclusions,
    );
    const gatePass = runMandatoryAnswerGatekeeper({
      input: rawInput,
      draftAnswer: draftSynthesized,
      topicHint: topic,
      perception: initialSession.perception,
      inferences: initialSession.inferences,
      hypotheses: initialSession.hypotheses,
      audit: initialSession.audit,
      memory: prevMemory,
    });
    const synthesized = gatePass.gatedAnswer;
    const synthProfile = ACRA_AGENT_PROFILES['acra-uzman-sentez'];
    const memoryFinalSession = syn
      ? {
          ...initialSession,
          finalAnswer: synthesized,
          gatekeeper: gatePass.gatekeeper,
          specialistContributions: [
            {
              agentId: synthProfile.id,
              agentName: synthProfile.name,
              codename: synthProfile.codename,
              version: synthProfile.version,
              domain: synthProfile.roleTitle,
              summary: `Semantik bellekteki ${matchedSemantic.length} doğrulanmış olgudan doğrudan yanıt kuruldu.`,
              proposedPropositions: [],
              proposedRules: [],
              findings: [
                syn.leadDefinition,
                ...syn.keyPoints,
                ...syn.exampleSentences.map((s) => `Örnek Cümle (${s.patternName}): "${s.sentence}"`),
              ],
              confidence: 0.95,
              auditStatus: 'onaylandi' as const,
            },
            ...initialSession.specialistContributions,
          ],
        }
      : {
          ...initialSession,
          finalAnswer: synthesized,
          gatekeeper: gatePass.gatekeeper,
        };

    steps.push({
      step: 1,
      actor: `${synthProfile.codename} → ${gatePass.gatekeeper.codename}`,
      title: 'Yerel Bellek & Zorunlu Kapı Onaylandı',
      detail: `${gatePass.gatekeeper.summary}`,
      status: 'tamamlandi',
    });

    return {
      triggeredResearch: false,
      phase: 'yerelden_bilindi',
      ignoranceReport: null,
      sourcesFound: [],
      rapidWordMap: localWordMap,
      depotManifest: null,
      deliveredToAgentId: null,
      deliveredToAgentName: null,
      synthesizedKnowledgeAnswer: synthesized,
      pipelineSteps: steps,
      initialSession,
      finalSession: memoryFinalSession,
    };
  }

  // Case 2: Unknown concept (or direct research requested)
  if (ignoranceReport) {
    steps.push({
      step: 1,
      actor: 'Başlider Çekirdek',
      title: 'Bilgi Eksikliği Saptandı ("Ben Bunu Bilmiyorum")',
      detail: `${ignoranceReport.honestStatement} İhtiyaç duyan birim: ${ignoranceReport.missingForAgentName}.`,
      status: 'uyari',
    });
  } else {
    steps.push({
      step: 1,
      actor: 'Araştırma Orkestratörü',
      title: `"${topic}" İçin Doğrudan Araştırma Başlatıldı`,
      detail: 'Çok kaynaklı gerçek web araması ve Depo dağıtım hattı tetiklendi.',
      status: 'tamamlandi',
    });
  }

  const searchFn = options?.searchExecutor || defaultLiveWebSearch;
  const fetchedSearchResult = await searchFn(topic);
  // A second, independent relevance barrier protects the pipeline even when a custom
  // adapter returns unrelated results. Unmatched material never reaches the depot.
  const searchResult = {
    sources: filterRelevantSources(topic, fetchedSearchResult.sources),
    errors: fetchedSearchResult.errors,
  };

  if (searchResult.sources.length === 0) {
    steps.push({
      step: 2,
      actor: 'Otonom Web Araştırmacısı',
      title: 'Kaynak Bulunamadı',
      detail:
        searchResult.errors.length > 0
          ? `Arama hatası: ${searchResult.errors[0]}`
          : 'Web adaptörlerinden doğrulanabilir kaynak dönmedi.',
      status: 'hata',
    });

    return {
      triggeredResearch: true,
      phase: 'kaynak_bulunamadi',
      ignoranceReport,
      sourcesFound: [],
      rapidWordMap: null,
      depotManifest: null,
      deliveredToAgentId: null,
      deliveredToAgentName: null,
      synthesizedKnowledgeAnswer: `${ignoranceReport?.honestStatement || 'Yeterli bilgi yok.'} Otonom araştırma şu an erişilebilir bir kaynak bulamadığı için uydurma yanıt üretilmedi.`,
      pipelineSteps: steps,
      initialSession,
      finalSession: initialSession,
    };
  }

  steps.push({
    step: 2,
    actor: 'Otonom Web Araştırmacısı',
    title: `${searchResult.sources.length} Gerçek Kaynak Bulundu`,
    detail: searchResult.sources
      .slice(0, 3)
      .map((s) => `${s.title} (${s.adapter} · ${s.credibilityScore}/100)`)
      .join(', '),
    status: 'tamamlandi',
  });

  // Step 2.5: Taramacı v5.5 — Rapid Word Indexing & Specialist Dispatch over retrieved sources
  const rapidWordMap = runRapidWordIndexAndDispatch({
    input: rawInput,
    topic,
    corpusTexts: searchResult.sources.map((s) => `${s.title}. ${s.excerpt}`),
    maxRoutes: 20,
  });

  emitProgress({
    input: rawInput,
    stage: 'kelime_tarama_dagitim',
    honestStatement: ignoranceReport?.honestStatement || `"${topic}" kaynakları inceleniyor.`,
    whyUnknown: ignoranceReport?.whyUnknown || [],
    missingForAgentName: ignoranceReport?.missingForAgentName,
    rapidWordMap,
    steps: [
      {
        title: 'Ben bunu bilmiyorum, öğrenmeliyim',
        detail: `${searchResult.sources.length} gerçek kaynak bulundu.`,
        status: 'tamamlandi',
      },
      {
        title: `Taramacı v5.5: ${rapidWordMap.uniqueWordsListed} Kelime Listelendi & Dağıtıldı`,
        detail: rapidWordMap.summary,
        status: 'tamamlandi',
      },
      {
        title: 'Depo Ayrıştırması & Çift Doğrulama',
        detail: 'Bilgiler doğrulanıp tutarlı cümleler kuruluyor...',
        status: 'calisiyor',
      },
    ],
  });

  // Step 3: Depo & Dağıtım Ajanı
  const rawManifest = runDepotIntakeRouter(topic, searchResult.sources, {
    simulateMisrouteFirstPacket: options?.simulateMisrouteFirstPacket,
  });
  const targetAgentsCount = new Set(rawManifest.packets.map((p) => p.assignedAgentId)).size;
  steps.push({
    step: 3,
    actor: `${rapidWordMap.codename} + ${rawManifest.depotAgentName}`,
    title: `${rawManifest.totalPacketsExtracted} Paket & ${rapidWordMap.uniqueWordsListed} Kelime Dağıtıldı`,
    detail: `Paketler ${targetAgentsCount} uzman ajana yönlendirildi (${rapidWordMap.elapsedMs} ms kelime tarama).`,
    status: 'tamamlandi',
  });

  // Step 4: Dual Verification (Truth + Routing Integrity)
  const {verifiedManifest, nextMemory, acceptedFacts} = verifyDepotDispatchesAndDeliver(
    rawManifest,
    prevMemory,
  );
  steps.push({
    step: 4,
    actor: verifiedManifest.verifierAgentName,
    title: `${verifiedManifest.deliveredCount} Paket Doğrulandı · ${verifiedManifest.reroutedCount} Rota Düzeltildi · ${verifiedManifest.rejectedCount} Reddedildi`,
    detail:
      verifiedManifest.rejectedCount > 0
        ? 'Çelişen veya düşük kaliteli iddialar engellendi; onaylananlar ilgili uzman ajanlara teslim edildi.'
        : 'Tüm onaylı paketlerin doğru uzman ajana gittiği teslim fişiyle doğrulandı.',
    status: 'tamamlandi',
  });

  // Step 5: Deliver directly to ignorant specialist & re-run Başlider
  const targetAgentId =
    ignoranceReport?.missingForAgentId ||
    verifiedManifest.verifications.find((v) => v.deliveryReceipt === 'teslim_alindi')?.agentId ||
    'acra-uzman-anlam';
  const targetAgentName = AGENT_NAMES[targetAgentId] || 'İlgili Uzman Ajan';

  const finalSession = runBasliderAcra(rawInput, nextMemory, {
    selectedAgentIds: options?.selectedAgentIds,
  });

  // Also record explicit autonomous acquisition episode
  const finalMemoryWithLesson: AcraMemoryState = {
    ...finalSession.memoryAfter,
    episodic: [
      {
        id: makePipeId('ep-auto', 1),
        timestamp: Date.now(),
        goal: rawInput.slice(0, 140),
        intent: finalSession.perception.intent,
        cyclesRun: finalSession.plan.cyclesRun,
        novelConclusionsCount: acceptedFacts.length + finalSession.novelConclusions.length,
        auditPassed: verifiedManifest.deliveredCount > 0,
        blockedFalseClaims: verifiedManifest.rejectedCount,
        overallConfidence: finalSession.overallConfidence,
        lessonLearned: `"${topic}" otonom araştırıldı; Taramacı ${rapidWordMap.uniqueWordsListed} kelimeyi dağıttı, Doğrulama ${verifiedManifest.deliveredCount} paketi "${targetAgentName}" birimine teslim etti.`,
      },
      ...finalSession.memoryAfter.episodic.slice(0, 49),
    ],
  };
  finalSession.memoryAfter = finalMemoryWithLesson;

  const syn =
    acceptedFacts.length > 0
      ? synthesizeTopicAnswer({
          topic,
          facts: acceptedFacts,
          rules: nextMemory.semantic.rules,
          memory: finalMemoryWithLesson,
          rapidWords: rapidWordMap,
        })
      : null;

  const draftKnowledgeAnswer = appendAuditedReasoning(
    syn ? syn.formattedAnswer : finalSession.finalAnswer,
    finalSession.novelConclusions,
  );
  const gatePass = runMandatoryAnswerGatekeeper({
    input: rawInput,
    draftAnswer: draftKnowledgeAnswer,
    topicHint: topic,
    perception: finalSession.perception,
    inferences: finalSession.inferences,
    hypotheses: finalSession.hypotheses,
    audit: finalSession.audit,
    memory: finalMemoryWithLesson,
  });
  const synthesizedKnowledgeAnswer = gatePass.gatedAnswer;
  finalSession.gatekeeper = gatePass.gatekeeper;

  const synthProf = ACRA_AGENT_PROFILES['acra-uzman-sentez'];
  if (syn) {
    finalSession.specialistContributions = [
      {
        agentId: synthProf.id,
        agentName: synthProf.name,
        codename: synthProf.codename,
        version: synthProf.version,
        domain: synthProf.roleTitle,
        summary: `"${topic}" hakkında ${syn.relevantFactCount} tam cümle ve ${rapidWordMap.uniqueWordsListed} kelime haritasıyla net yanıt kuruldu.`,
        proposedPropositions: [],
        proposedRules: [],
        findings: [
          `Ana Tanım: ${syn.leadDefinition}`,
          ...syn.keyPoints,
          ...syn.exampleSentences.map((s) => `Kurulan Örnek Cümle (${s.patternName}): "${s.sentence}"`),
        ],
        confidence: 0.95,
        auditStatus: 'onaylandi',
      },
      ...finalSession.specialistContributions.filter((c) => c.agentId !== synthProf.id),
    ];
  }

  steps.push({
    step: 5,
    actor: `${synthProf.codename} → ${gatePass.gatekeeper.codename}`,
    title: 'Ajana Teslim Edildi & Zorunlu Kapıdan Geçti',
    detail: `${acceptedFacts.length} doğrulanmış olgu "${targetAgentName}" birimine teslim edildi. ${gatePass.gatekeeper.summary}`,
    status: 'tamamlandi',
  });

  return {
    triggeredResearch: true,
    phase: ignoranceReport ? 'bilinmeyen_arastirildi' : 'dogrudan_arastirildi',
    ignoranceReport,
    sourcesFound: searchResult.sources.map((s) => ({
      title: s.title,
      url: s.url,
      adapter: s.adapter,
      credibilityScore: s.credibilityScore,
      excerpt: s.excerpt,
    })),
    rapidWordMap,
    depotManifest: verifiedManifest,
    deliveredToAgentId: targetAgentId,
    deliveredToAgentName: targetAgentName,
    synthesizedKnowledgeAnswer,
    pipelineSteps: steps,
    initialSession,
    finalSession: {
      ...finalSession,
      gatekeeper: gatePass.gatekeeper,
      finalAnswer: synthesizedKnowledgeAnswer,
    },
  };
}
