import {
  AcraBlackboard,
  AcraEvent,
  AcraEventType,
  AcraGap,
  AcraHypothesis,
  AcraInferenceRecord,
  AcraProposition,
  AcraRule,
  AcraSpecialistContribution,
} from './types';

export type AcraEventListener = (event: AcraEvent) => void;

/**
 * In-process typed Event Bus connecting Başlider's cognitive core, specialist agents,
 * independent auditor, and metacognition module with zero external network calls.
 */
export class AcraEventBus {
  private listeners = new Map<AcraEventType | '*', Set<AcraEventListener>>();
  private log: AcraEvent[] = [];

  subscribe(type: AcraEventType | '*', listener: AcraEventListener): () => void {
    const bucket = this.listeners.get(type) || new Set<AcraEventListener>();
    bucket.add(listener);
    this.listeners.set(type, bucket);
    return () => {
      bucket.delete(listener);
    };
  }

  publish(cycle: number, type: AcraEventType, emitter: string, summary: string): AcraEvent {
    const evt: AcraEvent = {
      id: `evt-${Date.now().toString(36)}-${this.log.length + 1}`,
      timestamp: Date.now(),
      cycle,
      type,
      emitter,
      summary,
    };
    this.log.push(evt);
    const exact = this.listeners.get(type);
    exact?.forEach((fn) => fn(evt));
    const wildcard = this.listeners.get('*');
    wildcard?.forEach((fn) => fn(evt));
    return evt;
  }

  getEvents(): AcraEvent[] {
    return [...this.log];
  }
}

export function createBlackboard(sessionId: string, goal: string): AcraBlackboard {
  return {
    sessionId,
    goal,
    activeCycle: 1,
    propositions: [],
    rules: [],
    inferences: [],
    hypotheses: [],
    gaps: [],
    specialistContributions: [],
    contradictions: [],
  };
}

export function addPropositionToBlackboard(board: AcraBlackboard, prop: AcraProposition): void {
  const dup = board.propositions.find(
    (p) =>
      p.subject === prop.subject &&
      p.relation === prop.relation &&
      p.object === prop.object &&
      p.polarity === prop.polarity,
  );
  if (!dup) {
    board.propositions.push(prop);
  }
}

export function addRuleToBlackboard(board: AcraBlackboard, rule: AcraRule): void {
  const dup = board.rules.find(
    (r) =>
      r.kind === rule.kind &&
      r.antecedent.relation === rule.antecedent.relation &&
      r.antecedent.object === rule.antecedent.object &&
      r.consequent.relation === rule.consequent.relation &&
      r.consequent.object === rule.consequent.object &&
      r.consequent.polarity === rule.consequent.polarity,
  );
  if (!dup) {
    board.rules.push(rule);
  }
}

export function addInferenceToBlackboard(board: AcraBlackboard, inf: AcraInferenceRecord): void {
  const dup = board.inferences.find(
    (i) =>
      i.conclusionProposition.subject === inf.conclusionProposition.subject &&
      i.conclusionProposition.relation === inf.conclusionProposition.relation &&
      i.conclusionProposition.object === inf.conclusionProposition.object &&
      i.conclusionProposition.polarity === inf.conclusionProposition.polarity,
  );
  if (!dup) {
    board.inferences.push(inf);
  }
}

export function addHypothesisToBlackboard(board: AcraBlackboard, hyp: AcraHypothesis): void {
  if (!board.hypotheses.some((h) => h.statement === hyp.statement)) {
    board.hypotheses.push(hyp);
  }
}

export function addGapToBlackboard(board: AcraBlackboard, gap: AcraGap): void {
  if (!board.gaps.some((g) => g.description === gap.description)) {
    board.gaps.push(gap);
  }
}

export function addSpecialistContribution(
  board: AcraBlackboard,
  contrib: AcraSpecialistContribution,
): void {
  board.specialistContributions.push(contrib);
}
