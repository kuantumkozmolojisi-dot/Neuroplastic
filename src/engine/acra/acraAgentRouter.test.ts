import {describe, expect, it} from 'vitest';
import {auditReasoningSession} from './acraAuditor';
import {createInitialAcraMemory} from './acraMemory';
import {scoreAcraAgentRouting} from './acraAgentRouter';
import {perceiveInput} from './acraPerception';
import {applyExperienceLearning} from './acraLearning';
import type {AcraBlackboard, AcraExecutionPlan} from './types';

describe('ACRA specialist routing and evidence discipline', () => {
  it('routes explicit mathematical tasks to Sayman', () => {
    const input = '3x + 5 = 20 denklemini çöz ve sonucu kontrol et';
    const decision = scoreAcraAgentRouting(input, perceiveInput(input)).find((route) => route.agentId === 'acra-uzman-matematik');
    expect(decision?.selected).toBe(true);
    expect(decision?.reasons.length).toBeGreaterThan(0);
  });
  it('routes Python code tasks to Piton', () => {
    const input = 'Python kodunda eval ve exec kullanımını incele';
    const decision = scoreAcraAgentRouting(input, perceiveInput(input)).find((route) => route.agentId === 'acra-uzman-python');
    expect(decision?.selected).toBe(true);
  });
  it('routes root-cause questions to Kalkan', () => {
    const input = 'Sunucu neden yavaşladı, olası kök nedenleri ve çözümü bul';
    const decision = scoreAcraAgentRouting(input, perceiveInput(input)).find((route) => route.agentId === 'acra-uzman-strateji');
    expect(decision?.selected).toBe(true);
  });

  it('rejects inferences that cite unknown premise IDs', () => {
    const conclusion = {
      id: 'cprop-unknown-premise',
      subject: 'X',
      relation: 'is_a',
      object: 'Y',
      polarity: 1 as const,
      quantifier: 'tekil' as const,
      rawText: 'X bir Y',
      source: 'cikarim' as const,
      evidenceIds: ['test-evidence'],
      confidence: 0.9,
      auditStatus: 'bekliyor' as const,
    };
    const board: AcraBlackboard = {
      sessionId: 'unknown-premise-session', goal: 'kanıt denetimi', activeCycle: 1,
      propositions: [], rules: [],
      inferences: [{
        id: 'inf-unknown-premise', mode: 'tumdengelim', premiseIds: ['not-in-blackboard'],
        ruleUsed: 'test rule', conclusionText: 'X bir Y', conclusionProposition: conclusion,
        evidenceTrail: ['test trail'], confidence: 0.9, isNovelConclusion: true,
        cycle: 1, auditStatus: 'bekliyor',
      }],
      hypotheses: [], gaps: [], specialistContributions: [], contradictions: [],
    };
    const report = auditReasoningSession(board, createInitialAcraMemory().semantic);
    expect(board.inferences[0].auditStatus).toBe('reddedildi');
    expect(report.rejectedIds).toContain('inf-unknown-premise');
  });


  it('accepts valid chained inferences whose premise IDs resolve to board items', () => {
    const makeProposition = (id: string, subject: string, object: string, source: 'girdi' | 'cikarim') => ({
      id, subject, relation: 'is_a', object, polarity: 1 as const, quantifier: 'tekil' as const,
      rawText: `${subject} bir ${object}`, source, evidenceIds: ['test-evidence'],
      confidence: 0.9, auditStatus: 'bekliyor' as const,
    });
    const inputFact = makeProposition('input-premise', 'A', 'B', 'girdi');
    const firstConclusion = makeProposition('derived-first', 'A', 'C', 'cikarim');
    const secondConclusion = makeProposition('derived-second', 'A', 'D', 'cikarim');
    const board: AcraBlackboard = {
      sessionId: 'valid-chain-session', goal: 'zincirleme çıkarım', activeCycle: 1,
      propositions: [inputFact], rules: [],
      inferences: [
        {
          id: 'inf-first', mode: 'tumdengelim', premiseIds: ['input-premise'],
          ruleUsed: 'first rule', conclusionText: firstConclusion.rawText,
          conclusionProposition: firstConclusion, evidenceTrail: [inputFact.rawText],
          confidence: 0.9, isNovelConclusion: true, cycle: 1, auditStatus: 'bekliyor',
        },
        {
          id: 'inf-second', mode: 'tumdengelim', premiseIds: ['derived-first'],
          ruleUsed: 'second rule', conclusionText: secondConclusion.rawText,
          conclusionProposition: secondConclusion, evidenceTrail: [firstConclusion.rawText],
          confidence: 0.9, isNovelConclusion: true, cycle: 1, auditStatus: 'bekliyor',
        },
      ],
      hypotheses: [], gaps: [], specialistContributions: [], contradictions: [],
    };
    const report = auditReasoningSession(board, createInitialAcraMemory().semantic);
    expect(board.inferences.every((item) => item.auditStatus === 'onaylandi')).toBe(true);
    expect(report.passed).toBe(true);
  });

  it('keeps findings-only specialists cautious instead of treating reports as verified facts', () => {
    const board: AcraBlackboard = {
      sessionId: 'test-session', goal: 'test', activeCycle: 1, propositions: [], rules: [],
      inferences: [], hypotheses: [], gaps: [],
      specialistContributions: [{
        agentId: 'acra-uzman-mantik', agentName: 'Pusula', domain: 'Mantık', summary: 'Kural taraması tamamlandı.',
        proposedPropositions: [], proposedRules: [], findings: ['İki mantıksal kural incelendi.'],
        confidence: 0.99, auditStatus: 'bekliyor',
      }],
      contradictions: [],
    };
    const report = auditReasoningSession(board, createInitialAcraMemory().semantic);
    expect(board.specialistContributions[0].auditStatus).toBe('ihtiyatli');
    expect(report.approvedIds).not.toContain('acra-uzman-mantik');
    expect(report.passed).toBe(true);
  });
  it('does not reward a strategy for an audit-passing session with no verified progress', () => {
    const memory = createInitialAcraMemory();
    const plan: AcraExecutionPlan = {maxCycles: 1, cyclesRun: 1, replanCount: 0, loopGuardTriggered: false, replanReasons: [], steps: []};
    const board: AcraBlackboard = {
      sessionId: 'neutral-session', goal: 'nötr oturum', activeCycle: 1, propositions: [], rules: [],
      inferences: [], hypotheses: [], gaps: [], specialistContributions: [], contradictions: [],
    };
    const perception = perceiveInput('Nöroplastisite hakkında düşün');
    const audit = {passed: true, reviewedCount: 0, approvedIds: [], rejectedIds: [], blockedFromSemanticCount: 0, contradictionsDetected: [], findings: [], summary: 'Denetim geçti.'};
    const result = applyExperienceLearning({prevMemory: memory, perception, board, plan, audit, strategyId: 'strat-general-synthesis', novelConclusionsCount: 0, overallConfidence: 50});
    expect(result.learningDelta.strategyWeightDelta).toBe(0);
    const strategy = result.nextMemory.procedural.find((item) => item.id === 'strat-general-synthesis')!;
    expect(strategy.successCount).toBe(0);
    expect(strategy.failureCount).toBe(0);
  });
});