import {analyzeTurkishGrammarAZ, runPythonCollaborativePipeline} from '../specialistBrains';
import {foldTurkish, tokenizeRaw} from '../turkishNlp';
import {
  AcraBlackboard,
  AcraPerceptionResult,
  AcraProposition,
  AcraSpecialistContribution,
} from './types';
import {AcraEventBus, addPropositionToBlackboard} from './acraBlackboard';
import {normalizeEntityKey} from './acraPerception';

/**
 * 7. UZMAN AJANLAR BAĞLANTI KATMANI (6 Expanded Zero-API Specialists connected via Event Bus & Blackboard):
 * - Mantık & Tutarlılık Uzmanı (yeni)
 * - Derin Anlam & Bilgi Grafiği Uzmanı
 * - Nicel Mantık, Orantı & Denklem Uzmanı (güçlendirildi)
 * - Sistem Kök Neden & Strateji Uzmanı (yeni)
 * - A–Z Türkçe Dil Bilgisi Uzmanı (fiilimsi, olumsuzluk, ünsüz türemesi eklendi)
 * - 5'li Python Mühendislik Ekibi (BFS, Yığın, SQL/döngü güvenlik denetimi eklendi)
 *
 * Specialists NEVER bypass the Independent Auditor: every proposal enters 'bekliyor'.
 */
