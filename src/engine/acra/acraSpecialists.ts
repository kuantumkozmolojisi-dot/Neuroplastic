import {analyzeTurkishGrammarAZ, runPythonCollaborativePipeline} from '../specialistBrains';
import {foldTurkish, tokenizeRaw, TURKISH_STOPWORDS} from '../turkishNlp';
import {
  AcraBlackboard,
  AcraMemoryState,
  AcraPerceptionResult,
  AcraProposition,
  AcraSpecialistContribution,
} from './types';
import {AcraEventBus, addPropositionToBlackboard} from './acraBlackboard';
import {ACRA_AGENT_PROFILES} from './acraAgentRegistry';
import {scoreAcraAgentRouting} from './acraAgentRouter';
import {normalizeEntityKey, textMentionsConcept} from './acraPerception';
import {
  compareWordsLexicalAndSemantic,
  constructTurkishSentencesForConcept,
  detectWordComparisonPairs,
  runRapidWordIndexAndDispatch,
} from './acraLanguageSynthesis';
import {runFormalLogicProver} from './acraFormalLogic';
import {runCspPuzzleSolver} from './acraConstraintSolver';
import {runDeepMathSolver} from './acraMathSolver';
import {analyzeKnowledgeAspectGap} from './acraAspectPlanner';
import {areNodesReachable, buildCausalGraph, nodesMatch, runCausalGraphAnalysis} from './acraCausalGraph';

/**
 * 7. UZMAN AJANLAR BAĞLANTI KATMANI (8 Expanded Zero-API Specialists via Event Bus & Blackboard):
 * - Mantık & Tutarlılık Uzmanı (güçlendirildi)
 * - Yüksek Mantık & Eşdeğerlik Uzmanı (yeni: karşıt olumlu, zincir boşluk teşhisi, tutarlılık)
 * - Derin Anlam & Kavram Uzmanı (Semantik Bellek bağlam ağacı eklendi)
 * - Nicel Mantık, Orantı & Denklem Uzmanı (lineer denklem ax+b=c eklendi)
 * - Kök Neden & Strateji Uzmanı (3 katmanlı tanı + test planı eklendi)
 * - A–Z Türkçe Dil Bilgisi Uzmanı
 * - Sözcük Özdeşliği & Cümle İnşa Uzmanı (yeni: sözcük karşılaştırma + cümle kurmayı öğrenme)
 * - 5'li Python Mühendislik Ekibi
 *
 * Specialists NEVER bypass the Independent Auditor: every proposal enters 'bekliyor'.
 */
