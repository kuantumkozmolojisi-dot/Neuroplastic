import {
  AcraHypothesis,
  AcraInferenceRecord,
  AcraProposition,
  AcraRule,
} from './types';

function makeHypId(n: number): string {
  return `hyp-${Date.now().toString(36)}-${n}`;
}

/**
 * 4. HİPOTEZ MOTORU (Hypothesis Generator & Tester):
 * Produces multiple competing explanations (from abduction, induction, or uncertain gaps)
 * and evaluates each against supporting & contradicting propositions/rules.
 */
export function generateAndTestHypotheses(params: {
  propositions: AcraProposition[];
  rules: AcraRule[];
  inferences: AcraInferenceRecord[];
}): AcraHypothesis[] {
  const candidates: AcraHypothesis[] = [];
  let seq = 1;

  // 1. Convert abductive causes into testable competing hypotheses
  const abductives = params.inferences.filter((i) => i.mode === 'abduksiyon');
  for (const abd of abductives) {
    const cause = abd.conclusionProposition.object;
    const contra = params.propositions.filter(
      (p) =>
        p.polarity === -1 &&
        (p.object.includes(cause) || cause.includes(p.object)),
    );
    const support = abd.premiseIds;
    const score =
      contra.length > 0
        ? Math.max(12, Math.round(abd.confidence * 100) - 48)
        : Math.min(92, Math.round(abd.confidence * 100) + support.length * 4);

    candidates.push({
      id: makeHypId(seq++),
      statement: `Hipotez: Gözlenen durumun nedeni "${cause}" olabilir.`,
      proposedCause: cause,
      supportingEvidenceIds: support,
      counterEvidenceIds: contra.map((c) => c.id),
      plausibilityScore: score,
      status: contra.length > 0 ? 'elenmis' : score >= 65 ? 'desteklendi' : 'belirsiz',
      testSummary:
        contra.length > 0
          ? `Karşı kanıt nedeniyle elendi (${contra.map((c) => c.rawText).join('; ')}).`
          : `${support.length} gözlem/kural tarafından destekleniyor; çelişen kanıt bulunmadı.`,
    });
  }

  // 2. Convert inductive generalizations into falsifiable hypotheses
  const inductives = params.inferences.filter((i) => i.mode === 'tumevarim');
  for (const ind of inductives) {
    const predObj = ind.conclusionProposition.object;
    const contra = params.propositions.filter(
      (p) => p.polarity === -1 && (p.object === predObj || p.object.includes(predObj)),
    );
    const score =
      contra.length > 0
        ? 22
        : Math.min(82, Math.round(ind.confidence * 100) + ind.premiseIds.length * 3);

    candidates.push({
      id: makeHypId(seq++),
      statement: `Genelleme Hipotezi: Bu kümedeki varlıkların tümü "${predObj}" özelliği taşıyabilir.`,
      proposedCause: predObj,
      supportingEvidenceIds: ind.premiseIds,
      counterEvidenceIds: contra.map((c) => c.id),
      plausibilityScore: score,
      status: contra.length > 0 ? 'elenmis' : ind.premiseIds.length >= 3 ? 'desteklendi' : 'belirsiz',
      testSummary:
        contra.length > 0
          ? `Ters örnek genellemeyi çürüttü (${contra[0].rawText}).`
          : `${ind.premiseIds.length} pozitif örnekle tutarlı; karşı örnek taramasında çürütülmedi.`,
    });
  }

  // 3. Ensure at least an alternative null/confounding hypothesis exists when competing explanations exist
  if (candidates.length === 1) {
    const primary = candidates[0];
    candidates.push({
      id: makeHypId(seq++),
      statement: `Alternatif Hipotez: "${primary.proposedCause}" dışında henüz gözlenmemiş ikincil bir etken rol oynuyor olabilir.`,
      proposedCause: 'gozlenmemis_ikincil_etken',
      supportingEvidenceIds: [],
      counterEvidenceIds: primary.supportingEvidenceIds,
      plausibilityScore: Math.max(25, 100 - primary.plausibilityScore),
      status: primary.status === 'desteklendi' ? 'belirsiz' : 'desteklendi',
      testSummary:
        'Doğrudan gözlemsel kanıtı olmadığı için şimdilik düşük öncelikli kontrol hipotezi olarak tutuluyor.',
    });
  }

  return candidates.sort((a, b) => b.plausibilityScore - a.plausibilityScore);
}