export function runAcraSpecialists(params: {
  input: string;
  perception: AcraPerceptionResult;
  board: AcraBlackboard;
  bus: AcraEventBus;
  cycle: number;
  selectedAgentIds?: string[];
}): AcraSpecialistContribution[] {
  const {input, perception, board, bus, cycle, selectedAgentIds} = params;
  const contributions: AcraSpecialistContribution[] = [];
  const shouldRun = (id: string, defaultCond: boolean) =>
    selectedAgentIds && selectedAgentIds.length > 0
      ? selectedAgentIds.includes(id)
      : defaultCond;

  // Specialist 1: Logic & Consistency Auditor Expert (Mantık & Tutarlılık)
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

    const contrib: AcraSpecialistContribution = {
      agentId: 'acra-uzman-mantik',
      agentName: 'Mantık & Tutarlılık Uzmanı',
      domain: 'Biçimsel Mantık & Çıkarım',
      summary: `${perception.rules.length} kural ve ${perception.propositions.length} önermenin kıyas/tersleme yapısı çıkarıldı.`,
      proposedPropositions: [],
      proposedRules: [],
      findings: logicFindings,
      confidence: 0.91,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 2: Deep Semantics & Implicit Relation Mapper
  if (shouldRun('acra-uzman-anlam', true)) {
    const tokens = tokenizeRaw(input).filter((w) => w.length >= 4);
    const uniqueFolded = Array.from(new Set(tokens.map((t) => foldTurkish(t)))).slice(0, 6);
    const semanticFindings: string[] = [];
    const proposedProps: AcraProposition[] = [];

    const hasSynHint = /(ayni|benzer|es anlam|demektir|anlamina gelir)/i.test(foldTurkish(input));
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

    semanticFindings.push(
      `Anlam haritası: ${perception.propositions.length} önerme, ${perception.rules.length} kural, ${uniqueFolded.length} odak kavramı.`,
    );

    const contrib: AcraSpecialistContribution = {
      agentId: 'acra-uzman-anlam',
      agentName: 'Derin Anlam & Kavram Uzmanı',
      domain: 'Anlambilim & Bilgi Grafiği',
      summary: `${perception.entities.length} varlık ve ${perception.propositions.length + perception.rules.length} yapısal ilişki ortak alana sunuldu.`,
      proposedPropositions: proposedProps,
      proposedRules: [],
      findings: semanticFindings,
      confidence: 0.88,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 3: Quantitative, Proportional, Percentage & Equation Specialist
  const propRatioMatch = input.match(
    /(\d+(?:[.,]\d+)?)\s+[a-zA-ZçğıöşüÇĞİÖŞÜ]+[^.\n?]*?\s+(\d+(?:[.,]\d+)?)[^.\n?]*?(?:\bise\b|sa\b|se\b)[^.\n?]*?(\d+(?:[.,]\d+)?)/i,
  );
  const pctMatch = input.match(
    /(\d+(?:[.,]\d+)?)\s*(?:sayisinin|sayısının|tutarının|değerinin)?\s*%\s*(\d+(?:[.,]\d+)?)\s*(artış|artis|zam|ekle|indirim|azalış|azalis|eksi)?/i,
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

    const contrib: AcraSpecialistContribution = {
      agentId: 'acra-uzman-matematik',
      agentName: 'Nicel Mantık & Denklem Uzmanı',
      domain: 'Matematik, Orantı & İstatistik',
      summary:
        mathFindings[0] || 'Sayısal sınır ve nicelik kontrolü tamamlandı.',
      proposedPropositions: props,
      proposedRules: [],
      findings: mathFindings.length > 0 ? mathFindings : ['Metinde sayısal ifade bulunmadı.'],
      confidence: props.length > 0 ? 0.98 : 0.82,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 4: Systems Root-Cause & Action Strategy Expert
  if (
    shouldRun(
      'acra-uzman-strateji',
      perception.detectedDomains.includes('sistem_strateji') ||
        perception.intent === 'neden_aciklama',
    )
  ) {
    const fInput = foldTurkish(input);
    const strategyFindings: string[] = [];
    if (/(yavasladi|bellek|ram|sizinti)/.test(fInput)) {
      strategyFindings.push('1. Öncelik: Bellek profili ve sızıntı taraması (heap/cache büyümesi) kontrol edilmeli.');
    }
    if (/(disk|depolama|dolu|alan)/.test(fInput)) {
      strategyFindings.push('2. Öncelik: Disk doluluk oranı ve büyük geçici günlük (log) dosyaları temizlenmeli.');
    }
    if (/(elektrik|kesildi|guc|sunucu|servis)/.test(fInput)) {
      strategyFindings.push('3. Öncelik: Güç/ağ bağlantısı ve bağımlı servis sağlık kontrolü yapılmalı.');
    }
    if (strategyFindings.length === 0) {
      strategyFindings.push(
        `Gözlemlenen ${perception.propositions.length} belirti üzerinden kök neden önceliklendirmesi yapıldı.`,
      );
    }

    const contrib: AcraSpecialistContribution = {
      agentId: 'acra-uzman-strateji',
      agentName: 'Kök Neden & Strateji Uzmanı',
      domain: 'Sistem Analizi & Eylem Planı',
      summary: `${strategyFindings.length} öncelikli eylem/tanı adımı üretildi.`,
      proposedPropositions: [],
      proposedRules: [],
      findings: strategyFindings,
      confidence: 0.86,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 5: Upgraded A-Z Turkish Grammar & Morphology Expert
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
      confidence: 0.9,
      auditStatus: 'bekliyor',
    }));
    props.forEach((p) => addPropositionToBlackboard(board, p));

    const contrib: AcraSpecialistContribution = {
      agentId: 'acra-uzman-dilbilgisi',
      agentName: 'A–Z Türkçe Dil Bilgisi Uzmanı',
      domain: 'Dil Bilgisi, Ses & Cümle Ögeleri',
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
      confidence: 0.92,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  // Specialist 6: 5-Stage Collaborative Python Engineering Specialist
  if (
    shouldRun(
      'acra-uzman-python',
      perception.detectedDomains.includes('python') || perception.intent === 'kod_muhendisligi',
    )
  ) {
    const py = runPythonCollaborativePipeline(input);
    const contrib: AcraSpecialistContribution = {
      agentId: 'acra-uzman-python',
      agentName: '5’li Python Mühendislik Ekibi',
      domain: 'Yazılım & Statik Güvenlik',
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
          confidence: 0.92,
          auditStatus: 'bekliyor',
        },
      ],
      proposedRules: [],
      findings: [
        ...py.stages.map((s) => `Aşama ${s.stage} (${s.title}): ${s.summary}`),
        ...(py.securityAndBugAlerts || []),
        `Üretilen Python kodu:\n${py.synthesizedCode}\n\nTestler:\n${py.generatedTests}`,
      ],
      confidence: 0.92,
      auditStatus: 'bekliyor',
    };
    contributions.push(contrib);
    bus.publish(cycle, 'uzman_raporu', contrib.agentName, contrib.summary);
  }

  return contributions;
}
