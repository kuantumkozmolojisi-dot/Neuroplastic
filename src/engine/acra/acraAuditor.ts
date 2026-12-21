import {
  AcraAuditReport,
  AcraBlackboard,
  AcraMemoryState,
  AcraProposition,
  AuditStatus,
} from './types';

function propSignature(p: AcraProposition): string {
  return `${p.subject}|${p.relation}|${p.object}`;
}

/**
 * 8. BAĞIMSIZ DENETÇİ (Independent Zero-Trust Auditor):
 * Enforces ACRA Rules #4, #5, #6:
 * - Never trusts specialist agents or Başlider inferences automatically.
 * - Verifies explicit premiseIds & evidenceTrail presence.
 * - Detects internal contradictions & semantic memory conflicts.
 * - Blocks ungrounded, circular, or false claims from entering verified Semantic Memory.
 */
export function auditReasoningSession(
  board: AcraBlackboard,
  semanticMemory: AcraMemoryState['semantic'],
): AcraAuditReport {
  const approvedIds: string[] = [];
  const rejectedIds: string[] = [];
  const contradictions: string[] = [];
  const findings: Array<{targetId: string; status: AuditStatus; reason: string}> = [];

  const allKnownFacts = [...board.propositions, ...semanticMemory.facts];
  const signMap = new Map<string, AcraProposition[]>();
  for (const f of allKnownFacts) {
    const key = propSignature(f);
    const list = signMap.get(key) || [];
    list.push(f);
    signMap.set(key, list);
  }

  for (const [sig, group] of signMap.entries()) {
    const hasPos = group.some((g) => g.polarity === 1);
    const hasNeg = group.some((g) => g.polarity === -1);
    if (hasPos && hasNeg) {
      contradictions.push(`Doğrudan çelişki: "${sig.replace(/\|/g, ' ')}" hem olumlu hem olumsuz iddia içeriyor.`);
    }
  }

  // 1. Audit Specialist Contributions (Zero-trust check)
  for (const contrib of board.specialistContributions) {
    if (contrib.proposedPropositions.length === 0 && contrib.findings.length === 0) {
      contrib.auditStatus = 'reddedildi';
      contrib.rejectionReason = 'Boş çıktı: kanıt veya bulgu sunmadı.';
      rejectedIds.push(contrib.agentId);
      findings.push({
        targetId: contrib.agentId,
        status: 'reddedildi',
        reason: contrib.rejectionReason,
      });
      continue;
    }

    // Findings-only specialists provide useful analysis, but without a proposition
    // that can be checked against premises they are not verified knowledge.
    if (contrib.proposedPropositions.length === 0) {
      contrib.auditStatus = 'ihtiyatli';
      contrib.rejectionReason =
        'Yalnızca analiz bulgusu sunuldu; öncül düzeyinde doğrulanabilir önerme bulunmadığı için kesin bilgi olarak onaylanmadı.';
      findings.push({
        targetId: contrib.agentId,
        status: 'ihtiyatli',
        reason: contrib.rejectionReason,
      });
      continue;
    }

    let conflictFound = false;
    for (const prop of contrib.proposedPropositions) {
      if (prop.evidenceIds.length === 0) {
        prop.auditStatus = 'reddedildi';
        conflictFound = true;
        rejectedIds.push(prop.id);
        findings.push({
          targetId: prop.id,
          status: 'reddedildi',
          reason: `Kanıt kimliği eksik (${contrib.agentName}).`,
        });
        continue;
      }

      if (prop.evidenceIds.includes('unverified-math')) {
        prop.auditStatus = 'reddedildi';
        conflictFound = true;
        rejectedIds.push(prop.id);
        findings.push({
          targetId: prop.id,
          status: 'reddedildi',
          reason: `Sayısal yerine koyma doğrulaması başarısız (${contrib.agentName}): "${prop.rawText}"`,
        });
        continue;
      }

      const conflicting = allKnownFacts.find(
        (kf) =>
          kf.subject === prop.subject &&
          kf.relation === prop.relation &&
          kf.object === prop.object &&
          kf.polarity !== prop.polarity,
      );
      if (conflicting) {
        prop.auditStatus = 'reddedildi';
        conflictFound = true;
        rejectedIds.push(prop.id);
        const msg = `${contrib.agentName} önermesi ("${prop.rawText}") mevcut bilgiyle ("${conflicting.rawText}") çelişiyor; semantik belleğe alınmadı.`;
        contradictions.push(msg);
        findings.push({targetId: prop.id, status: 'reddedildi', reason: msg});
      } else {
        prop.auditStatus = prop.confidence >= 0.7 ? 'onaylandi' : 'ihtiyatli';
        approvedIds.push(prop.id);
      }
    }

    if (conflictFound) {
      contrib.auditStatus = 'reddedildi';
      contrib.rejectionReason = 'Önermelerinde çelişki veya eksik kanıt saptandı.';
    } else if (contrib.confidence < 0.65) {
      contrib.auditStatus = 'ihtiyatli';
      findings.push({
        targetId: contrib.agentId,
        status: 'ihtiyatli',
        reason: 'Düşük güven skoru; ihtiyatlı kabul edildi.',
      });
    } else {
      contrib.auditStatus = 'onaylandi';
      approvedIds.push(contrib.agentId);
      findings.push({
        targetId: contrib.agentId,
        status: 'onaylandi',
        reason: 'Kanıt izi ve iç tutarlılık doğrulandı.',
      });
    }
  }

  // 2. Audit Başlider's own Inferences
  const knownPremiseIds = new Set([
    ...board.propositions.map((item) => item.id),
    ...board.rules.map((item) => item.id),
    ...board.inferences.map((item) => item.conclusionProposition.id),
    ...semanticMemory.facts.map((item) => item.id),
    ...semanticMemory.rules.map((item) => item.id),
  ]);
  for (const inf of board.inferences) {
    // A non-empty citation is not enough: every premise must resolve to a real board or memory item.
    const unknownPremises = inf.premiseIds.filter((premiseId) => !knownPremiseIds.has(premiseId));
    if (unknownPremises.length > 0) {
      inf.auditStatus = 'reddedildi';
      inf.auditNote = `Bilinmeyen dayanak kimliği: ${unknownPremises.join(', ')}.`;
      rejectedIds.push(inf.id);
      findings.push({targetId: inf.id, status: 'reddedildi', reason: inf.auditNote});
      continue;
    }
    // Reject missing premise or circular proof
    if (inf.premiseIds.length === 0 || inf.evidenceTrail.length === 0) {
      inf.auditStatus = 'reddedildi';
      inf.auditNote = 'Dayanak/kanıt zinciri boş olduğu için reddedildi.';
      rejectedIds.push(inf.id);
      findings.push({targetId: inf.id, status: 'reddedildi', reason: inf.auditNote});
      continue;
    }
    if (inf.premiseIds.includes(inf.conclusionProposition.id)) {
      inf.auditStatus = 'reddedildi';
      inf.auditNote = 'Döngüsel akıl yürütme saptandı.';
      rejectedIds.push(inf.id);
      findings.push({targetId: inf.id, status: 'reddedildi', reason: inf.auditNote});
      continue;
    }

    // Check against semantic memory & input contradictions
    const cp = inf.conclusionProposition;
    const contra = allKnownFacts.find(
      (kf) =>
        kf.subject === cp.subject &&
        kf.relation === cp.relation &&
        kf.object === cp.object &&
        kf.polarity !== cp.polarity,
    );
    if (contra) {
      inf.auditStatus = 'reddedildi';
      inf.auditNote = `Çıkarım mevcut doğrulanmış/girdi olgu ("${contra.rawText}") ile çeliştiği için bloke edildi.`;
      rejectedIds.push(inf.id);
      contradictions.push(inf.auditNote);
      findings.push({targetId: inf.id, status: 'reddedildi', reason: inf.auditNote});
      continue;
    }

    // Inductive generalizations remain cautious until supported by rule or >= 3 verified instances
    if (inf.mode === 'tumevarim' && inf.premiseIds.length < 3) {
      inf.auditStatus = 'ihtiyatli';
      cp.auditStatus = 'ihtiyatli';
      inf.auditNote = 'Tümevarım henüz 3 bağımsız örneğe ulaşmadığı için hipotez/ihtiyatlı düzeyde tutuldu.';
      findings.push({targetId: inf.id, status: 'ihtiyatli', reason: inf.auditNote});
      continue;
    }

    if (inf.mode === 'abduksiyon') {
      inf.auditStatus = 'ihtiyatli';
      cp.auditStatus = 'ihtiyatli';
      inf.auditNote = 'Abdüktif çıkarım en güçlü aday açıklama olarak işaretlendi (kesin olgu sayılmaz).';
      findings.push({targetId: inf.id, status: 'ihtiyatli', reason: inf.auditNote});
      continue;
    }

    inf.auditStatus = 'onaylandi';
    cp.auditStatus = 'onaylandi';
    inf.auditNote = 'Tümdengelim kanıt zinciri geçerli ve çelişkisiz.';
    approvedIds.push(inf.id);
    approvedIds.push(cp.id);
    findings.push({targetId: inf.id, status: 'onaylandi', reason: inf.auditNote});
  }

  // 3. Approve direct well-grounded input propositions that have no contradiction
  for (const p of board.propositions) {
    if (p.source === 'girdi' && p.evidenceIds.length > 0) {
      const contra = allKnownFacts.find(
        (kf) =>
          kf.id !== p.id &&
          kf.subject === p.subject &&
          kf.relation === p.relation &&
          kf.object === p.object &&
          kf.polarity !== p.polarity,
      );
      if (contra) {
        p.auditStatus = 'reddedildi';
        rejectedIds.push(p.id);
      } else {
        p.auditStatus = 'onaylandi';
        approvedIds.push(p.id);
      }
    }
  }

  for (const r of board.rules) {
    if ((r.source === 'girdi' || r.source === 'cikarim') && contradictions.length === 0) {
      r.auditStatus = 'onaylandi';
      approvedIds.push(r.id);
    } else if (r.source === 'girdi' || r.source === 'cikarim') {
      r.auditStatus = 'ihtiyatli';
    }
  }

  board.contradictions = Array.from(new Set(contradictions));
  const reviewedCount =
    board.specialistContributions.length + board.inferences.length + board.propositions.length;
  const blockedFromSemanticCount = rejectedIds.length;
  const passed = contradictions.length === 0 && rejectedIds.length === 0;

  return {
    passed,
    reviewedCount,
    approvedIds: Array.from(new Set(approvedIds)),
    rejectedIds: Array.from(new Set(rejectedIds)),
    blockedFromSemanticCount,
    contradictionsDetected: board.contradictions,
    findings,
    summary: passed
      ? `Denetim geçti: ${approvedIds.length} öğe onaylandı; çelişki veya kanıtsız iddia yok.`
      : `Denetim uyarısı: ${blockedFromSemanticCount} öğe reddedilip semantik bellekten engellendi (${board.contradictions.length} çelişki).`,
  };
}
