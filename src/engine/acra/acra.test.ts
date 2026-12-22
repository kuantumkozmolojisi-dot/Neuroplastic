import {describe, expect, it} from 'vitest';
import {createInitialAcraMemory} from './acraMemory';
import {runBasliderAcra} from './basliderCore';
import {
  appendAuditedReasoning,
  detectKnowledgeGap,
  runAutonomousKnowledgePipeline,
  runDepotIntakeRouter,
  verifyDepotDispatchesAndDeliver,
} from './acraKnowledgePipeline';
import {
  attachTurkishCopula,
  compareWordsLexicalAndSemantic,
  constructTurkishSentencesForConcept,
  evaluateTurkishSentenceQuality,
  runRapidWordIndexAndDispatch,
} from './acraLanguageSynthesis';
import {runMandatoryAnswerGatekeeper} from './acraGatekeeper';
import {AcraLiveProgress} from './types';

describe('BAŞLİDER ACRA 1.0 — Otonom Bilişsel Çekirdek ve Doğrulama Testleri', () => {
  it('Bellekten tekrar cevap üretirken kanıtlı yeni çıkarımları ekler; onaysız çıkarımı dışarıda bırakır', () => {
    const base = 'Galata Kulesi — Doğrulanmış Yanıt:\\nGalata Kulesi İstanbul’da bulunan tarihî bir kuledir.';
    const supported = {
      id: 'inf-supported',
      mode: 'tumdengelim' as const,
      premiseIds: ['fact-a', 'fact-b'],
      usedSemanticMemory: true,
      ruleUsed: 'Tarihî yapı + konum öncülleri',
      conclusionText: 'Bellekteki iki kayıt birlikte kulenin İstanbul tarihi bağlamında incelenmesini destekliyor.',
      conclusionProposition: {
        id: 'c1', subject: 'galata kulesi', relation: 'has_context', object: 'istanbul tarihi',
        polarity: 1 as const, quantifier: 'tekil' as const, rawText: 'test',
        source: 'cikarim' as const, evidenceIds: ['fact-a', 'fact-b'], confidence: 0.8, auditStatus: 'onaylandi' as const,
      },
      evidenceTrail: ['fact-a', 'fact-b'],
      confidence: 0.8,
      isNovelConclusion: true,
      cycle: 1,
      auditStatus: 'onaylandi' as const,
    };
    const unsupported = {
      ...supported,
      id: 'inf-unsupported',
      conclusionText: 'Kanıtsız ve doğrulanmamış iddia.',
      evidenceTrail: [],
      confidence: 0.2,
      auditStatus: 'bekliyor' as const,
    };
    const answer = appendAuditedReasoning(base, [supported, unsupported]);
    expect(answer).toContain('Koza’nın kanıta dayalı çıkarımları');
    expect(answer).toContain('iki kayıt birlikte');
    expect(answer).not.toContain('Kanıtsız ve doğrulanmamış');
    expect(appendAuditedReasoning(base, [])).toBe(base);
  });

  it('1. Daha önce açıkça verilmemiş bir sonucu bağımsız tümdengelimle üretir (ilk sürüm tamamlanma kriteri)', () => {
    const memory = createInitialAcraMemory();
    const res = runBasliderAcra(
      'Tüm kuşlar tüylüdür. Penguen bir kuştur. O halde penguen nasıldır?',
      memory,
    );

    expect(res.zeroExternalApi).toBe(true);
    expect(res.audit.passed).toBe(true);
    expect(res.novelConclusions.length).toBeGreaterThanOrEqual(1);
    const derived = res.novelConclusions.some(
      (n) =>
        n.mode === 'tumdengelim' &&
        n.conclusionProposition.subject === 'penguen' &&
        n.conclusionProposition.object.includes('tuylu'),
    );
    expect(derived).toBe(true);
    expect(res.memoryAfter.semantic.facts.some((f) => f.subject === 'penguen')).toBe(true);
  });

  it('2. Çok adımlı nedensel zincirde (A -> B -> C) ara ve nihai sonucu bağımsız çıkarır', () => {
    const memory = createInitialAcraMemory();
    const res = runBasliderAcra(
      'Kuraklık artarsa tarım verimi düşer. Tarım verimi düşerse gıda fiyatları yükselir. Bugün kuraklık artıyor.',
      memory,
    );

    expect(res.audit.passed).toBe(true);
    expect(
      res.novelConclusions.some((n) =>
        n.conclusionProposition.object.includes('gida fiyatlari yukselir'),
      ),
    ).toBe(true);
    expect(res.events.some((e) => e.type === 'cikarim_eklendi')).toBe(true);
  });

  it('3. Bağımsız Denetçi çelişkili iddiayı yakalar ve yanlış bilginin Semantik Belleğe yazılmasını engeller', () => {
    const memory = createInitialAcraMemory();
    const res = runBasliderAcra(
      'Tüm metaller iletkendir. Bakır bir metaldir. Bakır iletken değildir.',
      memory,
    );

    expect(res.audit.passed).toBe(false);
    expect(res.audit.blockedFromSemanticCount).toBeGreaterThanOrEqual(1);
    expect(res.audit.contradictionsDetected.length).toBeGreaterThanOrEqual(1);
    const pollutedSemantic = res.memoryAfter.semantic.facts.some(
      (f) => f.subject === 'bakir' && f.object.includes('iletken'),
    );
    expect(pollutedSemantic).toBe(false);
  });

  it('4. Abdüktif çıkarım + Hipotez Motoru gözlenen etkilerden rakip kök neden hipotezleri üretir', () => {
    const memory = createInitialAcraMemory();
    const res = runBasliderAcra(
      'Zemin ıslak ve elektrik kesildi. Ne olmuş olabilir?',
      memory,
    );

    expect(res.inferences.some((i) => i.mode === 'abduksiyon')).toBe(true);
    expect(res.hypotheses.length).toBeGreaterThanOrEqual(1);
    expect(res.plan.replanCount).toBeGreaterThanOrEqual(1);
  });

  it('5. Sonsuz düşünme döngüsü koruma sınırı altında güvenli yakınsama sağlar', () => {
    const memory = createInitialAcraMemory();
    const res = runBasliderAcra('Nöroplastisite', memory, {maxCycles: 4});

    expect(res.plan.cyclesRun).toBeLessThanOrEqual(4);
    expect(res.metacognition.calibrationScore).toBeGreaterThan(0);
    expect(res.memoryAfter.episodic.length).toBe(1);
  });

  it('6. Deneyimden öğrenme 4 katmanlı belleği (Semantik, Episodik, Prosedürel, Çalışma) kod değiştirmeden günceller', () => {
    const mem0 = createInitialAcraMemory();
    const stratBefore = mem0.procedural.find((s) => s.id === 'strat-deduction-chain')!.weight;
    const res = runBasliderAcra('Tüm kuşlar uçar. Kartal bir kuştur.', mem0);
    const stratAfter = res.memoryAfter.procedural.find(
      (s) => s.id === res.learningDelta.strategyUpdatedId,
    )!;

    expect(stratAfter.usageCount).toBe(1);
    expect(stratAfter.weight).toBeGreaterThanOrEqual(stratBefore);
    expect(res.memoryAfter.episodic.length).toBe(1);
    expect(res.memoryAfter.working.focusEntities.length).toBeGreaterThanOrEqual(1);
  });

  it('7. Modus Tollens ile olumsuz gözlemden kategorik tersleme çıkarımı yapar', () => {
    const memory = createInitialAcraMemory();
    const res = runBasliderAcra(
      'Tüm balıklar solungaçla nefes alır. Balina solungaçla nefes almıyor.',
      memory,
    );

    expect(res.audit.passed).toBe(true);
    const mt = res.novelConclusions.find((n) => n.subMode === 'modus_tollens');
    expect(mt).toBeDefined();
    expect(mt!.conclusionProposition.subject).toBe('balina');
    expect(mt!.conclusionProposition.relation).toBe('is_a');
    expect(mt!.conclusionProposition.polarity).toBe(-1);
  });

  it('8. Varsayımsal Kıyas (Kural Zincirleme) ile gözlem olmadan bile yeni A -> C kuralı türetir', () => {
    const memory = createInitialAcraMemory();
    const res = runBasliderAcra(
      'Sıcaklık artarsa buharlaşma artar. Buharlaşma artarsa nem yükselir.',
      memory,
    );

    expect(res.audit.passed).toBe(true);
    const chained = res.novelConclusions.find((n) => n.subMode === 'kosul_zinciri');
    expect(chained).toBeDefined();
    expect(res.blackboard.rules.some((r) => r.source === 'cikarim')).toBe(true);
  });

  it('9. Seçenek Eleme (Disjunctive Syllogism) ve Sayısal Eşik Kararını aynı anda yürütür', () => {
    const memory = createInitialAcraMemory();
    const res = runBasliderAcra(
      'Ya sunucu güncellenir veya yedek sistem devreye girer. Sunucu güncellenmiyor. Sıcaklık 108 derece.',
      memory,
    );

    expect(res.audit.passed).toBe(true);
    expect(res.novelConclusions.some((n) => n.subMode === 'secenek_eleme')).toBe(true);
    expect(res.novelConclusions.some((n) => n.subMode === 'esik_karari')).toBe(true);
  });

  it('10. Çok turlu semantik bellek sürekliliği: 1. turda öğrenilen kuralı 2. turda çıkarımda kullanır', () => {
    const mem0 = createInitialAcraMemory();
    const turn1 = runBasliderAcra('Tüm kaplanlar etçildir.', mem0);
    expect(turn1.audit.passed).toBe(true);

    const turn2 = runBasliderAcra('Bengal bir kaplandır.', turn1.memoryAfter);
    expect(turn2.audit.passed).toBe(true);
    const inferred = turn2.novelConclusions.find(
      (n) => n.conclusionProposition.subject === 'bengal' && n.usedSemanticMemory === true,
    );
    expect(inferred).toBeDefined();
  });

  it('11. Genişletilmiş uzman ajanlar orantı matematiği ve BFS Python kod sentezini çalıştırır', () => {
    const memory = createInitialAcraMemory();
    const res = runBasliderAcra(
      '3 sunucu 120 GB bellek kullanıyorsa 5 sunucu kaç GB kullanır? Ayrıca BFS ile en kısa yol bulan Python kodu yaz.',
      memory,
    );

    const mathSpec = res.specialistContributions.find((c) => c.agentId === 'acra-uzman-matematik');
    const pySpec = res.specialistContributions.find((c) => c.agentId === 'acra-uzman-python');
    expect(mathSpec).toBeDefined();
    expect(mathSpec!.findings.some((f) => f.includes('200'))).toBe(true);
    expect(pySpec).toBeDefined();
    expect(pySpec!.summary.toLowerCase()).toContain('bfs');
  });

  it('12. "Elma nedir?" sorusunda önce dürüstçe bilmediğini bildirir, araştırır, Depo + Çift Doğrulama ile ajana teslim eder ve 2. soruda Semantik Bellekten anında yanıtlar', async () => {
    const mem0 = createInitialAcraMemory();
    let webCallCount = 0;

    const searchExecutor = async () => {
      webCallCount += 1;
      return {
        sources: [
          {
            id: 'src-wiki-elma',
            title: 'Elma — Vikipedi',
            url: 'https://tr.wikipedia.org/wiki/Elma',
            adapter: 'wikipedia_tr' as const,
            kind: 'ansiklopedi' as const,
            credibilityScore: 90,
            credibilityNote: 'Ansiklopedi (doğrulandı)',
            retrievedAt: Date.now(),
            outdated: false,
            excerpt:
              'Elma gülgiller familyasından yenilebilir bir meyve ağacı türüdür. 100 gram elma yaklaşık 52 kcal enerji içerir. Etimoloji ve sözcük kökeni bakımından Eski Türkçeden günümüze ulaşmıştır.',
          },
        ],
        errors: [] as string[],
      };
    };

    const trace1 = await runAutonomousKnowledgePipeline('Elma nedir?', mem0, {searchExecutor});

    expect(webCallCount).toBe(2);
    expect(trace1.triggeredResearch).toBe(true);
    expect(trace1.phase).toBe('bilinmeyen_arastirildi');
    expect(trace1.finalSession.finalAnswer).toBe(trace1.synthesizedKnowledgeAnswer);
    expect(trace1.ignoranceReport).not.toBeNull();
    expect(trace1.ignoranceReport!.honestStatement.toLowerCase()).toContain('bilmiyorum');
    expect(trace1.ignoranceReport!.whyUnknown.length).toBeGreaterThanOrEqual(2);
    expect(trace1.ignoranceReport!.missingForAgentId).toBe('acra-uzman-anlam');

    // Depo must split definitional (Anlam), calorie/weight (Matematik), and etymology (Dil Bilgisi)
    expect(trace1.depotManifest).not.toBeNull();
    const routedAgents = new Set(trace1.depotManifest!.verifications.map((v) => v.agentId));
    expect(routedAgents.has('acra-uzman-anlam')).toBe(true);
    expect(routedAgents.has('acra-uzman-matematik')).toBe(true);
    expect(routedAgents.has('acra-uzman-dilbilgisi')).toBe(true);
    expect(trace1.depotManifest!.deliveredCount).toBe(3);
    expect(
      trace1.depotManifest!.verifications.every((v) => v.deliveryReceipt === 'teslim_alindi'),
    ).toBe(true);

    // Ask the exact same question a second time using learned semantic memory
    const trace2 = await runAutonomousKnowledgePipeline('Elma nedir?', trace1.finalSession.memoryAfter, {
      searchExecutor,
    });
    expect(webCallCount).toBe(2);
    expect(trace2.triggeredResearch).toBe(false);
    expect(trace2.phase).toBe('yerelden_bilindi');
    expect(trace2.ignoranceReport).toBeNull();
    expect(trace2.synthesizedKnowledgeAnswer.toLowerCase()).toContain('elma');
  });

  it('Tek bir ezberlenmiş cümleyi yeterli bilgi saymaz; araştırma boşluğunu açık tutar', () => {
    const memory = createInitialAcraMemory();
    memory.semantic.facts.push({
      id: 'single-elma-fact',
      subject: 'elma',
      relation: 'definition_fact',
      object: 'meyve',
      polarity: 1,
      quantifier: 'tekil',
      rawText: 'Elma bir meyvedir.',
      source: 'semantik_bellek',
      evidenceIds: ['topic:elma', 'https://example.org/elma'],
      confidence: 0.92,
      auditStatus: 'onaylandi',
    });

    const gap = detectKnowledgeGap('Elma nedir?', memory);
    expect(gap).not.toBeNull();
    expect(gap?.honestStatement).toContain('araştırmalıyım');
  });

  it('13. Doğrulama & Teslimat Denetçisi hatalı yönlendirilen paketi onarır, çelişkili veya düşük kaliteli bilgiyi Semantik Belleğe sokmadan iade eder', () => {
    const turn1 = runBasliderAcra('Bakır bir metaldir. Bakır iletkendir.', createInitialAcraMemory());

    const rawManifest = runDepotIntakeRouter(
      'Bakır',
      [
        {
          id: 'src-trusted',
          title: 'Fizik Ansiklopedisi',
          url: 'https://tr.wikipedia.org/wiki/Bakir',
          adapter: 'wikipedia_tr',
          kind: 'ansiklopedi',
          credibilityScore: 92,
          credibilityNote: 'Ansiklopedi',
          retrievedAt: Date.now(),
          outdated: false,
          excerpt: 'Python kodu yazarken bakır veri akışı değil iletken kablo kullanılır.',
        },
        {
          id: 'src-contradict',
          title: 'Hatalı Blog',
          url: 'https://example.com/bad-fact',
          adapter: 'wikipedia_en',
          kind: 'kullanici_notu',
          credibilityScore: 80,
          credibilityNote: 'Web kaynağı',
          retrievedAt: Date.now(),
          outdated: false,
          excerpt: 'Bakır iletken değildir.',
        },
        {
          id: 'src-lowcred',
          title: 'Düşük Güven',
          url: 'https://example.com/spam',
          adapter: 'crossref',
          kind: 'kullanici_notu',
          credibilityScore: 20,
          credibilityNote: 'Düşük güvenilirlik',
          retrievedAt: Date.now(),
          outdated: true,
          excerpt: 'Bakır uzaydan düşen gizemli bir gaz kütlesidir.',
        },
      ],
      {simulateMisrouteFirstPacket: true},
    );

    const {verifiedManifest, nextMemory} = verifyDepotDispatchesAndDeliver(
      rawManifest,
      turn1.memoryAfter,
    );

    expect(verifiedManifest.reroutedCount).toBeGreaterThanOrEqual(1);
    expect(verifiedManifest.rejectedCount).toBe(2);
    expect(verifiedManifest.deliveredCount).toBe(1);
    expect(
      verifiedManifest.verifications.some((v) => v.routingStatus === 'yeniden_yonlendirildi'),
    ).toBe(true);
    expect(
      verifiedManifest.verifications.filter((v) => v.deliveryReceipt === 'iade_edildi').length,
    ).toBe(2);
    // Semantic memory must remain unpolluted by the contradicting/low-credibility claims
    expect(nextMemory.semantic.facts.some((f) => f.object.includes('gaz kutlesidir'))).toBe(false);
    expect(
      nextMemory.semantic.facts.some((f) => f.subject === 'bakir' && f.polarity === -1),
    ).toBe(false);
  });

  it('14. Çoklu gözlem içeren abdüktif tanı sorusunu dış aramaya düşürmeden doğrudan Başlider ile çözer', async () => {
    const mem0 = createInitialAcraMemory();
    let webCalled = false;

    const trace = await runAutonomousKnowledgePipeline(
      'Zemin ıslak, elektrik kesildi ve sunucu yavaşladı. Ne olmuş olabilir?',
      mem0,
      {
        searchExecutor: async () => {
          webCalled = true;
          return {sources: [], errors: []};
        },
      },
    );

    expect(webCalled).toBe(false);
    expect(trace.triggeredResearch).toBe(false);
    expect(trace.phase).toBe('yerelden_bilindi');
    expect(trace.finalSession.inferences.some((i) => i.mode === 'abduksiyon')).toBe(true);
    expect(trace.finalSession.hypotheses.length).toBeGreaterThanOrEqual(1);
  });

  it('15. Sentez Uzmanı ilgisiz OpenAlex/kısaltma gürültüsünü eleyerek "Elma nedir?" için net Türkçe tanım üretir', async () => {
    const mem0 = createInitialAcraMemory();
    const noisySearchExecutor = async () => ({
      sources: [
        {
          id: 'src-noise-openalex',
          title: 'ELMA: Extended Laser Microprobe Analysis of Silicon',
          url: 'https://openalex.org/W999999',
          adapter: 'openalex' as const,
          kind: 'akademik' as const,
          credibilityScore: 95,
          credibilityNote: 'Akademik yayın',
          retrievedAt: Date.now(),
          outdated: false,
          excerpt:
            '"ELMA: Extended Laser Microprobe Analysis of Silicon" başlıklı akademik çalışma (2024).',
        },
        {
          id: 'src-wiki-elma-real',
          title: 'Elma',
          url: 'https://tr.wikipedia.org/wiki/Elma',
          adapter: 'wikipedia_tr' as const,
          kind: 'ansiklopedi' as const,
          credibilityScore: 88,
          credibilityNote: 'Vikipedi TR',
          retrievedAt: Date.now(),
          outdated: false,
          excerpt:
            'Elma, gülgiller familyasından kültürü yapılan bir meyve ağacı ve bu ağacın yenilebilir meyvesidir. Dünya genelinde ılıman iklimlerde yaygın biçimde yetiştirilir.',
        },
      ],
      errors: [] as string[],
    });

    const trace = await runAutonomousKnowledgePipeline('Elma nedir?', mem0, {
      searchExecutor: noisySearchExecutor,
    });

    expect(trace.synthesizedKnowledgeAnswer.toLowerCase()).toContain('gülgiller');
    expect(trace.synthesizedKnowledgeAnswer.toLowerCase()).not.toContain('başlıklı akademik çalışma');
    expect(trace.synthesizedKnowledgeAnswer.toLowerCase()).not.toContain('laser microprobe');
  });

  it('16. Sözcük Doğrulama & Cümle İnşa Uzmanı aynı/eş anlam/kök/zıt kelimeleri ayırır ve uyumlu Türkçe cümle kurar', () => {
    const mem0 = createInitialAcraMemory();
    mem0.semantic.facts.push({
      id: 'test-akil-definition',
      subject: 'akil',
      relation: 'definition_fact',
      object: 'Akıl, insanın düşünme, anlama ve doğru karar verme yetisidir.',
      polarity: 1,
      quantifier: 'tekil',
      rawText: 'Akıl, insanın düşünme, anlama ve doğru karar verme yetisidir.',
      source: 'semantik_bellek',
      evidenceIds: ['topic:akil', 'test-fixture'],
      confidence: 1,
      auditStatus: 'onaylandi',
    });

    const syn = compareWordsLexicalAndSemantic('sözcük', 'kelime', mem0);
    expect(syn.relationType).toBe('es_anlamli');
    expect(syn.isEquivalentMeaning).toBe(true);

    const rootEq = compareWordsLexicalAndSemantic('kitap', 'kitabı', mem0);
    expect(rootEq.relationType).toBe('ayni_kok');
    expect(rootEq.isEquivalentMeaning).toBe(true);

    const ant = compareWordsLexicalAndSemantic('büyük', 'küçük', mem0);
    expect(ant.relationType).toBe('zit_anlamli');
    expect(ant.isEquivalentMeaning).toBe(false);

    expect(attachTurkishCopula('meyve')).toBe('meyvedir');
    expect(attachTurkishCopula('kitap')).toBe('kitaptır');

    const res = runBasliderAcra(
      '"sözcük" ve "kelime" aynı mı? Ayrıca "akıl" kavramı için cümle kur.',
      mem0,
    );
    const sentenceSpec = res.specialistContributions.find(
      (c) => c.agentId === 'acra-uzman-cumle',
    );
    expect(sentenceSpec).toBeDefined();
    expect(sentenceSpec!.findings.some((f) => f.toLowerCase().includes('eş anlamlı'))).toBe(true);
    expect(sentenceSpec!.findings.some((f) => f.includes('Cümle'))).toBe(true);
  });

  it('17. Yüksek Mantık Uzmanı karşıt-olumlu + zincir boşluğu tespit eder, Matematik Uzmanı doğrusal denklem çözer', () => {
    const mem0 = createInitialAcraMemory();
    const res = runBasliderAcra(
      'Yağmur yağarsa zemin ıslanır. Trafik yoğunlaşırsa ulaşım gecikir. Ayrıca 2x + 4 = 14 denklemini çöz.',
      mem0,
    );

    const highLogic = res.specialistContributions.find(
      (c) => c.agentId === 'acra-uzman-yuksek-mantik',
    );
    const mathSpec = res.specialistContributions.find(
      (c) => c.agentId === 'acra-uzman-matematik',
    );

    expect(highLogic).toBeDefined();
    expect(highLogic!.findings.some((f) => f.toLowerCase().includes('karşıt-olumlu'))).toBe(true);
    expect(highLogic!.findings.some((f) => f.toLowerCase().includes('eksik köprü'))).toBe(true);
    expect(mathSpec).toBeDefined();
    expect(mathSpec!.findings.some((f) => f.includes('x = 5'))).toBe(true);
  });

  it('18. "Ayva nedir?" sorusunda kırık "Ayva (Cydonia oblonga)." parçasını ve ilgisiz "alborz/province" sızıntısını Mizan-G v6.1 ile engeller', async () => {
    // Seed unrelated geographic facts in semantic memory that previously leaked via induction
    const pollutedMem = runBasliderAcra(
      'Alborz bir province olarak sınıflanır. Tehran bir province olarak sınıflanır.',
      createInitialAcraMemory(),
    ).memoryAfter;

    const ayvaSearch = async () => ({
      sources: [
        {
          id: 'src-wiki-ayva',
          title: 'Ayva',
          url: 'https://tr.wikipedia.org/wiki/Ayva',
          adapter: 'wikipedia_tr' as const,
          kind: 'ansiklopedi' as const,
          credibilityScore: 90,
          credibilityNote: 'Vikipedi TR',
          retrievedAt: Date.now(),
          outdated: false,
          excerpt:
            'Ayva (Cydonia oblonga). Soğuğa dayanıklıdır 7 °C periyodundaki sıcaklık ayva için idealdir. Ayva, gülgiller familyasından sarı renkli yenilebilir bir meyve türüdür.',
        },
      ],
      errors: [] as string[],
    });

    const trace = await runAutonomousKnowledgePipeline('Ayva nedir?', pollutedMem, {
      searchExecutor: ayvaSearch,
    });

    expect(trace.finalSession.gatekeeper).toBeDefined();
    expect(trace.finalSession.gatekeeper.codename).toBe('Mizan-G');
    expect(trace.finalSession.gatekeeper.version).toBe('v6.1');
    expect(trace.synthesizedKnowledgeAnswer.toLowerCase()).toContain('gülgiller');
    expect(trace.synthesizedKnowledgeAnswer).not.toContain('Ayva (Cydonia oblonga).');
    expect(trace.synthesizedKnowledgeAnswer.toLowerCase()).not.toContain('alborz');
    expect(trace.synthesizedKnowledgeAnswer.toLowerCase()).not.toContain('province');
    expect(trace.synthesizedKnowledgeAnswer).not.toContain('Soğuğa dayanıklıdır 7');
  });

  it('19. Zorunlu Çıkış Kapısı (Mizan-G v6.1) her taslağı denetler; bozuk cümleleri reddeder ve yapışık ifadeleri mantıklı cümleye onarır', () => {
    const vStub = evaluateTurkishSentenceQuality('Ayva (Cydonia oblonga).', 'ayva');
    expect(vStub.isValid).toBe(false);
    expect(vStub.isFragment).toBe(true);

    const vFused = evaluateTurkishSentenceQuality(
      'Soğuğa dayanıklıdır 7 °C periyodundaki sıcaklık ayva için idealdir.',
      'ayva',
    );
    expect(vFused.isValid).toBe(false);
    expect(vFused.isGluedRunOn).toBe(true);
    expect(vFused.repairedSentence).toContain('7 °C periyodundaki sıcaklık ayva için idealdir.');

    const mem = createInitialAcraMemory();
    const baseSession = runBasliderAcra('Ayva nedir?', mem);
    const dirtyDraft = [
      'Bağımsız akıl yürütme sonucu (1 yeni bulgu): Tümevarım genellemesi: "alborz, tehran" örneklerinin tamamı "province" özelliği taşıyor.',
      'Ayva — Doğrulanmış Yanıt:',
      'Ayva (Cydonia oblonga).',
      '',
      'Öne Çıkan Doğrulanmış Bilgiler:',
      '• Soğuğa dayanıklıdır 7 °C periyodundaki sıcaklık ayva için idealdir.',
      '• Ayva, gülgiller familyasından besleyici bir meyvedir.',
    ].join('\n');

    const {gatedAnswer, gatekeeper} = runMandatoryAnswerGatekeeper({
      input: 'Ayva nedir?',
      draftAnswer: dirtyDraft,
      topicHint: 'Ayva',
      perception: baseSession.perception,
      inferences: baseSession.inferences,
      hypotheses: baseSession.hypotheses,
      audit: baseSession.audit,
      memory: mem,
    });

    expect(gatekeeper.verdict).toBe('revize_edilip_onaylandi');
    expect(gatekeeper.rejectedFragments.length).toBeGreaterThanOrEqual(2);
    expect(gatekeeper.repairedSentences.length).toBeGreaterThanOrEqual(1);
    expect(gatedAnswer).not.toContain('alborz');
    expect(gatedAnswer).not.toContain('Ayva (Cydonia oblonga).');
    expect(gatedAnswer).toContain('7 °C periyodundaki sıcaklık ayva için idealdir.');
    expect(gatedAnswer).toContain('gülgiller');
  });

  it('20. Adlandırılmış ve sürümlenmiş ajanlar (Pusula v5.2 & Kıraç v5.4) gizli öncül, karşı-örnek ve totoloji denetimini üretir', () => {
    const mem = createInitialAcraMemory();
    const res = runBasliderAcra('Tüm kuşlar tüylüdür. Ancak ve ancak kanatlıysa uçar.', mem);

    const pusula = res.specialistContributions.find((c) => c.agentId === 'acra-uzman-mantik');
    const kirac = res.specialistContributions.find((c) => c.agentId === 'acra-uzman-yuksek-mantik');

    expect(res.gatekeeper.codename).toBe('Mizan-G');
    expect(pusula?.codename).toBe('Pusula');
    expect(pusula?.version).toBe('v5.2');
    expect(pusula?.findings.some((f) => f.includes('Gizli Öncül'))).toBe(true);
    expect(kirac?.codename).toBe('Kıraç');
    expect(kirac?.version).toBe('v5.4');
    expect(kirac?.findings.some((f) => f.includes('Karşı-Örnek'))).toBe(true);
  });

  it('21. "Elma nedir?" sorusunda anında "Ben bunu bilmiyorum, bunu öğrenmeliyim" canlı akışını başlatır ve Taramacı v5.6 ile yanıtı otomatik kurar', async () => {
    const mem = createInitialAcraMemory();
    const stages: AcraLiveProgress[] = [];

    const fastSearch = async () => ({
      sources: [
        {
          id: 'src-elma-fast',
          title: 'Elma',
          url: 'https://tr.wikipedia.org/wiki/Elma',
          adapter: 'wikipedia_tr' as const,
          kind: 'ansiklopedi' as const,
          credibilityScore: 92,
          credibilityNote: 'Vikipedi TR',
          retrievedAt: Date.now(),
          outdated: false,
          excerpt:
            'Elma, gülgiller familyasından besleyici ve tatlı bir meyve türüdür. Ilıman iklimlerde yaygın biçimde yetişir ve 100 gramı yaklaşık 52 kcal enerji sağlar.',
        },
      ],
      errors: [] as string[],
    });

    const trace = await runAutonomousKnowledgePipeline('Elma nedir?', mem, {
      searchExecutor: fastSearch,
      onProgress: (p) => stages.push(p),
    });

    expect(stages.length).toBeGreaterThanOrEqual(2);
    expect(stages[0].stage).toBe('bilinmiyor_arastiriliyor');
    expect(stages[0].honestStatement.toLowerCase()).toContain('ben bunu bilmiyorum, bunu öğrenmeliyim');
    expect(stages[1].stage).toBe('kelime_tarama_dagitim');
    expect(stages[1].rapidWordMap?.codename).toBe('Taramacı');

    expect(trace.rapidWordMap).toBeDefined();
    expect(trace.rapidWordMap!.uniqueWordsListed).toBeGreaterThanOrEqual(5);
    expect(trace.synthesizedKnowledgeAnswer.toLowerCase()).toContain('gülgiller');
  });

  it('22. Taramacı v5.6 kelimeleri hızla listeler/dağıtır ve Sözüm v5.6 bu niteliklerden mantıklı cümle kurar', () => {
    const mem = createInitialAcraMemory();
    mem.semantic.facts.push({
      id: 'test-elma-definition',
      subject: 'elma',
      relation: 'definition_fact',
      object: 'Elma gülgiller familyasından tatlı, besleyici ve sert dokulu bir meyvedir.',
      polarity: 1,
      quantifier: 'tekil',
      rawText: 'Elma gülgiller familyasından tatlı, besleyici ve sert dokulu bir meyvedir.',
      source: 'semantik_bellek',
      evidenceIds: ['topic:elma', 'test-fixture'],
      confidence: 1,
      auditStatus: 'onaylandi',
    });
    const rapid = runRapidWordIndexAndDispatch({
      input: 'Elma hakkında bilgi ver',
      topic: 'Elma',
      corpusTexts: [
        'Elma gülgiller familyasından tatlı, besleyici ve sert dokulu bir meyvedir. Ilıman bölgelerde yetişir.',
      ],
    });

    expect(rapid.codename).toBe('Taramacı');
    expect(rapid.version).toBe('v5.6');
    expect(rapid.elapsedMs).toBeLessThan(50);
    expect(rapid.buckets.ozellikler.length).toBeGreaterThanOrEqual(2);
    expect(rapid.dispatchRoutes.some((r) => r.targetAgentId.startsWith('acra-uzman-'))).toBe(true);

    const built = constructTurkishSentencesForConcept('Elma', mem, [], rapid);
    expect(built.length).toBe(3);
    expect(built.some((s) => /tatlı|besleyici|meyvedir/i.test(s.sentence))).toBe(true);
    expect(built.every((s) => evaluateTurkishSentenceQuality(s.sentence, 'Elma').isValid)).toBe(true);
  });

  it('23. Güçlendirilmiş Düşünme Zinciri (Metabiliş), çok adımlı abdüktif kök neden ve Pusula/Kıraç derin mantık denetimleri çalışır', () => {
    const mem = createInitialAcraMemory();
    const res = runBasliderAcra(
      'Aşırı yüklenme bellek taşmasına neden olur. Bellek taşması çökmeye neden olur. Sistemde çökme var.',
      mem,
    );

    expect(res.metacognition.thoughtSteps?.length).toBeGreaterThanOrEqual(4);
    expect(res.metacognition.confidenceRationale).toContain('Kalibrasyon');
    expect(res.inferences.some((i) => i.mode === 'abduksiyon')).toBe(true);

    const pusula = res.specialistContributions.find((c) => c.agentId === 'acra-uzman-mantik');
    const kirac = res.specialistContributions.find((c) => c.agentId === 'acra-uzman-yuksek-mantik');
    expect(pusula?.findings.some((f) => f.includes('Tutarlılık Matrisi'))).toBe(true);
    expect(kirac?.findings.some((f) => f.includes('Ters Yanılgı Koruması'))).toBe(true);
  });

  
  it('24. Araştırma motoru konu dışı kaynakları uzmanlara teslim etmez', async () => {
    const mem = createInitialAcraMemory();
    const unrelatedSearch = async () => ({
      sources: [
        {
          id: 'unrelated-sports',
          title: 'Anadolu Üniversitesi Spor Bilimleri Fakültesi yarışması',
          url: 'https://example.org/sports',
          adapter: 'crossref' as const,
          kind: 'akademik' as const,
          credibilityScore: 90,
          credibilityNote: 'Akademik kayıt',
          retrievedAt: Date.now(),
          outdated: false,
          excerpt: '2013 yılında Eskişehir kentindeki spor salonunda düzenlenen yarışmaya yirmi dört ülke katılmıştır.',
        },
        {
          id: 'unrelated-bio',
          title: 'Biyokorsanlık ve uluslararası sözleşmeler',
          url: 'https://example.org/biopiracy',
          adapter: 'openalex' as const,
          kind: 'akademik' as const,
          credibilityScore: 88,
          credibilityNote: 'Akademik kayıt',
          retrievedAt: Date.now(),
          outdated: false,
          excerpt: 'Biyologlar ile sosyal bilimcilerin katkılarıyla biyokorsanlık kavramı yaygınlık kazanmıştır.',
        },
      ],
      errors: [],
    });

    const trace = await runAutonomousKnowledgePipeline('Kuş nedir?', mem, {
      searchExecutor: unrelatedSearch,
    });

    expect(trace.sourcesFound).toHaveLength(0);
    expect(trace.depotManifest).toBeNull();
    expect(trace.synthesizedKnowledgeAnswer).toContain('uydurma yanıt üretilmedi');
  });
});
