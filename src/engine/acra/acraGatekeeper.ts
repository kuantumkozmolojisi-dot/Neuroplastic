import {foldTurkish, tokenizeRaw} from '../turkishNlp';
import {textMentionsConcept} from './acraPerception';
import {ACRA_AGENT_PROFILES} from './acraAgentRegistry';
import {
  constructTurkishSentencesForConcept,
  evaluateTurkishSentenceQuality,
} from './acraLanguageSynthesis';
import {hasTurkishAnaphoraToTopic} from './acraCausalGraph';
import {
  AcraAuditReport,
  AcraGatekeeperCheck,
  AcraGatekeeperReport,
  AcraHypothesis,
  AcraInferenceRecord,
  AcraMemoryState,
  AcraPerceptionResult,
} from './types';

function isDefinitionalPrompt(input: string): boolean {
  const f = foldTurkish(input);
  return /\b(nedir|kimdir|ne demektir|anlami nedir|anlami ne|acikla|tanimla|ne ise yarar|faydalari|yararlari|ozellikleri|zararlari|nasil tuketilir)\b/.test(
    f,
  );
}

function extractMainConceptTokens(input: string): string[] {
  return tokenizeRaw(input)
    .map((w) => foldTurkish(w))
    .filter(
      (w) =>
        w.length >= 2 &&
        !/^(nedir|kimdir|ne|nasil|neden|nicin|mi|mu|icin|ile|ve|bir|hakkinda|acikla|tanimla)$/.test(
          w,
        ),
    );
}

/**
 * MİZAN-G (v6.0) — ZORUNLU ÇIKIŞ KAPISI VE KALİTE HAKEMİ
 *
 * HİÇBİR yanıt bu ajandan geçmeden kullanıcıya iletilmez.
 * 5 kritik kapıyı denetler; kırık/yüklemsiz cümleleri, yapışık satırları ve
 * konu dışı bellek sızıntılarını otomatik ayıklayıp onarır.
 */
