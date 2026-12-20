import {describe, expect, it} from 'vitest';
import {createInitialAcraMemory} from './acraMemory';
import {runBasliderAcra} from './basliderCore';

describe('BAŞLİDER ACRA 1.0 — Otonom Bilişsel Çekirdek ve Doğrulama Testleri', () => {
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
});