export function runAcraSpecialists(params: {
  input: string;
  perception: AcraPerceptionResult;
  board: AcraBlackboard;
  bus: AcraEventBus;
  cycle: number;
  memory?: AcraMemoryState;
  selectedAgentIds?: string[];
}): AcraSpecialistContribution[] {
  const {input, perception, board, bus, cycle, memory, selectedAgentIds} = params;
  const contributions: AcraSpecialistContribution[] = [];
  const fInput = foldTurkish(input);
  const routingDecisions = scoreAcraAgentRouting(input, perception);
  const shouldRun = (id: string, defaultCond: boolean) => {
    if (selectedAgentIds && selectedAgentIds.length > 0) {
      return selectedAgentIds.includes(id);
    }
    const decision = routingDecisions.find((route) => route.agentId === id);
    return defaultCond || Boolean(decision?.selected);
  };

  // Specialist 0: Taramacı v5.5 — Fast Lexical Word-Listing & Specialist Distribution
  let rapidWordMap: ReturnType<typeof runRapidWordIndexAndDispatch> | undefined;
  if (shouldRun('acra-uzman-taramaci', true)) {
    rapidWordMap = runRapidWordIndexAndDispatch({
      input,
      topic: perception.entities[0],
      corpusTexts: board.propositions.slice(0, 6).map((p) => p.rawText),
      maxRoutes: 16,
    });
    const prof0 = ACRA_AGENT_PROFILES['acra-uzman-taramaci'];
    const tarFindings: string[] = [
      `Kavramlar (${rapidWordMap.buckets.kavramlar.length}): ${rapidWordMap.buckets.kavramlar.join(', ') || '—'}`,
      `Özellikler (${rapidWordMap.buckets.ozellikler.length}): ${rapidWordMap.buckets.ozellikler.join(', ') || '—'}`,
      `Eylem & Yüklemler (${rapidWordMap.buckets.eylemler.length}): ${rapidWordMap.buckets.eylemler.join(', ') || '—'}`,
      `Mantık & Nicel (${rapidWordMap.buckets.mantikVeNicel.length}): ${rapidWordMap.buckets.mantikVeNicel.join(', ') || '—'}`,
      ...rapidWordMap.dispatchRoutes
        .slice(0, 6)
        .map((r) => `Dağıtım: "${r.word}" (kök: ${r.root}) → ${r.targetAgentName}`),
    ];
    const contrib0: AcraSpecialistContribution = {
      agentId: prof0.id,
      agentName: prof0.name,
      codename: prof0.codename,
      version: prof0.version,
      domain: prof0.roleTitle,
      summary: rapidWordMap.summary,
      proposedPropositions: [],
      proposedRules: [],
      findings: tarFindings,
      confidence: 0.96,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib0);
    bus.publish(cycle, 'uzman_raporu', contrib0.agentName, contrib0.summary);
  }



  // Specialist 1: Logic & Consistency Auditor Expert
  if (
    shouldRun(
      'acra-uzman-mantik',
      perception.rules.length > 0 ||
        perception.propositions.length >= 2 ||
        perception.intent === 'dogrulama' ||
        perception.intent === 'cikarim_sorgusu',
    )
  ) {
    const logicFindings: string[] = [];
    const univCount = perception.rules.filter((r) => r.kind === 'taksonomi').length;
    const condCount = perception.rules.filter((r) => r.kind === 'kosul' || r.kind === 'nedensellik').length;
    const disjCount = perception.rules.filter((r) => r.kind === 'secenek').length;
    const threshCount = perception.rules.filter((r) => r.kind === 'esik').length;

    logicFindings.push(
      `Kural envanteri: ${univCount} tümel taksonomi, ${condCount} koşul/nedensellik, ${threshCount} eşik, ${disjCount} seçenek ayrıştırıldı.`,
    );
    if (condCount >= 2 && perception.propositions.length === 0) {
      logicFindings.push(
        'Öncül gözlem eksik ama zincirleme kurallar mevcut: Varsayımsal Kıyas (A ⇒ B ve B ⇒ C ⇒ A ⇒ C) devreye alındı.',
      );
    }
    if (perception.propositions.some((p) => p.polarity === -1) && perception.rules.length > 0) {
      logicFindings.push(
        'Olumsuz önerme tespit edildi: Modus Tollens (tersinden eleme) ve çelişki taraması etkin.',
      );
    }
    if (disjCount > 0) {
      logicFindings.push(
        'Ayrık seçenek (A veya B) saptandı: Bir taraf yanlışlandığında diğer seçenek zorunlu sonuç olarak çıkarılır.',
      );
    }
    // Hidden assumption / missing minor premise detector (2x depth)
    if (univCount > 0) {
      const u = perception.rules.find((r) => r.kind === 'taksonomi');
      const hasMatchingMinor =
        u &&
        perception.propositions.some(
          (p) =>
            p.relation === 'is_a' &&
            foldTurkish(p.object).includes(foldTurkish(u.antecedent.object)),
        );
      if (u && !hasMatchingMinor) {
        logicFindings.push(
          `Gizli Öncül Eksikliği: "${u.rawText}" tümel kuralından tekil sonuç çıkarmak için "X bir ${u.antecedent.object}'dir" minör öncülü gerekir.`,
        );
      }
    }
    // Cross-rule consistency & modus ponens / tollens readiness score
    const pairedAntecedentRules = perception.rules.filter((r) =>
      perception.propositions.some(
        (p) =>
          foldTurkish(p.rawText).includes(foldTurkish(r.antecedent.object)) ||
          foldTurkish(p.object).includes(foldTurkish(r.antecedent.object)),
      ),
    ).length;
    // Count unordered direct contradiction pairs ONCE (fixes (a,b)+(b,a) double-counting)
    let directContradictionPairs = 0;
    for (let i = 0; i < perception.propositions.length; i++) {
      const a = perception.propositions[i];
      for (let j = i + 1; j < perception.propositions.length; j++) {
        const b = perception.propositions[j];
        if (a.subject === b.subject && a.object === b.object && a.polarity !== b.polarity) {
          directContradictionPairs += 1;
        }
      }
    }
    logicFindings.push(
      `Tutarlılık Matrisi: ${pairedAntecedentRules}/${perception.rules.length} kural tetikleyici gözlemle eşleşti · ${directContradictionPairs} doğrudan karşıt önerme çifti.`,
    );
    const validityScore = Math.min(
      98,
      Math.max(
        45,
        70 +
          (perception.rules.length > 0 && perception.propositions.length > 0 ? 18 : 6) +
          (disjCount > 0 || condCount >= 2 ? 8 : 0) -
          directContradictionPairs * 20,
      ),
    );
    logicFindings.push(`Biçimsel Mantık Geçerlilik Puanı: %${validityScore} (öncül-sonuç uyumu).`);

    const prof1 = ACRA_AGENT_PROFILES['acra-uzman-mantik'];
    const contrib: AcraSpecialistContribution = {
      agentId: prof1.id,
      agentName: prof1.name,
      codename: prof1.codename,
      version: prof1.version,
      domain: prof1.roleTitle,
      summary: `${perception.rules.length} kural ve ${perception.propositions.length} önermenin kıyas/tersleme, matris ve gizli öncül analizi tamamlandı (%${validityScore}).`,
      proposedPropositions: [],
      proposedRules: [],
      findings: logicFindings,
      confidence: 0.94,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 2: High-Order Logic, Contrapositive, Tautology, Biconditional & Missing-Bridge Specialist (Kıraç v5.4)
  const allRulesAvailable = [...board.rules, ...(memory?.semantic.rules || [])];
  if (
    shouldRun(
      'acra-uzman-yuksek-mantik',
      perception.rules.length > 0 ||
        perception.propositions.length >= 2 ||
        /(mantik|tutarli|celiski|kanit|neden|ise|eger|tum |her |hicbir |karşıt|karsit|ancak ve ancak|yalnizca)/.test(
          fInput,
        ),
    )
  ) {
    const highFindings: string[] = [];
    const inputTaxonomyRules = board.rules.filter(
      (r) => r.kind === 'taksonomi' || r.kind === 'kosul' || r.kind === 'nedensellik',
    );

    // 1. Contrapositive laws + Tautology/Cycle check
    for (const r of inputTaxonomyRules.slice(0, 3)) {
      const ant = r.antecedent.object;
      const cons = r.consequent.object;
      if (foldTurkish(ant) === foldTurkish(cons) && r.consequent.polarity === r.antecedent.polarity) {
        highFindings.push(
          `Totolojik Döngü Uyarısı: "${r.rawText}" kuralında öncül ve sonuç aynı; yeni bilgi üretmez.`,
        );
        continue;
      }
      if (r.kind === 'taksonomi' && r.consequent.polarity === 1) {
        highFindings.push(
          `Karşıt-Olumlu Yasa: "${r.rawText}" kuralı mantıksal olarak "${cons} olmayan hiçbir şey ${ant} değildir" önermesine denktir.`,
        );
        highFindings.push(
          `Karşı-Örnek Dayanıklılığı: "${ant} olup ${cons} olmayan" tek bir doğrulanmış örnek bulunursa bu tümel kural çürütülür.`,
        );
      } else if (r.kind === 'kosul' || r.kind === 'nedensellik') {
        const isBiconditional = /(ancak ve ancak|yalnizca .* ise|sadece .* durumda)/.test(fInput);
        highFindings.push(
          isBiconditional
            ? `Gerekli ve Yeterli Koşul (⇔): "${ant}" ile "${cons}" çift yönlü zorunludur; biri olmadan diğeri gerçekleşmez.`
            : `Karşıt-Olumlu Koşul Eşdeğeri: "${ant}" gerçekleşirse "${cons}" zorunludur; "${cons}" yoksa "${ant}" de gerçekleşmemiştir.`,
        );
        if (!isBiconditional) {
          highFindings.push(
            `Ters Yanılgı Koruması: Yalnızca "${cons}" görülmesi "${ant}" öncülünün kesinliğini kanıtlamaz (tek yönlü P ⇒ Q).`,
          );
        }
      }
    }

    // 2. Chain Bridge / Missing Link Detector (graph reachability aware — no false positives on A→B→C→D!)
    const condRules = allRulesAvailable.filter((r) => r.kind === 'kosul' || r.kind === 'nedensellik');
    const graphCheck = buildCausalGraph(allRulesAvailable);
    let bridgeGapFound = false;
    for (let i = 0; i < condRules.length && !bridgeGapFound; i++) {
      for (let j = i + 1; j < condRules.length; j++) {
        const a = condRules[i];
        const b = condRules[j];
        if (a.source !== 'girdi' || b.source !== 'girdi') continue;
        const connected =
          nodesMatch(a.consequent.object, b.antecedent.object) ||
          nodesMatch(b.consequent.object, a.antecedent.object) ||
          areNodesReachable(a.consequent.object, b.antecedent.object, graphCheck.nodes, graphCheck.adjacency) ||
          areNodesReachable(b.consequent.object, a.antecedent.object, graphCheck.nodes, graphCheck.adjacency);
        if (!connected) {
          highFindings.push(
            `Eksik Köprü / Zincir Boşluğu Teşhisi: "${a.consequent.object}" ile "${b.antecedent.object}" arasında geçişli grafikte dahi köprü kuralı eksik; kesin bağlantı için bu iki durumu bağlayan bir ara öncül gerekir.`,
          );
          bridgeGapFound = true;
          break;
        }
      }
    }

    // 3. Semantic Grounding Check
    const semanticSupportCount = memory
      ? memory.semantic.facts.filter((f) =>
          perception.entities.some((e) => f.subject === e || f.object.includes(e)),
        ).length
      : 0;
    highFindings.push(
      `Yüksek mantık çapraz kontrolü: ${board.propositions.length} aktif önerme, ${allRulesAvailable.length} toplam kural ve Semantik Bellekten ${semanticSupportCount} ilgili olgu tarandı.`,
    );

    const prof2 = ACRA_AGENT_PROFILES['acra-uzman-yuksek-mantik'];
    const contrib: AcraSpecialistContribution = {
      agentId: prof2.id,
      agentName: prof2.name,
      codename: prof2.codename,
      version: prof2.version,
      domain: prof2.roleTitle,
      summary: highFindings[0] || `${allRulesAvailable.length} kural üzerinde yüksek mantık sınaması tamamlandı.`,
      proposedPropositions: [],
      proposedRules: [],
      findings: highFindings,
      confidence: 0.95,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 3: Deep Semantics & Semantic Memory Context Tree
  if (shouldRun('acra-uzman-anlam', true)) {
    const tokens = tokenizeRaw(input).filter((w) => w.length >= 4);
    const uniqueFolded = Array.from(new Set(tokens.map((t) => foldTurkish(t)))).slice(0, 6);
    const semanticFindings: string[] = [];
    const proposedProps: AcraProposition[] = [];

    const hasSynHint = /(ayni|benzer|es anlam|demektir|anlamina gelir)/i.test(fInput);
    if (hasSynHint && uniqueFolded.length >= 2) {
      const p: AcraProposition = {
        id: `sp-sem-${cycle}-syn`,
        subject: uniqueFolded[0],
        relation: 'is_a',
        object: uniqueFolded[1],
        polarity: 1,
        quantifier: 'tekil',
        rawText: `${uniqueFolded[0]} anlamca ${uniqueFolded[1]} ile eşleşir`,
        source: 'uzman',
        evidenceIds: ['sem-synonym-cue'],
        confidence: 0.78,
        auditStatus: 'bekliyor',
      };
      proposedProps.push(p);
      addPropositionToBlackboard(board, p);
      semanticFindings.push(`Anlamsal eşleşme önerildi: ${p.rawText}`);
    }

    if (memory && perception.entities.length > 0) {
      const memHits = memory.semantic.facts
        .filter(
          (f) =>
            f.auditStatus === 'onaylandi' &&
            perception.entities.some(
              (ent) =>
                (normalizeEntityKey(f.subject) === normalizeEntityKey(ent) ||
                  f.evidenceIds.includes(`topic:${normalizeEntityKey(ent)}`)) &&
                textMentionsConcept(f.rawText, ent),
            ),
        )
        .slice(0, 3);
      if (memHits.length > 0) {
        semanticFindings.push(
          `Semantik Bellekten ${memHits.length} ilgili doğrulanmış bağ çağrıldı: ${memHits
            .map((m) => m.rawText)
            .join(' | ')}`,
        );
      }
    }

    semanticFindings.push(
      `Anlam haritası: ${perception.propositions.length} önerme, ${perception.rules.length} kural, ${uniqueFolded.length} odak kavramı.`,
    );

    const prof3 = ACRA_AGENT_PROFILES['acra-uzman-anlam'];
    const contrib: AcraSpecialistContribution = {
      agentId: prof3.id,
      agentName: prof3.name,
      codename: prof3.codename,
      version: prof3.version,
      domain: prof3.roleTitle,
      summary: `${perception.entities.length} varlık ve ${perception.propositions.length + perception.rules.length} yapısal ilişki ortak alana sunuldu.`,
      proposedPropositions: proposedProps,
      proposedRules: [],
      findings: semanticFindings,
      confidence: 0.9,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 4 (NEW): Word Identity Verification & Turkish Sentence Construction Specialist
  const detectedPairs = detectWordComparisonPairs(input);
  const wantsSentenceBuild =
    /(cumle kur|cumle olustur|cumle yaz|ornek cumle|nasil kullanilir|dil bilgisi|dilbilgisi)/.test(
      fInput,
    ) || detectedPairs.length > 0;

  if (shouldRun('acra-uzman-cumle', wantsSentenceBuild)) {
    const lexicalFindings: string[] = [];
    const proposedLexicalProps: AcraProposition[] = [];

    for (const [wA, wB] of detectedPairs) {
      const cmp = compareWordsLexicalAndSemantic(wA, wB, memory);
      lexicalFindings.push(
        `Sözcük Doğrulama (${cmp.wordA} ↔ ${cmp.wordB}): ${cmp.explanation} [Güven %${cmp.confidence}, Kökler: "${cmp.rootA}" / "${cmp.rootB}"]`,
      );
      if (cmp.isEquivalentMeaning) {
        const eqProp: AcraProposition = {
          id: `sp-lex-${cycle}-${normalizeEntityKey(wA)}`,
          subject: normalizeEntityKey(wA),
          relation: 'is_a',
          object: normalizeEntityKey(wB),
          polarity: 1,
          quantifier: 'tekil',
          rawText: `"${wA}" ile "${wB}" anlamca eşdeğerdir`,
          source: 'uzman',
          evidenceIds: [`lex-cmp-${cmp.relationType}`],
          confidence: Number((cmp.confidence / 100).toFixed(2)),
          auditStatus: 'bekliyor',
        };
        proposedLexicalProps.push(eqProp);
        addPropositionToBlackboard(board, eqProp);
      }
    }

    // Focus concept for Turkish SOV Sentence Construction.
    // Quoted comparison terms (e.g. "sözcük" and "kelime") must not steal
    // the sentence topic when the prompt also names a separate concept ("akıl").
    const quotedTerms = [...input.matchAll(/["""'']([^"""'']{2,24})["""'']/g)].map((match) => match[1].trim());
    const comparisonTerms = new Set(detectedPairs.flat().map((word) => normalizeEntityKey(word)));
    const quotedFocus = quotedTerms.find((term) => !comparisonTerms.has(normalizeEntityKey(term)));
    const focusTerms = tokenizeRaw(input).filter(
      (w) =>
        w.length >= 3 &&
        !TURKISH_STOPWORDS.has(foldTurkish(w)) &&
        !/^(cumle|kur|olustur|yaz|ornek|ayni|kelime|sozcuk|nedir|nasil|mi|mı|mu|mü)$/i.test(
          foldTurkish(w),
        ),
    );
    const focusConcept =
      quotedFocus ||
      (detectedPairs.length > 0 ? detectedPairs[0][0] : focusTerms[focusTerms.length - 1]) ||
      perception.entities[0] ||
      'bilgi';

    const emptyMem: AcraMemoryState = memory || {
      version: 1,
      working: {lastSessionId: null, activeGoal: null, focusEntities: [], pendingGapCount: 0, lastCycleCount: 0},
      episodic: [],
      semantic: {facts: [], rules: []},
      procedural: [],
      updatedAt: Date.now(),
    };
    const constructed = constructTurkishSentencesForConcept(
      focusConcept,
      emptyMem,
      board.propositions,
      rapidWordMap,
    );
    for (const cs of constructed) {
      lexicalFindings.push(
        `Öğrenilen Cümle Kalıbı (${cs.patternName}): "${cs.sentence}" [${cs.grammarCheck}]`,
      );
    }

    const prof4 = ACRA_AGENT_PROFILES['acra-uzman-cumle'];
    const contrib: AcraSpecialistContribution = {
      agentId: prof4.id,
      agentName: prof4.name,
      codename: prof4.codename,
      version: prof4.version,
      domain: prof4.roleTitle,
      summary:
        detectedPairs.length > 0
          ? compareWordsLexicalAndSemantic(detectedPairs[0][0], detectedPairs[0][1], memory).explanation
          : `"${focusConcept}" için ${constructed.length} doğrulanmış tam Türkçe cümle kuruldu.`,
      proposedPropositions: proposedLexicalProps,
      proposedRules: [],
      findings: lexicalFindings,
      confidence: 0.95,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 5: Quantitative, Proportional, Percentage & Linear Equation Specialist
  const propRatioMatch = input.match(
    /(\d+(?:[.,]\d+)?)\s+[a-zA-ZçğıöşüÇĞİÖŞÜ]+[^.\n?]*?\s+(\d+(?:[.,]\d+)?)[^.\n?]*?(?:\bise\b|sa\b|se\b)[^.\n?]*?(\d+(?:[.,]\d+)?)/i,
  );
  const pctMatch = input.match(
    /(\d+(?:[.,]\d+)?)\s*(?:sayisinin|sayısının|tutarının|değerinin)?\s*%\s*(\d+(?:[.,]\d+)?)\s*(artış|artis|zam|ekle|indirim|azalış|azalis|eksi)?/i,
  );
  const linearEqMatch = input.match(
    /(-?\d+(?:[.,]\d+)?)?\s*x\s*([+-]\s*\d+(?:[.,]\d+)?)?\s*=\s*(-?\d+(?:[.,]\d+)?)/i,
  );
  const numberList = (input.match(/(?<!\w)-?\d+(?:[.,]\d+)?(?!\w)/g) || [])
    .map((n) => Number(n.replace(',', '.')))
    .filter((n) => !Number.isNaN(n));

  if (
    shouldRun(
      'acra-uzman-matematik',
      perception.numericExpressions.length > 0 ||
        perception.namedValues.length > 0 ||
        Boolean(propRatioMatch) ||
        Boolean(pctMatch) ||
        Boolean(linearEqMatch) ||
        perception.detectedDomains.includes('matematik'),
    )
  ) {
    const mathFindings: string[] = [];
    const props: AcraProposition[] = perception.numericExpressions.map((ne, idx) => ({
      id: `sp-math-${cycle}-${idx}`,
      subject: normalizeEntityKey(ne.expr),
      relation: 'equals_value',
      object: String(ne.value),
      polarity: 1,
      quantifier: 'tekil',
      rawText: `${ne.expr} = ${ne.value}`,
      source: 'uzman',
      evidenceIds: [`safe-parser-${idx}`],
      confidence: 0.99,
      auditStatus: 'bekliyor',
    }));
    props.forEach((p) => {
      addPropositionToBlackboard(board, p);
      mathFindings.push(`Kesin hesap: ${p.rawText}`);
    });

    if (linearEqMatch) {
      const a = linearEqMatch[1] ? Number(linearEqMatch[1].replace(',', '.')) : 1;
      const b = linearEqMatch[2]
        ? Number(linearEqMatch[2].replace(/\s+/g, '').replace(',', '.'))
        : 0;
      const c = Number(linearEqMatch[3].replace(',', '.'));
      if (a !== 0 && Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c)) {
        const xVal = Number(((c - b) / a).toFixed(4));
        const text = `Lineer denklem çözümü: ${linearEqMatch[0]} ⇒ (${c} - (${b})) / ${a} ⇒ x = ${xVal}`;
        mathFindings.push(text);
        const lp: AcraProposition = {
          id: `sp-lineq-${cycle}`,
          subject: 'x_degiskeni',
          relation: 'equals_value',
          object: String(xVal),
          polarity: 1,
          quantifier: 'tekil',
          rawText: text,
          source: 'uzman',
          evidenceIds: ['linear-eq-solver'],
          confidence: 0.99,
          auditStatus: 'bekliyor',
        };
        props.push(lp);
        addPropositionToBlackboard(board, lp);
      }
    }

    if (propRatioMatch) {
      const a = Number(propRatioMatch[1].replace(',', '.'));
      const b = Number(propRatioMatch[2].replace(',', '.'));
      const c = Number(propRatioMatch[3].replace(',', '.'));
      if (a !== 0) {
        const result = Number(((b / a) * c).toFixed(2));
        const text = `Orantı çözümü: ${a} birim = ${b} ise ${c} birim = ${result} (birim oran ${(b / a).toFixed(2)}).`;
        mathFindings.push(text);
        const rp: AcraProposition = {
          id: `sp-ratio-${cycle}`,
          subject: 'oranti_sonucu',
          relation: 'equals_value',
          object: String(result),
          polarity: 1,
          quantifier: 'tekil',
          rawText: text,
          source: 'uzman',
          evidenceIds: ['ratio-solver'],
          confidence: 0.97,
          auditStatus: 'bekliyor',
        };
        props.push(rp);
        addPropositionToBlackboard(board, rp);
      }
    }

    if (pctMatch) {
      const base = Number(pctMatch[1].replace(',', '.'));
      const pct = Number(pctMatch[2].replace(',', '.'));
      const mode = foldTurkish(pctMatch[3] || '');
      const delta = Number(((base * pct) / 100).toFixed(2));
      const finalVal = /(indirim|azalis|eksi)/.test(mode)
        ? Number((base - delta).toFixed(2))
        : /(artis|zam|ekle)/.test(mode)
          ? Number((base + delta).toFixed(2))
          : delta;
      const text = `Yüzde hesabı: ${base} değerinin %${pct}'i = ${delta}${/(indirim|azalis|eksi|artis|zam|ekle)/.test(mode) ? ` → yeni değer ${finalVal}` : ''}.`;
      mathFindings.push(text);
      const pp: AcraProposition = {
        id: `sp-pct-${cycle}`,
        subject: 'yuzde_hesabi',
        relation: 'equals_value',
        object: String(finalVal),
        polarity: 1,
        quantifier: 'tekil',
        rawText: text,
        source: 'uzman',
        evidenceIds: ['percentage-solver'],
        confidence: 0.98,
        auditStatus: 'bekliyor',
      };
      props.push(pp);
      addPropositionToBlackboard(board, pp);
    }

    if (numberList.length >= 3) {
      const sum = numberList.reduce((acc, x) => acc + x, 0);
      const avg = Number((sum / numberList.length).toFixed(2));
      mathFindings.push(
        `İstatistik (${numberList.length} sayı): Toplam ${sum} · Ortalama ${avg} · Min ${Math.min(...numberList)} · Maks ${Math.max(...numberList)}`,
      );
    }

    if (perception.namedValues.length > 0) {
      mathFindings.push(
        `Adlandırılmış değerler: ${perception.namedValues.map((v) => `${v.name}=${v.value}`).join(', ')}`,
      );
    }

    const prof5 = ACRA_AGENT_PROFILES['acra-uzman-matematik'];
    const contrib: AcraSpecialistContribution = {
      agentId: prof5.id,
      agentName: prof5.name,
      codename: prof5.codename,
      version: prof5.version,
      domain: prof5.roleTitle,
      summary:
        mathFindings[0] || 'Sayısal sınır ve nicelik kontrolü tamamlandı.',
      proposedPropositions: props,
      proposedRules: [],
      findings: mathFindings.length > 0 ? mathFindings : ['Metinde sayısal ifade bulunmadı.'],
      confidence: props.length > 0 ? 0.98 : 0.85,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 6: Systems Root-Cause & Action Strategy Expert (3-Layer Diagnosis)
  if (
    shouldRun(
      'acra-uzman-strateji',
      perception.detectedDomains.includes('sistem_strateji') ||
        perception.intent === 'neden_aciklama',
    )
  ) {
    const strategyFindings: string[] = [];
    if (/(yavasladi|bellek|ram|sizinti)/.test(fInput)) {
      strategyFindings.push('1. Öncelik (Bellek Katmanı): Heap/cache büyümesi ve bellek sızıntısı profili izlenmeli.');
    }
    if (/(disk|depolama|dolu|alan)/.test(fInput)) {
      strategyFindings.push('2. Öncelik (Depolama Katmanı): Disk doluluk eşiği ve eski log arşivleri temizlenmeli.');
    }
    if (/(elektrik|kesildi|guc|sunucu|servis)/.test(fInput)) {
      strategyFindings.push('3. Öncelik (Altyapı & Güç): Güç/ağ bağımlılığı ve yedek devre sağlık kontrolü doğrulanmalı.');
    }
    if (strategyFindings.length === 0) {
      strategyFindings.push(
        `Gözlemlenen ${perception.propositions.length} belirti üzerinden kök neden önceliklendirmesi ve doğrulama testi oluşturuldu.`,
      );
    }

    const prof6 = ACRA_AGENT_PROFILES['acra-uzman-strateji'];
    const contrib: AcraSpecialistContribution = {
      agentId: prof6.id,
      agentName: prof6.name,
      codename: prof6.codename,
      version: prof6.version,
      domain: prof6.roleTitle,
      summary: `${strategyFindings.length} öncelikli kök neden tanı ve önlem adımı üretildi.`,
      proposedPropositions: [],
      proposedRules: [],
      findings: strategyFindings,
      confidence: 0.9,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 7: Upgraded A-Z Turkish Grammar & Morphology Expert (Harf v5.1)
  if (
    shouldRun(
      'acra-uzman-dilbilgisi',
      perception.detectedDomains.includes('dilbilgisi') ||
        perception.intent === 'dilbilgisi',
    )
  ) {
    const gr = analyzeTurkishGrammarAZ(input);
    const props: AcraProposition[] = gr.words.slice(0, 4).map((w, idx) => ({
      id: `sp-gram-${cycle}-${idx}`,
      subject: normalizeEntityKey(w.word),
      relation: 'grammar_root',
      object: w.root,
      polarity: 1,
      quantifier: 'tekil',
      rawText: `"${w.word}" sözcüğünün kökü "${w.root}" (${w.wordType})`,
      source: 'uzman',
      evidenceIds: [`gram-rule-${w.word}`],
      confidence: 0.91,
      auditStatus: 'bekliyor',
    }));
    props.forEach((p) => addPropositionToBlackboard(board, p));

    const prof7 = ACRA_AGENT_PROFILES['acra-uzman-dilbilgisi'];
    const contrib: AcraSpecialistContribution = {
      agentId: prof7.id,
      agentName: prof7.name,
      codename: prof7.codename,
      version: prof7.version,
      domain: prof7.roleTitle,
      summary: gr.summary,
      proposedPropositions: props,
      proposedRules: [],
      findings: [
        ...gr.words.slice(0, 5).map(
          (w) =>
            `${w.word}: [${w.syllables.join('-')}] · kök="${w.root}" (${w.wordType}) · ${[...w.derivationalSuffixes, ...w.inflectionalSuffixes].join(', ') || 'Yalın'}`,
        ),
        `Cümle ögeleri: ${gr.sentenceElements.map((e) => `${e.role}=${e.phrase}`).join(' · ')}`,
        `İmla: ${gr.spellingNotes.join(' ')}`,
      ],
      confidence: 0.93,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 8: 5-Stage Collaborative Python Engineering Specialist (Piton v5.2)
  if (
    shouldRun(
      'acra-uzman-python',
      perception.detectedDomains.includes('python') || perception.intent === 'kod_muhendisligi',
    )
  ) {
    const py = runPythonCollaborativePipeline(input);
    const prof8 = ACRA_AGENT_PROFILES['acra-uzman-python'];
    const contrib: AcraSpecialistContribution = {
      agentId: prof8.id,
      agentName: prof8.name,
      codename: prof8.codename,
      version: prof8.version,
      domain: prof8.roleTitle,
      summary: `${py.detectedTask} (${py.complexityEstimate})`,
      proposedPropositions: [
        {
          id: `sp-py-${cycle}`,
          subject: 'python_modulu',
          relation: 'has_complexity',
          object: py.complexityEstimate,
          polarity: 1,
          quantifier: 'tekil',
          rawText: `Python analizi: ${py.detectedTask} → ${py.complexityEstimate}`,
          source: 'uzman',
          evidenceIds: ['python-5stage-static'],
          confidence: 0.93,
          auditStatus: 'bekliyor',
        },
      ],
      proposedRules: [],
      findings: [
        ...py.stages.map((s) => `Aşama ${s.stage} (${s.title}): ${s.summary}`),
        ...(py.securityAndBugAlerts || []),
        `Üretilen Python kodu:\n${py.synthesizedCode}\n\nTestler:\n${py.generatedTests}`,
      ],
      confidence: 0.94,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 9 (NEW): Kanıtçı v1.0 — Formal Propositional Logic AST, Truth-Table & Fallacy Prover
  const formalReport = runFormalLogicProver(input);
  if (shouldRun('acra-uzman-kanitci', Boolean(formalReport))) {
    const prof9 = ACRA_AGENT_PROFILES['acra-uzman-kanitci'];
    if (formalReport) {
      const proofProps: AcraProposition[] = [
        {
          id: `sp-kanit-${cycle}`,
          subject: 'bicimsel_kanit',
          relation: 'verified_result',
          object: formalReport.entailment
            ? formalReport.entailment.valid
              ? 'gecerli'
              : 'gecersiz'
            : formalReport.fallaciesDetected.length > 0
              ? 'yanilgi_saptandi'
              : formalReport.detectedExpressions[0]?.classification || 'incelendi',
          polarity: 1,
          quantifier: 'tekil',
          rawText: formalReport.summary,
          source: 'uzman',
          evidenceIds: ['truth-table-exhaustive-proof'],
          confidence: 0.99,
          auditStatus: 'bekliyor',
        },
      ];
      proofProps.forEach((p) => addPropositionToBlackboard(board, p));
      const contrib: AcraSpecialistContribution = {
        agentId: prof9.id,
        agentName: prof9.name,
        codename: prof9.codename,
        version: prof9.version,
        domain: prof9.roleTitle,
        summary: formalReport.summary,
        proposedPropositions: proofProps,
        proposedRules: [],
        findings: formalReport.findings,
        confidence: 0.99,
        auditStatus: 'bekliyor',
      };
      contributions.push(contrib);
      bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
    }
  }

  // Specialist 10 (NEW): Sıralayıcı v1.0 — Backtracking CSP, Venn Syllogism & Knights/Knaves Solver
  const cspReport = runCspPuzzleSolver(input);
  if (shouldRun('acra-uzman-siralayici', Boolean(cspReport))) {
    const prof10 = ACRA_AGENT_PROFILES['acra-uzman-siralayici'];
    if (cspReport) {
      const cspProps: AcraProposition[] = [
        {
          id: `sp-csp-${cycle}`,
          subject: 'kisit_cozumu',
          relation: 'verified_result',
          object: cspReport.ordering
            ? cspReport.ordering.validPermutations[0]?.join('>') || 'cozum_yok'
            : cspReport.syllogism
              ? cspReport.syllogism.valid
                ? 'gecerli_kiyas'
                : 'gecersiz_kiyas'
              : cspReport.knightsKnaves
                ? `${cspReport.knightsKnaves.assignments.length}_cozum`
                : 'incelendi',
          polarity: 1,
          quantifier: 'tekil',
          rawText: cspReport.summary,
          source: 'uzman',
          evidenceIds: ['csp-exhaustive-backtracking'],
          confidence: 0.99,
          auditStatus: 'bekliyor',
        },
      ];
      cspProps.forEach((p) => addPropositionToBlackboard(board, p));
      const contrib: AcraSpecialistContribution = {
        agentId: prof10.id,
        agentName: prof10.name,
        codename: prof10.codename,
        version: prof10.version,
        domain: prof10.roleTitle,
        summary: cspReport.summary,
        proposedPropositions: cspProps,
        proposedRules: [],
        findings: cspReport.findings,
        confidence: 0.99,
        auditStatus: 'bekliyor',
      };
      contributions.push(contrib);
      bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
    }
  }

  // Specialist 11 (NEW): Hesapçı v1.0 — Deep Symbolic Math, Algebra, Word Problems & Back-Substitution Proof
  const deepMath = runDeepMathSolver(input);
  if (shouldRun('acra-uzman-hesapci', Boolean(deepMath))) {
    const prof11 = ACRA_AGENT_PROFILES['acra-uzman-hesapci'];
    if (deepMath) {
      const mathProps: AcraProposition[] = deepMath.solutions.map((sol, idx) => ({
        id: `sp-hesap-${cycle}-${idx}`,
        subject: `math_${sol.category}_${idx}`,
        relation: 'equals_value',
        object: Array.isArray(sol.answerValue) ? sol.answerValue.join(',') : String(sol.answerValue),
        polarity: 1,
        quantifier: 'tekil',
        rawText: sol.summary,
        source: 'uzman',
        evidenceIds: [
          `hesapci:${sol.category}`,
          sol.verified ? 'verified-by:back-substitution' : 'unverified-math',
        ],
        confidence: sol.verified ? 0.99 : 0.6,
        auditStatus: 'bekliyor',
      }));
      mathProps.forEach((p) => addPropositionToBlackboard(board, p));
      const contrib: AcraSpecialistContribution = {
        agentId: prof11.id,
        agentName: prof11.name,
        codename: prof11.codename,
        version: prof11.version,
        domain: prof11.roleTitle,
        summary: deepMath.summary,
        proposedPropositions: mathProps,
        proposedRules: [],
        findings: deepMath.findings,
        confidence: deepMath.allVerified ? 0.99 : 0.72,
        auditStatus: 'bekliyor',
      };
      contributions.push(contrib);
      bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
    }
  }

  // Specialist 12 (NEW): Sorgulayıcı v1.0 — Aspect-Aware Knowledge Gap & Research Planner
  const emptyMemForAspect: AcraMemoryState = memory || {
    version: 1,
    working: {lastSessionId: null, activeGoal: null, focusEntities: [], pendingGapCount: 0, lastCycleCount: 0},
    episodic: [],
    semantic: {facts: [], rules: []},
    procedural: [],
    updatedAt: Date.now(),
  };
  const aspectReport = analyzeKnowledgeAspectGap(input, emptyMemForAspect);
  if (shouldRun('acra-uzman-sorgulayici', aspectReport.isExploratoryQuestion)) {
    const prof12 = ACRA_AGENT_PROFILES['acra-uzman-sorgulayici'];
    const aspFindings: string[] = [
      `Odak kavram: "${aspectReport.topic}" · Soru yönü: ${aspectReport.aspectLabel} (${aspectReport.aspect})`,
      `Bellek durumu: Konu ${aspectReport.hasTopicInMemory ? 'mevcut' : 'yok'} (${aspectReport.matchingTopicFacts.length} olgu) · Yön kapsamı ${aspectReport.hasAspectCoverageInMemory ? 'mevcut' : 'EKSİK'} (${aspectReport.matchingAspectFacts.length} olgu).`,
      `Önerilen hedefli aramalar: ${aspectReport.suggestedSearchQueries.join(' | ')}`,
    ];
    if (aspectReport.honestGapMessage) aspFindings.unshift(aspectReport.honestGapMessage);
    const contrib: AcraSpecialistContribution = {
      agentId: prof12.id,
      agentName: prof12.name,
      codename: prof12.codename,
      version: prof12.version,
      domain: prof12.roleTitle,
      summary: aspectReport.summary,
      proposedPropositions: [],
      proposedRules: [],
      findings: aspFindings,
      confidence: 0.94,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 13 (NEW): Zincirci v1.0 — Multi-Hop Causal Graph, Cycles & Counterfactual Simulator
  const causalReport = runCausalGraphAnalysis({
    input,
    inputRules: perception.rules,
    allRules: allRulesAvailable,
  });
  if (shouldRun('acra-uzman-zincirci', Boolean(causalReport && (causalReport.counterfactual || causalReport.longestChain.length >= 3 || causalReport.cyclesDetected.length > 0)))) {
    const prof13 = ACRA_AGENT_PROFILES['acra-uzman-zincirci'];
    if (causalReport) {
      const contrib: AcraSpecialistContribution = {
        agentId: prof13.id,
        agentName: prof13.name,
        codename: prof13.codename,
        version: prof13.version,
        domain: prof13.roleTitle,
        summary: causalReport.summary,
        proposedPropositions: [],
        proposedRules: [],
        findings: causalReport.findings,
        confidence: 0.95,
        auditStatus: 'bekliyor',
      };
      contributions.push(contrib);
      bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
    }
  }

  // Attach transparent routing/evidence metadata to every dispatched specialist.
  for (const contribution of contributions) {
    const decision = routingDecisions.find((route) => route.agentId === contribution.agentId);
    contribution.routingScore = decision?.score ?? 0;
    contribution.routingReasons =
      decision?.reasons.length ? decision.reasons : ['Mevcut uzman çağrı koşulu sağlandı.'];
    contribution.evidenceGrade =
      contribution.proposedPropositions.length > 0 || contribution.proposedRules.length > 0
        ? 'input_or_memory_derived'
        : 'heuristic';
  }

  return contributions;
}