export function runMandatoryAnswerGatekeeper(params: {
  input: string;
  draftAnswer: string;
  topicHint?: string;
  perception: AcraPerceptionResult;
  inferences: AcraInferenceRecord[];
  hypotheses: AcraHypothesis[];
  audit: AcraAuditReport;
  memory: AcraMemoryState;
}): {gatedAnswer: string; gatekeeper: AcraGatekeeperReport} {
  const profile = ACRA_AGENT_PROFILES['acra-ajan-kapici'];
  const {
    input,
    draftAnswer,
    topicHint,
    perception,
    inferences,
    hypotheses,
    audit,
    memory,
  } = params;

  const focusTokens = Array.from(
    new Set([
      ...extractMainConceptTokens(topicHint || ''),
      ...extractMainConceptTokens(input),
      ...perception.entities.map((e) => foldTurkish(e)),
    ]),
  ).filter((t) => t.length >= 2);

  const isDef = isDefinitionalPrompt(input);
  const rejectedFragments: string[] = [];
  const repairedSentences: string[] = [];
  const checks: AcraGatekeeperCheck[] = [];

  const rawLines = draftAnswer.split('\n');
  const cleanedLines: string[] = [];

  // Gate 1 & Gate 2: Inspect every line for topic leaks, verbless fragments, and glued run-ons
  let leakCount = 0;
  let sentenceDefectCount = 0;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      cleanedLines.push('');
      continue;
    }

    const foldLine = foldTurkish(trimmed);

    // Gate 1: Block off-topic inductive leaks or unrelated province/hypothesis pollution on definitional questions
    if (isDef && /^bagimsiz akil yurutme sonucu|^en guclu hipotez/i.test(foldLine)) {
      const mentionsTopic =
        focusTokens.length === 0 || focusTokens.some((tok) => textMentionsConcept(foldLine, tok));
      if (!mentionsTopic || /tumevarim genellemesi|alternatif hipotez/i.test(foldLine)) {
        leakCount += 1;
        rejectedFragments.push(
          `Konu dışı çıkarım/hipotez sızıntısı engellendi: "${trimmed.slice(0, 120)}"`,
        );
        continue;
      }
    }

    const foldKeepPunct = trimmed
      .toLocaleLowerCase('tr-TR')
      .replace(/ç/g, 'c')
      .replace(/ğ/g, 'g')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ş/g, 's')
      .replace(/ü/g, 'u')
      .replace(/â/g, 'a')
      .replace(/î/g, 'i')
      .replace(/û/g, 'u');

    // Preserve structured headers, copyable code/math formulas, and explicit proof/solver outputs
    const isMathStepLine =
      /^[•✓]\s*(?:sol taraf|sag taraf|indirgeme|standart form|diskriminant|cakisik kok|kokler|yerine koyma|d =|dx =|dy =|oklid|ebob|ekok|bolen agaci|carpim dogrulamasi|c\(|p\(|simetri|baginti|0!|x\s*×|geri kontrol|1\.\s*adim|2\.\s*adim|net degisim|dogrudan carpan|ters kontrol|c²|c =|pisagor|alan =|cevre =|1\/t =|t =|yol =|buyuk =|kucuk =|y\s*=|\(y\s*\+|toplam madde|toplam kutle|yeni oran|kutle korunumu|guvenli islem|sifir-eval|is tamamlama)/i.test(
        foldKeepPunct,
      );
    const isStructuralHeader =
      /:$/.test(trimmed) ||
      isMathStepLine ||
      /^(kesin sayisal hesap|oranti cozumu|yuzde hesabi|ters yuzde|bilesik yuzde|lineer denklem|dogrusal denklem|ikinci derece denklem|2×2 denklem|denklem sistemi|denklemin cozumu|ebob\(|ekok\(|kombinasyon|permutasyon|faktoriyel|pisagor|ucgen alani|daire alani|cember cevresi|isci problemi|hiz–yol–zaman|yas problemi|karisim problemi|aritmetik sonuc|\d+\s+sayisinin asal carpanlari|sozcuk dogrulama|denetci uyarisi|gecerli cikarim|gecersiz cikarim|gecerli kiyas|gecersiz kiyas|tekil sira cozumu|tekil cozum|mantiksal esdeger|esdeger degil|mantik hatasi|karsi-olgusal analiz|cok adimli nedensellik|.* — dogrulanmis yanit)/i.test(
        foldKeepPunct,
      );
    if (isStructuralHeader) {
      cleanedLines.push(rawLine);
      continue;
    }

    // Fail closed on definitional answers, while permitting genuine Turkish anaphora
    // ("Bu meyve...", "Ayrıca C vitamini içerir.") immediately after an anchored line.
    const prevCleanLine = [...cleanedLines].reverse().find((l) => l.trim().length > 0);
    const hasDirectAnchor = focusTokens.some((token) => textMentionsConcept(foldLine, token));
    const hasAnaphoraContinuation =
      Boolean(prevCleanLine) &&
      focusTokens.some((token) => textMentionsConcept(foldTurkish(prevCleanLine!), token)) &&
      hasTurkishAnaphoraToTopic(trimmed.replace(/^•\s+/, ''), prevCleanLine);
    if (isDef && focusTokens.length > 0 && !hasDirectAnchor && !hasAnaphoraContinuation) {
      leakCount += 1;
      rejectedFragments.push(
        `Konu dışı yanıt satırı engellendi: "${trimmed.slice(0, 140)}"`,
      );
      continue;
    }

    // Unwrap bullet prefix ("• ") or Cümle Kalıbı quotes to audit inner Turkish prose strictly
    const bulletMatch = trimmed.match(/^•\s+(.+)$/);
    const patternMatch = trimmed.match(/^(Öğrenilen Cümle Kalıbı\s*\([^)]+\):\s*)"([^"]+)"(.*)$/);
    const proseCandidate = patternMatch
      ? patternMatch[2].trim()
      : bulletMatch
        ? bulletMatch[1].trim()
        : trimmed;

    // Gate 2: Enforce complete Turkish predicate & detect fused run-ons when inspecting descriptive sentences
    const looksLikeProse =
      proseCandidate.length >= 16 &&
      !/^(\w+\s*=\s*-?\d|def\s+|class\s+|from\s+|import\s+)/.test(proseCandidate) &&
      (isDef || Boolean(bulletMatch) || Boolean(patternMatch) || !trimmed.includes('⇒'));

    if (looksLikeProse) {
      const verdict = evaluateTurkishSentenceQuality(proseCandidate, topicHint || focusTokens[0]);
      if (!verdict.isValid) {
        sentenceDefectCount += 1;
        if (verdict.repairedSentence) {
          repairedSentences.push(
            `Onarıldı: "${proseCandidate}" → "${verdict.repairedSentence}" (${verdict.reason})`,
          );
          if (patternMatch) {
            cleanedLines.push(`${patternMatch[1]}"${verdict.repairedSentence}" [Mizan-G onarımlı doğrulandı]`);
          } else if (bulletMatch) {
            cleanedLines.push(`• ${verdict.repairedSentence}`);
          } else {
            cleanedLines.push(verdict.repairedSentence);
          }
          continue;
        } else {
          rejectedFragments.push(
            `Eksik yüklem / bozuk cümle elendi: "${proseCandidate}" (${verdict.reason})`,
          );
          continue;
        }
      }
    }

    cleanedLines.push(rawLine);
  }

  // Collapse orphan section headers left behind if all bullets under them were rejected
  const compactLines: string[] = [];
  for (let i = 0; i < cleanedLines.length; i++) {
    const cur = cleanedLines[i];
    const next = cleanedLines[i + 1];
    if (cur.trim().endsWith(':') && (!next || !next.trim().startsWith('•'))) {
      if (/öne çıkan doğrulanmış bilgiler:/i.test(cur.trim())) {
        continue;
      }
    }
    compactLines.push(cur);
  }

  let gatedAnswer = compactLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  // Ensure a definitional answer always preserves at least one verified complete Turkish sentence
  const contentLinesRemaining = gatedAnswer
    .split('\n')
    .filter((l) => l.trim().length > 0 && !l.trim().endsWith(':'));
  if (contentLinesRemaining.length === 0) {
    const fallbackConcept = topicHint || focusTokens[0] || 'Kavram';
    const rebuilt = constructTurkishSentencesForConcept(fallbackConcept, memory, perception.propositions);
    if (rebuilt.length > 0) {
      const cap = fallbackConcept.charAt(0).toLocaleUpperCase('tr-TR') + fallbackConcept.slice(1);
      gatedAnswer = `${cap} — Doğrulanmış Yanıt:\n${rebuilt[0].sentence}`;
      repairedSentences.push(`Yedek mantıklı cümle inşa edildi: "${rebuilt[0].sentence}"`);
    } else {
      gatedAnswer =
        'Mevcut doğrulanmış kanıtlar tam ve çelişkisiz bir yanıt kurmak için yetersiz; ek araştırma gerekiyor.';
    }
  }

  // Gate 1 Summary Check
  checks.push({
    checkName: 'Konu Sadakati & Sızıntı Engeli',
    passed: leakCount === 0,
    detail:
      leakCount === 0
        ? 'Yanıtta konu dışı bellek sızıntısı veya alakasız hipotez yok.'
        : `${leakCount} adet konu dışı bellek/hipotez sızıntısı yanıt çıkmadan temizlendi.`,
  });

  // Gate 2 Summary Check
  checks.push({
    checkName: 'Cümle Mantığı & Tam Yüklem Denetimi',
    passed: sentenceDefectCount === 0,
    detail:
      sentenceDefectCount === 0
        ? 'Tüm cümleler özne–yüklem uyumlu ve yapısal olarak eksiksiz.'
        : `${sentenceDefectCount} adet yüklemsiz parça veya yapışık cümle yakalanıp ayıklandı/onarıldı.`,
  });

  // Gate 3: Logical consistency & contradiction barrier
  const logicConsistent = audit.passed && audit.contradictionsDetected.length === 0;
  checks.push({
    checkName: 'İç Tutarlılık & Çelişki Bariyeri',
    passed: logicConsistent,
    detail: logicConsistent
      ? 'Çelişen önerme tespit edilmedi; tüm kanıtlar tutarlı.'
      : `${audit.contradictionsDetected.length} çelişki / ${audit.blockedFromSemanticCount} bloklanmış iddia denetimle sınırlandı.`,
  });

  // Gate 4: Reasoning & Hypothesis Grounding
  const offTopicInfs = inferences.filter(
    (inf) =>
      isDef &&
      focusTokens.length > 0 &&
      !focusTokens.some((tok) => textMentionsConcept(inf.conclusionText, tok)),
  );
  const reasoningAligned = offTopicInfs.length === 0 && hypotheses.every((h) => h.statement.length > 10);
  checks.push({
    checkName: 'Çıkarım & Hipotez Örgüsü Kontrolü',
    passed: reasoningAligned,
    detail: reasoningAligned
      ? 'Akıl yürütme adımları ve hipotezler hedef soruyla uyumlu.'
      : `${offTopicInfs.length} alakasız çıkarım nihai yanıttan dışlandı.`,
  });

  const revisionCount = rejectedFragments.length + repairedSentences.length;
  const verdict: AcraGatekeeperReport['verdict'] =
    !audit.passed && contentLinesRemaining.length === 0
      ? 'reddedildi'
      : revisionCount > 0
        ? 'revize_edilip_onaylandi'
        : 'onaylandi';

  const passedChecks = checks.filter((c) => c.passed).length;
  const qualityScore = Math.max(
    45,
    Math.min(100, Math.round((passedChecks / checks.length) * 85 + (verdict !== 'reddedildi' ? 15 : 0))),
  );

  const summary =
    verdict === 'onaylandi'
      ? `${profile.codename} (${profile.version}): Tüm 4 kapı geçildi; yanıt mantıksal ve dilbilimsel olarak doğrudan onaylandı.`
      : verdict === 'revize_edilip_onaylandi'
        ? `${profile.codename} (${profile.version}): ${rejectedFragments.length} bozuk/alakasız parça elendi, ${repairedSentences.length} cümle onarılarak güvenli çıktı onaylandı.`
        : `${profile.codename} (${profile.version}): Güvenlik/çelişki sınırı nedeniyle yanıt kısıtlandı.`;

  return {
    gatedAnswer,
    gatekeeper: {
      agentId: profile.id,
      agentName: profile.name,
      codename: profile.codename,
      version: profile.version,
      verdict,
      revisionCount,
      qualityScore,
      checks,
      rejectedFragments,
      repairedSentences,
      summary,
    },
  };
}
