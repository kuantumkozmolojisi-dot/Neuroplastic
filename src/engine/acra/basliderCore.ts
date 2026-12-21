import {
  AcraBlackboard,
  AcraExecutionPlan,
  AcraMemoryState,
  AcraPlanStep,
  AcraProceduralStrategy,
  AcraSessionResult,
} from './types';
import {
  AcraEventBus,
  addGapToBlackboard,
  addHypothesisToBlackboard,
  addInferenceToBlackboard,
  addPropositionToBlackboard,
  addRuleToBlackboard,
  addSpecialistContribution,
  createBlackboard,
} from './acraBlackboard';
import {createInitialAcraMemory} from './acraMemory';
import {perceiveInput} from './acraPerception';
import {runAbductiveEngine, runDeductiveEngine, runInductiveEngine} from './acraReasoning';
import {generateAndTestHypotheses} from './acraHypothesis';
import {auditReasoningSession} from './acraAuditor';
import {evaluateMetacognition} from './acraMetacognition';
import {applyExperienceLearning} from './acraLearning';
import {runAcraSpecialists} from './acraSpecialists';
import {runMandatoryAnswerGatekeeper} from './acraGatekeeper';
import {foldTurkish} from '../turkishNlp';

function selectBestStrategy(
  strategies: AcraProceduralStrategy[],
  intent: string,
): AcraProceduralStrategy {
  const matching = strategies.filter((s) => s.triggerIntent === intent);
  const candidates = matching.length > 0 ? matching : strategies;
  return [...candidates].sort((a, b) => b.weight - a.weight)[0];
}

function boardSignature(board: AcraBlackboard): string {
  return `${board.propositions.length}:${board.rules.length}:${board.inferences.length}:${board.specialistContributions.length}`;
}

/**
 * BAŞLİDER ACRA 1.0 — Autonomous Cognitive Reasoning & Audit Core (Zero External APIs).
 *
 * Principle: Başlider reasons independently over perceived statements + verified 4-layer memory,
 * dynamically re-plans within strict loop-prevention bounds, connects specialist agents via
 * Event Bus + Blackboard, subjects every finding & own conclusion to Independent Audit,
 * reflects via Metacognition, and learns ONLY verified knowledge & procedural weights.
 */
