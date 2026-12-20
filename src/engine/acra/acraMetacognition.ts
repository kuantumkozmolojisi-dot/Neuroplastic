import {
  AcraAuditReport,
  AcraBlackboard,
  AcraExecutionPlan,
  AcraMetacognitionReport,
} from './types';

/**
 * 10. METABİLİŞ MOTORU (Metacognitive Self-Evaluation):
 * Evaluates Başlider's own reasoning process: assumption count, epistemic confidence calibration,
 * potential blind spots, and whether the reasoning loop stalled.
 */
export function evaluateMetacognition(params: {
  board: AcraBlackboard;
  plan: AcraExecutionPlan;
  audit: AcraAuditReport;
  claimedConfidence: number;
}): AcraMetacognitionReport {
  const {board, plan, audit, claimedConfidence} = params;
  const epistemicWarnings: string[] = [];
  const blindSpots: string[] = [];

  const assumptionCount =
    board.inferences.filter((i) => i.mode !== 'tumdengelim').length +
    board.hypotheses.filter((h) => h.status === 'belirsiz').length;

  const novelDeductive = board.inferences.filter(
    (i) => i.mode === 'tumdengelim' && i.auditStatus === 'onaylandi',
  ).length;
  const unresolvedGaps = board.gaps.filter((g) => !g.resolved).length;

  if (audit.rejectedIds.length > 0) {
    epistemicWarnings.push(
      `Kendi çıkarım veya uzman çıktılarında ${audit.rejectedIds.length} tutarsız/kanıtsız parça denetçi tarafından yakalandı.`,
    );
  }
  if (unresolvedGaps > 0) {
    blindSpots.push(`${unresolvedGaps} bilgi boşluğu henüz kapanmadı; ek öncül verisi gerekebilir.`);
  }
  if (board.inferences.length === 0 && board.specialistContributions.length === 0) {
    blindSpots.push('Yeterli mantıksal çıkarım veya uzman bulgusu üretilemedi.');
  }
  if (board.hypotheses.length === 1) {
    blindSpots.push('Tek bir açıklama hipotezi değerlendirildi; karşıt alternatifler sınırlı kaldı.');
  }
  if (plan.loopGuardTriggered) {
    epistemicWarnings.push('Sonsuz düşünme koruması erken çıkış yaptı; veri tekrarı nedeniyle döngü durduruldu.');
  }

  // Calibration score checks whether confidence is justified by verified inferences & audit
  let calibration = 88;
  if (!audit.passed) calibration -= 22;
  if (unresolvedGaps > 0) calibration -= Math.min(18, unresolvedGaps * 6);
  if (claimedConfidence > 85 && novelDeductive === 0 && board.propositions.length === 0) {
    calibration -= 15;
    epistemicWarnings.push('Aşırı güven riski: doğrulanmış çoklu çıkarım olmadan yüksek güven beyan edildi.');
  }
  if (novelDeductive >= 2 && audit.passed) {
    calibration += 4;
  }
  calibration = Math.max(25, Math.min(99, calibration));

  const thoughtSteps: string[] = [
    `1. Veri & Öncül Envanteri: ${board.propositions.length} önerme ve ${board.rules.length} kural üzerinden ${board.specialistContributions.length} uzman görüşü toplandı.`,
    `2. Çıkarım & Hipotez Sınaması: ${novelDeductive} kesin tümdengelim, ${assumptionCount} varsayım/aday açıklama değerlendirildi.`,
    `3. Denetim & Çelişki Taraması: ${audit.passed ? 'Çelişki saptanmadı; tüm kanıtlar geçti.' : `${audit.rejectedIds.length} sorunlu iddia bloklandı.`}`,
    `4. Kör Nokta & Döngü Kontrolü: ${blindSpots.length === 0 ? 'Kritik kör nokta yok.' : blindSpots.join(' ')} (Döngü koruması: ${plan.loopGuardTriggered ? 'Devreye girdi' : `${plan.cyclesRun} döngüde yakınsadı`}).`,
  ];

  const confidenceRationale = `Kalibrasyon %${calibration}: ${novelDeductive} onaylı tümdengelim + %${claimedConfidence} beyan edilen güven − ${unresolvedGaps} açık boşluk.`;

  const selfCritique =
    epistemicWarnings.length === 0 && blindSpots.length === 0
      ? `Öz-değerlendirme dengeli (%${calibration} kalibrasyon): ${thoughtSteps[1]} Kanıt zinciri denetimden geçti.`
      : `Öz-eleştiri (%${calibration} kalibrasyon): ${[...epistemicWarnings, ...blindSpots].join(' ')}`;

  return {
    calibrationScore: calibration,
    assumptionCount,
    epistemicWarnings,
    blindSpots,
    loopRiskDetected: plan.loopGuardTriggered,
    thoughtSteps,
    confidenceRationale,
    selfCritique,
  };
}
