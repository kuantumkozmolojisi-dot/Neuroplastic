import {describe, expect, it} from 'vitest';
import {runBasliderAcra} from './basliderCore';
import {createInitialAcraMemory} from './acraMemory';
import {detectKnowledgeGap, runAutonomousKnowledgePipeline, WebSearchExecutor} from './acraKnowledgePipeline';
import {proveEntailment, classifyFormulaByTruthTable, areFormulasEquivalent} from './acraFormalLogic';
import {solveOrderingPuzzle, solveKnightsKnaves, verifyCategoricalSyllogism} from './acraConstraintSolver';
import {runDeepMathSolver} from './acraMathSolver';
import {simulateCounterfactualRemoval, buildCausalGraph} from './acraCausalGraph';
import {perceiveInput} from './acraPerception';

describe('Kanıtçı — Biçimsel Önerme Mantığı', () => {
  it('proves hypothetical syllogism P=>Q, Q=>R |- P=>R over all 8 truth-table rows', () => {
    const res = proveEntailment(['P => Q', 'Q => R'], 'P => R');
    expect(res.valid).toBe(true);
    expect(res.totalRows).toBe(8);
  });

  it('catches affirming the consequent with a counterexample', () => {
    const res = proveEntailment(['P => Q', 'Q'], 'P');
    expect(res.valid).toBe(false);
    expect(res.fallacyName).toMatch(/Sonucu Onaylama/i);
    expect(res.counterexample).toBeDefined();
    expect(res.counterexample?.P).toBe(false);
    expect(res.counterexample?.Q).toBe(true);
  });

  it('verifies De Morgan equivalence and Modus Tollens tautology', () => {
    expect(areFormulasEquivalent('!(P & Q)', '!P | !Q').equivalent).toBe(true);
    expect(classifyFormulaByTruthTable('((P => Q) & !Q) => !P').classification).toBe('totoloji');
  });
});

describe('Sıralayıcı — CSP, Kıyas & Doğrucu–Yalancı', () => {
  it('solves 4-entity ordering puzzle uniquely via backtracking', () => {
    const sol = solveOrderingPuzzle(
      "Ali, Burak, Cem, Deniz yarışıyor. Deniz ilk sırada. Ali, Burak'tan önce bitirdi. Cem, Ali'den önce bitirdi.",
    );
    expect(sol?.uniqueSolution).toBe(true);
    expect(sol?.validPermutations[0]).toEqual(['Deniz', 'Cem', 'Ali', 'Burak']);
  });

  it('solves Knights & Knaves correctly', () => {
    const kk = solveKnightsKnaves('A: "İkimiz de yalancıyız." B susuyor. Kim doğrucu kim yalancı?');
    expect(kk?.assignments).toHaveLength(1);
    expect(kk?.assignments[0].A).toBe('yalanci');
    expect(kk?.assignments[0].B).toBe('dogrucu');
  });

  it('validates AII and rejects AAA undistributed middle via Venn models', () => {
    expect(verifyCategoricalSyllogism('Tüm insanlar ölümlüdür', 'Bazı canlılar insandır', 'Bazı canlılar ölümlüdür')?.valid).toBe(true);
    expect(verifyCategoricalSyllogism('Tüm kediler hayvandır', 'Tüm köpekler hayvandır', 'Tüm kediler köpektir')?.valid).toBe(false);
  });
});

