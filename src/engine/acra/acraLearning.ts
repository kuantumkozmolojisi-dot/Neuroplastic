import {appendEpisodeToMemory, commitVerifiedToSemanticMemory} from './acraMemory';
import {
  AcraAuditReport,
  AcraBlackboard,
  AcraExecutionPlan,
  AcraLearningDelta,
  AcraMemoryState,
  AcraPerceptionResult,
} from './types';

/**
 * 11. DENEYİMDEN ÖĞRENME MEKANİZMASI (Experience-Based Learning Engine):
 * Strictly obeys Rule #8: Learning ONLY updates verified 4-layer data structures
 * (Semantic verified facts/rules, Episodic history, Procedural strategy weights).
 * NEVER mutates or rewrites executable program code!
 */
export function applyExperienceLearning(params: {
  prevMemory: AcraMemoryState;
  perception: AcraPerceptionResult;
  board: AcraBlackboard;
  plan: AcraExecutionPlan;
  audit: AcraAuditReport;
  strategyId: string;
  novelConclusionsCount: number;
  overallConfidence: number;
}): {nextMemory: AcraMemoryState; learningDelta: AcraLearningDelta} {
  const {
    prevMemory,
    perception,
    board,
    plan,
    audit,
    strategyId,
    novelConclusionsCount,
    overallConfidence,
  } = params;
  const now = Date.now();

  // 1. Semantic layer promotion — STRICTLY gated by Independent Auditor approvals
  const inferenceFacts = board.inferences.map((i) => i.conclusionProposition);
  const specialistFacts = board.specialistContributions.flatMap((c) => c.proposedPropositions);
  const allCandidateFacts = [...board.propositions, ...inferenceFacts, ...specialistFacts];

  const {nextSemantic, promotedFacts, promotedRules} = commitVerifiedToSemanticMemory(
    prevMemory,
    allCandidateFacts,
    board.rules,
    audit,
  );

  // 2. Procedural layer reinforcement based on audit outcome + novel discovery
  const verifiedNovelConclusionsCount = board.inferences.filter(
    (inference) => inference.isNovelConclusion && inference.auditStatus === 'onaylandi',
  ).length;
  const verifiedProgress = verifiedNovelConclusionsCount > 0 || promotedFacts + promotedRules > 0;
  const positiveOutcome = audit.passed && verifiedProgress;
  const negativeOutcome = !audit.passed;
  // Neutral sessions neither reward nor punish a strategy: only verified progress changes weight.
  const deltaWeight = positiveOutcome ? 0.03 : negativeOutcome ? -0.04 : 0;
  const nextProcedural = prevMemory.procedural.map((strat) => {
    if (strat.id !== strategyId) return strat;
    return {
      ...strat,
      weight: Number(Math.max(0.15, Math.min(0.99, strat.weight + deltaWeight)).toFixed(2)),
      usageCount: strat.usageCount + 1,
      successCount: strat.successCount + (positiveOutcome ? 1 : 0),
      failureCount: strat.failureCount + (negativeOutcome ? 1 : 0),
      lastUpdatedAt: now,
    };
  });

  // 3. Episodic layer record
  const lessonLearned = !audit.passed
    ? `${audit.blockedFromSemanticCount} hatalı/kanıtsız parça engellendi; strateji başarısız denetim nedeniyle ağırlık kaybetti.`
    : positiveOutcome
      ? `"${strategyId}" stratejisi ${novelConclusionsCount} yeni çıkarım üretti; semantik bellek ${promotedFacts} olgu / ${promotedRules} kural kazandı.`
      : `"${strategyId}" oturumunda yeni doğrulanmış bilgi oluşmadı; strateji ağırlığı nötr bırakıldı.`;

  const nextEpisodic = appendEpisodeToMemory(prevMemory, {
    id: `ep-${now.toString(36)}`,
    timestamp: now,
    goal: perception.goal.slice(0, 140),
    intent: perception.intent,
    cyclesRun: plan.cyclesRun,
    novelConclusionsCount: verifiedNovelConclusionsCount,
    auditPassed: audit.passed,
    blockedFalseClaims: audit.blockedFromSemanticCount,
    overallConfidence,
    lessonLearned,
  });

  // 4. Working layer bounded snapshot (7±2 capacity = max 9 entities)
  const nextWorking = {
    lastSessionId: board.sessionId,
    activeGoal: perception.goal.slice(0, 120),
    focusEntities: perception.entities.slice(0, 9),
    pendingGapCount: board.gaps.filter((g) => !g.resolved).length,
    lastCycleCount: plan.cyclesRun,
  };

  const nextMemory: AcraMemoryState = {
    version: 1,
    working: nextWorking,
    episodic: nextEpisodic,
    semantic: nextSemantic,
    procedural: nextProcedural,
    updatedAt: now,
  };

  const learningDelta: AcraLearningDelta = {
    factsPromotedToSemantic: promotedFacts,
    rulesPromotedToSemantic: promotedRules,
    falseClaimsBlocked: audit.blockedFromSemanticCount,
    strategyUpdatedId: strategyId,
    strategyWeightDelta: deltaWeight,
    note: lessonLearned,
  };

  return {nextMemory, learningDelta};
}
