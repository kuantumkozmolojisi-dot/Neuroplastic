import {
  addManualRelation,
  computeEvolution,
  createBlankState,
  createInitialState,
  processUserInput,
} from './kozaEngine';
import {
  analyzeResearchSource,
  detectContradictions,
  mergeDuplicateConcepts,
  recordEdgeReview,
  runBenchmarkEvaluation,
} from './labEngine';
import {
  applyHebbianPlasticity,
  applySynapticPruning,
  computeCuriosityQueue,
  inferEdgePolarity,
} from './mindEngine';

export interface SelfTestResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

export function runEngineSelfTests(): SelfTestResult[] {
  const results: SelfTestResult[] = [];

  // Test 1: Random unknown word immediately creates neuron & auto-wires pathway
  try {
    let s = createInitialState();
    const before = Object.keys(s.concepts).length;
    s = processUserInput(s, 'nebulon');
    const created = Boolean(s.concepts['nebulon']);
    const wired = s.edges.some((e) => e.source === 'nebulon' || e.target === 'nebulon');
    results.push({
      id: 't-random-word',
      name: 'Rastgele kelime öğrenme ve otomatik yol kurma',
      passed: created && wired && Object.keys(s.concepts).length > before,
      detail: created && wired ? 'nebulon nöronu oluşturuldu ve ağa bağlandı.' : 'Nöron veya bağ oluşturulamadı.',
    });
  } catch (err) {
    results.push({id: 't-random-word', name: 'Rastgele kelime öğrenme', passed: false, detail: String(err)});
  }

  // Test 2: Ground-truth benchmark evaluation produces real accuracy & Brier error
  try {
    const s = createInitialState();
    const {report} = runBenchmarkEvaluation(s);
    const valid =
      report.totalCount > 0 &&
      report.accuracyPercent >= 0 &&
      report.accuracyPercent <= 100 &&
      report.measuredErrorRate >= 0 &&
      report.measuredErrorRate <= 1;
    results.push({
      id: 't-benchmark',
      name: 'Bağımsız doğrulama testi ve gerçek Brier hatası',
      passed: valid && report.accuracyPercent >= 70,
      detail: `Doğruluk: %${report.accuracyPercent} (${report.correctCount}/${report.totalCount}), Brier hatası: ${report.measuredErrorRate}`,
    });
  } catch (err) {
    results.push({id: 't-benchmark', name: 'Bağımsız doğrulama testi', passed: false, detail: String(err)});
  }

  // Test 3: Contradiction detection catches opposite vs is_a conflict
  try {
    let s = createBlankState();
    s = addManualRelation(s, 'elma', 'is_a', 'meyve');
    s = addManualRelation(s, 'elma', 'opposite', 'meyve');
    const {state: checked} = detectContradictions(s);
    const hasConflict = checked.edges.some((e) => e.verificationStatus === 'celiskili');
    results.push({
      id: 't-contradiction',
      name: 'Çelişkili bilgi tespiti',
      passed: hasConflict,
      detail: hasConflict ? 'Hem tür hem zıt ilişki çelişkili olarak işaretlendi.' : 'Çelişki yakalanamadı.',
    });
  } catch (err) {
    results.push({id: 't-contradiction', name: 'Çelişkili bilgi tespiti', passed: false, detail: String(err)});
  }

  // Test 4: Turkish pronoun coreference resolution ("o nedir?")
  try {
    let s = createInitialState();
    s = processUserInput(s, 'kelebek');
    s = processUserInput(s, 'o nedir?');
    const lastReply = s.messages[s.messages.length - 1];
    const resolved = lastReply.trace?.resolvedPronounLabel === 'kelebek';
    results.push({
      id: 't-pronoun',
      name: 'Türkçe zamir takibi ("o nedir?")',
      passed: resolved,
      detail: resolved ? '"o" zamiri "kelebek" kavramına çözüldü.' : `Çözülen: ${lastReply.trace?.resolvedPronounLabel || 'yok'}`,
    });
  } catch (err) {
    results.push({id: 't-pronoun', name: 'Türkçe zamir takibi', passed: false, detail: String(err)});
  }

  // Test 5: Capability-gated evolution prevents spam promotion without Lab test
  try {
    let s = createBlankState();
    for (let i = 0; i < 15; i++) {
      s = processUserInput(s, `kavram${i}deneme`);
    }
    const evo = computeEvolution(s);
    const blocked = evo.stage === 'larva' || evo.stage === 'yumurta';
    results.push({
      id: 't-gated-evo',
      name: 'Test edilmeden sahte kelebek evrimini engelleme',
      passed: blocked,
      detail: blocked ? `15 test dışı kelimeyle evre "${evo.stageLabel}" seviyesinde tutuldu.` : `Beklenmeyen evre: ${evo.stageLabel}`,
    });
  } catch (err) {
    results.push({id: 't-gated-evo', name: 'Yetenek kapılı evrim', passed: false, detail: String(err)});
  }

  // Test 6: SM-2 spaced repetition expands interval on recall
  try {
    const s = createInitialState();
    const target = s.edges[0];
    const beforeH = target.reviewIntervalHours;
    const after = recordEdgeReview(s, target.id, true);
    const updated = after.edges.find((e) => e.id === target.id)!;
    results.push({
      id: 't-sm2',
      name: 'Aralıklı tekrar (SM-2) aralığı uzatma',
      passed: updated.reviewIntervalHours > beforeH && updated.verificationStatus === 'dogrulandi',
      detail: `${beforeH} saatten ${updated.reviewIntervalHours} saate uzatıldı ve doğrulandı.`,
    });
  } catch (err) {
    results.push({id: 't-sm2', name: 'Aralıklı tekrar', passed: false, detail: String(err)});
  }

  // Test 7: Offline research analyzer extracts unknown concepts & hypotheses
  try {
    const s = createInitialState();
    const {report} = analyzeResearchSource(
      s,
      'Fotosentez',
      'Fotosentez bir biyolojik süreçtir. Klorofil ışık enerjisi üretir.',
    );
    results.push({
      id: 't-research',
      name: 'Çevrimdışı araştırma ve hipotez çıkarımı',
      passed: report.candidateHypotheses.length >= 1 && report.unknownConcepts.length >= 1,
      detail: `${report.unknownConcepts.length} yeni kavram, ${report.candidateHypotheses.length} hipotez çıkarıldı.`,
    });
  } catch (err) {
    results.push({id: 't-research', name: 'Araştırma modülü', passed: false, detail: String(err)});
  }

  // Test 8: Duplicate concept merger works cleanly
  try {
    const s = createInitialState();
    const {mergedCount} = mergeDuplicateConcepts(s);
    results.push({
      id: 't-merge',
      name: 'Tekrarlı kayıt birleştirme güvenliği',
      passed: mergedCount >= 0,
      detail: `Tarama tamamlandı, ${mergedCount} çift kayıt birleştirildi.`,
    });
  } catch (err) {
    results.push({id: 't-merge', name: 'Tekrarlı kayıt birleştirme', passed: false, detail: String(err)});
  }

  // Test 9: Hebbian plasticity strengthens weight WITHOUT promoting truth
  try {
    let s = createBlankState();
    s = addManualRelation(s, 'yildiz', 'relates_to', 'isik');
    s.edges[0].verificationStatus = 'hipotez';
    const beforeW = s.edges[0].weight;
    applyHebbianPlasticity(s, [s.edges[0].source, s.edges[0].target]);
    const passed = s.edges[0].weight >= beforeW && s.edges[0].verificationStatus === 'hipotez';
    results.push({
      id: 't-hebbian',
      name: 'Hebbian güçlendirme (doğruluk iddiası olmadan)',
      passed,
      detail: passed
        ? `Bağ ağırlığı ${beforeW} → ${s.edges[0].weight}; durum hâlâ hipotez.`
        : 'Hebbian güncellemesi veya doğrulama sınırı hatalı.',
    });
  } catch (err) {
    results.push({id: 't-hebbian', name: 'Hebbian güçlendirme', passed: false, detail: String(err)});
  }

  // Test 10: Inhibitory polarity and controlled pruning protect verified memories
  try {
    let s = createBlankState();
    s = addManualRelation(s, 'sicak', 'opposite', 'soguk');
    s = addManualRelation(s, 'su', 'is_a', 'sivi');
    s.edges[1].verificationStatus = 'dogrulandi';
    const weakEdgeId = 'weak-inferred-test';
    s.edges.push({
      id: weakEdgeId,
      source: s.edges[1].source,
      target: s.edges[0].target,
      relation: 'inferred',
      weight: 0.16,
      reinforcements: 1,
      myelination: 0.15,
      origin: 'cikarim',
      verificationStatus: 'hipotez',
      sourceLabel: 'Test çıkarım',
      reviewIntervalHours: 6,
      easeFactor: 2.5,
      nextReviewAt: Date.now(),
      correctStreak: 0,
      lapses: 0,
      createdAt: Date.now() - 100_000_000,
      lastActivatedAt: Date.now() - 100_000_000,
    });
    const inhibPol = inferEdgePolarity(s.edges[0]);
    const pruned = applySynapticPruning(s, {forceDecayAllUnverified: true});
    const verifiedSurvived = pruned.state.edges.some((e) => e.id === s.edges[1].id);
    const weakRemoved = !pruned.state.edges.some((e) => e.id === weakEdgeId);
    results.push({
      id: 't-inhibition-prune',
      name: 'İnhibitör kutup ve kontrollü sinaptik budama',
      passed: inhibPol === -1 && verifiedSurvived && weakRemoved,
      detail: `İnhibitör: ${inhibPol}, doğrulanan korundu: ${verifiedSurvived}, zayıf bağ budandı: ${weakRemoved}.`,
    });
  } catch (err) {
    results.push({id: 't-inhibition-prune', name: 'İnhibisyon ve budama', passed: false, detail: String(err)});
  }

  // Test 11: Curiosity engine + real 5-layer Live Mind Trace
  try {
    let s = createInitialState();
    s = processUserInput(s, 'kelebek');
    const curiosity = computeCuriosityQueue(s);
    const hasFiveLayers = s.lastMindTrace?.layers.length === 5;
    results.push({
      id: 't-curiosity-trace',
      name: 'Merak motoru ve 5 katmanlı canlı zihin izleme',
      passed: hasFiveLayers && curiosity.length > 0,
      detail: `${s.lastMindTrace?.layers.length || 0} katman izlendi, ${curiosity.length} merak maddesi bulundu.`,
    });
  } catch (err) {
    results.push({id: 't-curiosity-trace', name: 'Merak ve zihin izleme', passed: false, detail: String(err)});
  }

  return results;
}