describe('Hesapçı — Derin Matematik & Doğrulama', () => {
  it('solves algebra, quadratics, 2x2 systems, number theory, combinatorics, and word problems', () => {
    expect(runDeepMathSolver('3(x - 2) = 2x + 5')?.solutions[0].answerValue).toBe(11);
    expect(runDeepMathSolver('x² - 5x + 6 = 0')?.solutions[0].answerValue).toEqual([2, 3]);
    expect(runDeepMathSolver('x + y = 14, x - y = 4')?.solutions[0].answerValue).toEqual([9, 5]);
    expect(runDeepMathSolver('EBOB(48, 180)')?.solutions[0].answerValue).toBe(12);
    expect(runDeepMathSolver('EKOK(12, 18)')?.solutions[0].answerValue).toBe(36);
    expect(runDeepMathSolver('C(10, 3)')?.solutions[0].answerValue).toBe(120);
    expect(runDeepMathSolver('%20 zamla 240 TL olan ürünün eski fiyatı')?.solutions[0].answerValue).toBe(200);
    expect(runDeepMathSolver('Ali bir işi 6 günde, Veli 12 günde bitiriyor. İkisi birlikte kaç günde bitirir?')?.solutions[0].answerValue).toBe(4);
    expect(runDeepMathSolver('200 gram %30 şekerli su ile 300 gram %10 şekerli su karıştırılırsa yeni oran')?.solutions[0].answerValue).toBe(18);
  });

  it('runs Hesapçı end-to-end through runBasliderAcra and passes audit', () => {
    const res = runBasliderAcra('x² - 5x + 6 = 0 denkleminin kökleri nelerdir?', createInitialAcraMemory());
    expect(res.audit.passed).toBe(true);
    expect(res.finalAnswer).toMatch(/x₁\s*=\s*2/);
    expect(res.finalAnswer).toMatch(/x₂\s*=\s*3/);
  });
});

describe('Sorgulayıcı & Zincirci — Yön Ayrımı & Karşı-Olgusal', () => {
  it('detects missing fayda_islev aspect even when definition is already in memory', async () => {
    const mem = createInitialAcraMemory();
    mem.semantic.facts.push({
      id: 'f-elma-def',
      subject: 'elma',
      relation: 'definition_fact',
      object: 'Elma bir meyvedir.',
      polarity: 1,
      quantifier: 'tekil',
      rawText: 'Elma, gülgiller familyasından bir meyvedir.',
      source: 'semantik_bellek',
      evidenceIds: ['src:wiki', 'https://tr.wikipedia.org/wiki/Elma', 'topic:elma', 'aspect:tanim'],
      confidence: 0.92,
      auditStatus: 'onaylandi',
    });

    const gap = detectKnowledgeGap('Elma ne işe yarar?', mem);
    expect(gap?.isUnknown).toBe(true);
    expect(gap?.honestStatement).toMatch(/faydaları|işlevi/i);

    const exec: WebSearchExecutor = async (query) => {
      if (query.toLowerCase().includes('fayda')) {
        return {
          sources: [
            {
              id: 's-ben',
              title: 'Elma faydaları',
              url: 'https://example.tr/elma-fayda',
              adapter: 'wikipedia_tr',
              kind: 'ansiklopedi',
              excerpt: 'Elma, lif içeriği sayesinde sindirim sistemini düzenler ve bağışıklığı destekler.',
              credibilityScore: 91,
              credibilityNote: 'açık ansiklopedi · test kaynağı',
              outdated: false,
              retrievedAt: Date.now(),
              depth: 'genis_metin',
            },
          ],
          errors: [],
        };
      }
      return {sources: [], errors: []};
    };

    const trace = await runAutonomousKnowledgePipeline('Elma ne işe yarar?', mem, {searchExecutor: exec});
    expect(trace.phase).toBe('bilinmeyen_arastirildi');
    expect(trace.synthesizedKnowledgeAnswer).toMatch(/sindirim|bağışıklığı/i);
  });

  it('simulates counterfactual node removal over multi-hop causal graphs', () => {
    const p = perceiveInput('Yağmur yağarsa zemin ıslanır. Zemin ıslanırsa araç kayar.');
    const g = buildCausalGraph(p.rules);
    const cf = simulateCounterfactualRemoval('yağmur', g.nodes, g.edges);
    expect(cf.affectedDownstream.length).toBeGreaterThanOrEqual(2);
  });
});