export function runBasliderAcra(
  rawInput: string,
  prevMemory: AcraMemoryState = createInitialAcraMemory(),
  options: {maxCycles?: number; selectedAgentIds?: string[]} = {},
): AcraSessionResult {
  const startedAt = Date.now();
  const input = rawInput.trim() || 'Mevcut doğrulanmış belleği gözden geçir.';
  const sessionId = `acra-${startedAt.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const maxCycles = Math.max(2, Math.min(6, options.maxCycles ?? 4));

  const bus = new AcraEventBus();

  // 1. Perception Engine
  const pStart = Date.now();
  const perception = perceiveInput(input);
  const board = createBlackboard(sessionId, perception.goal);
  perception.propositions.forEach((p) => addPropositionToBlackboard(board, p));
  perception.rules.forEach((r) => addRuleToBlackboard(board, r));
  perception.gaps.forEach((g) => addGapToBlackboard(board, g));
  bus.publish(
    1,
    'algilama_tamamlandi',
    'Algılama Motoru',
    `${perception.propositions.length} önerme, ${perception.rules.length} kural, ${perception.gaps.length} eksik saptandı (niyet: ${perception.intent}).`,
  );

  // 2. Procedural Strategy Selection & Dynamic Planner Initialization
  const chosenStrategy = selectBestStrategy(prevMemory.procedural, perception.intent);
  const planSteps: AcraPlanStep[] = [
    {
      stepNo: 1,
      cycle: 1,
      action: 'Problem algılama ve önerme/kural çıkarımı',
      owner: 'Algılama Motoru',
      reason: `Hedef: "${perception.goal.slice(0, 60)}"`,
      status: 'tamamlandi',
      durationMs: Math.max(1, Date.now() - pStart),
    },
  ];
  const replanReasons: string[] = [];
  let replanCount = 0;
  let loopGuardTriggered = false;
  const seenSignatures = new Set<string>();

  bus.publish(
    1,
    'plan_olusturuldu',
    'Dinamik Planlayıcı',
    `Strateji seçildi: "${chosenStrategy.name}" (ağırlık: ${chosenStrategy.weight}).`,
  );

  // 3. Autonomous Multi-Cycle Reasoning Loop (with strict loop-prevention guard!)
  let cyclesRun = 0;
  for (let cycle = 1; cycle <= maxCycles; cycle++) {
    cyclesRun = cycle;
    board.activeCycle = cycle;
    const preSig = boardSignature(board);

    if (cycle > 1 && seenSignatures.has(preSig)) {
      loopGuardTriggered = true;
      bus.publish(
        cycle,
        'dongu_korumasi_tetiklendi',
        'Döngü Koruması',
        'Çalışma alanında yeni veri üretilmediği için sonsuz döngü engellendi.',
      );
      break;
    }
    seenSignatures.add(preSig);

    // 3a. Dispatch Specialists in Cycle 1 (or when re-planning introduces semantic specialist)
    if (cycle === 1 || (replanCount > 0 && board.gaps.some((g) => !g.resolved))) {
      const sStart = Date.now();
      const contribs = runAcraSpecialists({
        input,
        perception,
        board,
        bus,
        cycle,
        memory: prevMemory,
        selectedAgentIds: options.selectedAgentIds,
      });
      contribs.forEach((c) => addSpecialistContribution(board, c));
      planSteps.push({
        stepNo: planSteps.length + 1,
        cycle,
        action: `${contribs.length} uzman ajandan görüş alma`,
        owner: 'Ortak Alan + Event Bus',
        reason: cycle === 1 ? 'İlk uzman taraması' : 'Boşluk kapatma için yeniden planlanan uzman turu',
        status: cycle === 1 ? 'tamamlandi' : 'revize_edildi',
        durationMs: Math.max(1, Date.now() - sStart),
      });
    }

    // 3b. Run Deduction, Induction & Abduction Engines over Blackboard + Verified Semantic Memory
    const rStart = Date.now();
    const dedOut = runDeductiveEngine({
      propositions: board.propositions,
      rules: board.rules,
      semanticMemory: prevMemory.semantic,
      namedValues: perception.namedValues,
      cycle,
    });
    const ded = dedOut.inferences;
    dedOut.derivedRules.forEach((dr) => addRuleToBlackboard(board, dr));

    const isDefQuery = /\b(nedir|kimdir|ne demektir|anlami ne|tanimla)\b/i.test(foldTurkish(input));
    const ind = runInductiveEngine({
      propositions: board.propositions,
      semanticMemory: prevMemory.semantic,
      cycle,
      focusEntities: perception.entities,
      suppressForDefinitionalQuery:
        isDefQuery && perception.rules.length === 0 && perception.propositions.length <= 1,
    });
    const abd = runAbductiveEngine({
      propositions: board.propositions,
      rules: board.rules,
      semanticMemory: prevMemory.semantic,
      cycle,
    });

    const cycleInferences = [...ded, ...ind, ...abd];
    cycleInferences.forEach((inf) => {
      addInferenceToBlackboard(board, inf);
      if (inf.mode === 'tumdengelim' && inf.conclusionProposition.relation !== 'implies') {
        addPropositionToBlackboard(board, inf.conclusionProposition);
      }
      bus.publish(cycle, 'cikarim_eklendi', 'Akıl Yürütme Motoru', inf.conclusionText);
    });

    planSteps.push({
      stepNo: planSteps.length + 1,
      cycle,
      action: 'Tümdengelim (Kıyas + Tersleme + Kural Zinciri), Tümevarım ve Abdüksiyon',
      owner: 'Başlider Çekirdeği',
      reason: `${ded.length} tümdengelim (${dedOut.derivedRules.length} türetilen kural), ${ind.length} tümevarım, ${abd.length} abdüksiyon`,
      status: 'tamamlandi',
      durationMs: Math.max(1, Date.now() - rStart),
    });

    // Dynamic Plan Revision decision
    const postSig = boardSignature(board);
    const hasOpenQuestionsWithNoDeduction =
      cycle === 1 &&
      ded.length === 0 &&
      (board.gaps.some((g) => !g.resolved) || abd.length > 0);

    if (postSig === preSig && cycle > 1) {
      loopGuardTriggered = true;
      bus.publish(
        cycle,
        'dongu_korumasi_tetiklendi',
        'Dinamik Planlayıcı',
        'Yeni çıkarım eklenemediği için düşünme döngüsü güvenli biçimde sonlandırıldı.',
      );
      break;
    }

    if (hasOpenQuestionsWithNoDeduction && cycle < maxCycles) {
      replanCount += 1;
      const reason =
        'Doğrudan tümdengelim zinciri oluşmadığı için abdüksiyon ve alternatif uzman çapraz kontrolüne geçildi.';
      replanReasons.push(reason);
      bus.publish(cycle, 'plan_revize_edildi', 'Dinamik Planlayıcı', reason);
      continue;
    }

    // Converged cleanly if cycle 2 finished or no further chain expansion happened
    if (cycle >= 2 || (ded.length > 0 && board.gaps.every((g) => g.resolved))) {
      break;
    }
  }

  const plan: AcraExecutionPlan = {
    maxCycles,
    cyclesRun,
    replanCount,
    loopGuardTriggered,
    replanReasons,
    steps: planSteps,
  };

  // 4. Hypothesis Engine
  const hypotheses = generateAndTestHypotheses({
    propositions: board.propositions,
    rules: board.rules,
    inferences: board.inferences,
  });
  hypotheses.forEach((h) => {
    addHypothesisToBlackboard(board, h);
    bus.publish(cyclesRun, 'hipotez_test_edildi', 'Hipotez Motoru', `${h.statement} → ${h.status} (%${h.plausibilityScore})`);
  });

  // 5. Independent Zero-Trust Auditor (Rules #4, #5, #6)
  const audit = auditReasoningSession(board, prevMemory.semantic);
  bus.publish(cyclesRun, 'denetci_karari', 'Bağımsız Denetçi', audit.summary);

  // Calibrate overall confidence based strictly on verified outputs
  const approvedInfs = board.inferences.filter((i) => i.auditStatus === 'onaylandi');
  const cautiousInfs = board.inferences.filter((i) => i.auditStatus === 'ihtiyatli');
  const rawConf =
    approvedInfs.length > 0
      ? Math.round(
          (approvedInfs.reduce((s, i) => s + i.confidence, 0) / approvedInfs.length) * 100,
        )
      : cautiousInfs.length > 0
        ? Math.round(
            (cautiousInfs.reduce((s, i) => s + i.confidence, 0) / cautiousInfs.length) * 100,
          )
        : board.specialistContributions.some((c) => c.auditStatus === 'onaylandi')
          ? 84
          : 58;
  const overallConfidence = audit.passed ? rawConf : Math.min(68, rawConf);

  // 6. Metacognition Evaluation
  const metacognition = evaluateMetacognition({
    board,
    plan,
    audit,
    claimedConfidence: overallConfidence,
  });
  bus.publish(
    cyclesRun,
    'metabilis_degerlendirmesi',
    'Metabiliş Motoru',
    metacognition.selfCritique,
  );

  // 7. Experience Learning (Rule #8: strictly data-only, verified-gated!)
  const novelConclusions = board.inferences.filter(
    (i) => i.isNovelConclusion && i.auditStatus !== 'reddedildi',
  );

  const {nextMemory, learningDelta} = applyExperienceLearning({
    prevMemory,
    perception,
    board,
    plan,
    audit,
    strategyId: chosenStrategy.id,
    novelConclusionsCount: novelConclusions.length,
    overallConfidence,
  });
  bus.publish(cyclesRun, 'ogrenme_kaydedildi', 'Öğrenme Mekanizması', learningDelta.note);

  // 8. Synthesize Final Grounded Answer
  const answerParts: string[] = [];
  const formalContrib = board.specialistContributions.find(
    (c) => c.agentId === 'acra-uzman-kanitci' && c.auditStatus !== 'reddedildi',
  );
  const formalHasFallacy = Boolean(formalContrib?.summary.includes('Mantık Hatası'));
  if (novelConclusions.length > 0 && !formalHasFallacy) {
    const usedMem = novelConclusions.some((n) => n.usedSemanticMemory);
    answerParts.push(
      `Bağımsız akıl yürütme sonucu (${novelConclusions.length} yeni bulgu${usedMem ? ' · doğrulanmış bellekten yararlanıldı' : ''}): ${novelConclusions.map((n) => n.conclusionText).join(' ')}`,
    );
  }
  if (formalContrib) {
    answerParts.push(formalContrib.summary);
  }
  const cspContrib = board.specialistContributions.find(
    (c) => c.agentId === 'acra-uzman-siralayici' && c.auditStatus !== 'reddedildi',
  );
  if (cspContrib) {
    answerParts.push(cspContrib.summary);
  }
  const hesapContrib = board.specialistContributions.find(
    (c) => c.agentId === 'acra-uzman-hesapci' && c.auditStatus !== 'reddedildi',
  );
  if (hesapContrib) {
    answerParts.push(hesapContrib.findings.slice(0, 5).join('\n'));
  } else if (perception.numericExpressions.length > 0) {
    answerParts.push(
      `Kesin sayısal hesap: ${perception.numericExpressions.map((n) => `${n.expr} = ${n.value}`).join(', ')}.`,
    );
  }
  const zincirContrib = board.specialistContributions.find(
    (c) => c.agentId === 'acra-uzman-zincirci' && c.auditStatus !== 'reddedildi',
  );
  if (zincirContrib && zincirContrib.findings.length > 0) {
    answerParts.push(zincirContrib.findings.slice(0, 2).join('\n'));
  }
  const mathContrib =
    !hesapContrib &&
    board.specialistContributions.find(
      (c) =>
        c.agentId === 'acra-uzman-matematik' &&
        c.auditStatus !== 'reddedildi' &&
        c.findings.some((f) => /Orantı|Yüzde|İstatistik|Lineer denklem/.test(f)),
    );
  if (mathContrib) {
    answerParts.push(mathContrib.summary);
  }
  const lexContrib = board.specialistContributions.find(
    (c) => c.agentId === 'acra-uzman-cumle' && c.auditStatus !== 'reddedildi',
  );
  if (lexContrib) {
    const lexLines = lexContrib.findings
      .filter((f) => f.startsWith('Sözcük Doğrulama') || f.startsWith('Öğrenilen Cümle Kalıbı'))
      .slice(0, 4);
    answerParts.push(lexLines.length > 0 ? lexLines.join('\n') : lexContrib.summary);
  }
  const highLogicContrib = board.specialistContributions.find(
    (c) => c.agentId === 'acra-uzman-yuksek-mantik' && c.auditStatus !== 'reddedildi',
  );
  if (highLogicContrib && novelConclusions.length === 0 && !formalContrib && !cspContrib) {
    const highLines = highLogicContrib.findings.slice(0, 2);
    if (highLines.length > 0) {
      answerParts.push(highLines.join('\n'));
    }
  }
  const winningHyp = hypotheses.find((h) => h.status === 'desteklendi');
  if (winningHyp && novelConclusions.every((n) => n.mode !== 'tumdengelim') && !hesapContrib && !formalContrib && !cspContrib) {
    answerParts.push(`En güçlü hipotez (%${winningHyp.plausibilityScore}): ${winningHyp.statement} (${winningHyp.testSummary})`);
  }
  if (answerParts.length === 0 && board.specialistContributions.length > 0) {
    answerParts.push(
      board.specialistContributions
        .filter((c) => c.auditStatus !== 'reddedildi')
        .slice(0, 3)
        .map((c) => `${c.agentName}: ${c.summary}`)
        .join('\n'),
    );
  }
  if (answerParts.length === 0) {
    answerParts.push(
      'Sunulan bilgilerden yeni bir tümdengelim çıkarımı oluşturmak için ek kural veya gözlemsel önerme gerekiyor.',
    );
  }
  if (!audit.passed) {
    answerParts.push(`Denetçi uyarısı: ${audit.summary}`);
  }

  // 9. Mandatory Answer Gatekeeper (Mizan-G v6.0) — NO answer skips this check!
  const {gatedAnswer, gatekeeper} = runMandatoryAnswerGatekeeper({
    input,
    draftAnswer: answerParts.join('\n'),
    perception,
    inferences: board.inferences,
    hypotheses,
    audit,
    memory: nextMemory,
  });
  bus.publish(cyclesRun, 'denetci_karari', gatekeeper.agentName, gatekeeper.summary);

  return {
    sessionId,
    timestamp: Date.now(),
    input,
    zeroExternalApi: true,
    perception,
    plan,
    blackboard: board,
    events: bus.getEvents(),
    specialistContributions: board.specialistContributions,
    inferences: board.inferences,
    novelConclusions,
    hypotheses,
    audit,
    gatekeeper,
    metacognition,
    learningDelta,
    finalAnswer: gatedAnswer,
    overallConfidence,
    durationMs: Math.max(1, Date.now() - startedAt),
    memoryAfter: nextMemory,
  };
}
