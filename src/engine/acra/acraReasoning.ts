import {foldTurkish, stemTurkish} from '../turkishNlp';
import {
  AcraInferenceRecord,
  AcraMemoryState,
  AcraProposition,
  AcraRule,
} from './types';

function makeInfId(prefix: string, n: number): string {
  return `${prefix}-${Date.now().toString(36)}-${n}`;
}

/**
 * Checks whether an assertion matches a rule antecedent/condition fuzzily via folded Turkish stems
 * and shared morphological roots (e.g., "ıslak" <-> "ıslanır", "kesildi" <-> "kesilir").
 */
function clauseMatches(factClause: string, ruleClause: string): boolean {
  if (!factClause || !ruleClause) return false;
  const fFold = foldTurkish(factClause);
  const rFold = foldTurkish(ruleClause);
  if (fFold === rFold) return true;
  const fTokens = fFold.split(' ').filter((w) => w.length >= 2);
  const rTokens = rFold.split(' ').filter((w) => w.length >= 2);
  if (fTokens.length === 0 || rTokens.length === 0) return false;

  const fStems = new Set(fTokens.map((t) => stemTurkish(t)));
  const overlap = rTokens.filter((rt) => {
    const rStem = stemTurkish(rt);
    if (fTokens.includes(rt) || fStems.has(rStem) || fFold.includes(rt)) return true;
    const rtRoot = rt.slice(0, 4);
    return fTokens.some(
      (ft) =>
        (rtRoot.length >= 4 && ft.slice(0, 4) === rtRoot) ||
        (ft.length >= 2 && rt.startsWith(ft) && rt.length - ft.length <= 3) ||
        (rt.length >= 2 && ft.startsWith(rt) && ft.length - rt.length <= 3),
    );
  });
  return overlap.length >= rTokens.length;
}

function propKey(p: AcraProposition): string {
  return `${p.subject}|${p.relation}|${p.object}|${p.polarity}`;
}

/**
 * 3A. GÜÇLENDİRİLMİŞ TÜMDENGELİM MOTORU (Deductive Forward + Reverse + Rule-Chaining + Threshold Engine):
 * 1. Categoric Syllogism: (S is_a C) + (Tüm/Hiçbir C => P) => (S => ±P)
 * 2. Transitive Taxonomy: (A is_a B) + (B is_a C) => (A is_a C)
 * 3. Multi-hop Modus Ponens: (A) + (A => B) => (B)
 * 4. Hypothetical Syllogism (Rule Chaining): (A => B) + (B => C) => Derived Rule (A => C)
 * 5. Modus Tollens (Tersinden Çıkarım): (Tüm C => P) + (S => ¬P) => (S is_not_a C), & (A => B) + (¬B) => (¬A)
 * 6. Disjunctive Syllogism (Seçenek Eleme): (A veya B) + (¬A) => (B)
 * 7. Quantitative Threshold Evaluation: (var = V) + (var > L => C) => (C)
 */
export function runDeductiveEngine(params: {
  propositions: AcraProposition[];
  rules: AcraRule[];
  semanticMemory: AcraMemoryState['semantic'];
  namedValues?: Array<{name: string; value: number; rawText: string}>;
  cycle: number;
  maxHops?: number;
}): {inferences: AcraInferenceRecord[]; derivedRules: AcraRule[]} {
  const maxHops = params.maxHops ?? 6;
  const semanticPropIds = new Set(params.semanticMemory.facts.map((f) => f.id));
  const semanticRuleIds = new Set(params.semanticMemory.rules.map((r) => r.id));

  const combinedProps: AcraProposition[] = [
    ...params.propositions,
    ...params.semanticMemory.facts,
  ];
  const combinedRules: AcraRule[] = [
    ...params.rules,
    ...params.semanticMemory.rules,
  ];

  const inputKeys = new Set(params.propositions.map(propKey));
  const knownKeys = new Set(combinedProps.map(propKey));
  const knownRuleKeys = new Set(
    combinedRules.map((r) => `${r.kind}|${r.antecedent.object}|${r.consequent.object}|${r.consequent.polarity}`),
  );
  const derived: AcraInferenceRecord[] = [];
  const derivedRules: AcraRule[] = [];
  let seq = 1;

  for (let hop = 0; hop < maxHops; hop++) {
    let addedInHop = 0;

    // 1. Universal Taxonomy Syllogism: (S is_a C) + (Tüm/Hiçbir C => ±P) => (S => ±P)
    for (const fact of [...combinedProps]) {
      if (fact.relation !== 'is_a' || fact.polarity !== 1) continue;
      for (const rule of combinedRules) {
        if (rule.kind !== 'taksonomi') continue;
        if (!clauseMatches(fact.object, rule.antecedent.object)) continue;

        const conclusionProp: AcraProposition = {
          id: makeInfId('cprop', seq),
          subject: fact.subject,
          relation: rule.consequent.relation,
          object: rule.consequent.object,
          polarity: rule.consequent.polarity,
          quantifier: 'tekil',
          rawText: `${fact.subject} ${rule.consequent.object}${rule.consequent.polarity === -1 ? ' değildir' : ''}`,
          source: 'cikarim',
          evidenceIds: [fact.id, rule.id],
          confidence: Number(Math.min(0.95, fact.confidence * rule.confidence).toFixed(2)),
          auditStatus: 'bekliyor',
        };
        const key = propKey(conclusionProp);
        if (!knownKeys.has(key)) {
          knownKeys.add(key);
          combinedProps.push(conclusionProp);
          derived.push({
            id: makeInfId('inf-ded', seq++),
            mode: 'tumdengelim',
            subMode: 'kategorik_kiyas',
            premiseIds: [fact.id, rule.id],
            usedSemanticMemory: semanticPropIds.has(fact.id) || semanticRuleIds.has(rule.id),
            ruleUsed: `Kategorik Kıyas: "${rule.rawText}" + "${fact.rawText}"`,
            conclusionText: `${fact.subject} ${rule.consequent.object}${rule.consequent.polarity === -1 ? ' değildir' : ''}.`,
            conclusionProposition: conclusionProp,
            evidenceTrail: [fact.rawText, rule.rawText],
            confidence: conclusionProp.confidence,
            isNovelConclusion: !inputKeys.has(key),
            cycle: params.cycle,
            auditStatus: 'bekliyor',
          });
          addedInHop += 1;
        }
      }
    }

    // 2. Transitive Taxonomy: (A is_a B) + (B is_a C) => (A is_a C)
    for (const p1 of [...combinedProps]) {
      if (p1.relation !== 'is_a' || p1.polarity !== 1) continue;
      for (const p2 of [...combinedProps]) {
        if (p1.id === p2.id || p2.relation !== 'is_a' || p2.polarity !== 1) continue;
        if (p1.object !== p2.subject || p1.subject === p2.object) continue;

        const conclusionProp: AcraProposition = {
          id: makeInfId('cprop', seq),
          subject: p1.subject,
          relation: 'is_a',
          object: p2.object,
          polarity: 1,
          quantifier: 'tekil',
          rawText: `${p1.subject} bir ${p2.object} olarak sınıflanır`,
          source: 'cikarim',
          evidenceIds: [p1.id, p2.id],
          confidence: Number(Math.min(0.94, p1.confidence * p2.confidence).toFixed(2)),
          auditStatus: 'bekliyor',
        };
        const key = propKey(conclusionProp);
        if (!knownKeys.has(key)) {
          knownKeys.add(key);
          combinedProps.push(conclusionProp);
          derived.push({
            id: makeInfId('inf-tr', seq++),
            mode: 'tumdengelim',
            subMode: 'gecisli_taksonomi',
            premiseIds: [p1.id, p2.id],
            usedSemanticMemory: semanticPropIds.has(p1.id) || semanticPropIds.has(p2.id),
            ruleUsed: `Geçişli Taksonomi: "${p1.rawText}" + "${p2.rawText}"`,
            conclusionText: `${p1.subject} da bir ${p2.object} sınıfındadır.`,
            conclusionProposition: conclusionProp,
            evidenceTrail: [p1.rawText, p2.rawText],
            confidence: conclusionProp.confidence,
            isNovelConclusion: !inputKeys.has(key),
            cycle: params.cycle,
            auditStatus: 'bekliyor',
          });
          addedInHop += 1;
        }
      }
    }

    // 3. Modus Ponens over Conditional & Causal Rules: (A) + (A => B) => (B)
    for (const fact of [...combinedProps]) {
      const factStateStr =
        fact.subject === 'durum' ? fact.object : `${fact.subject} ${fact.object}`;

      for (const rule of combinedRules) {
        if (rule.kind !== 'kosul' && rule.kind !== 'nedensellik') continue;
        if (fact.polarity !== rule.antecedent.polarity) continue;
        if (!clauseMatches(factStateStr, rule.antecedent.object) && !clauseMatches(fact.object, rule.antecedent.object)) {
          continue;
        }

        const conclusionProp: AcraProposition = {
          id: makeInfId('cprop', seq),
          subject: 'durum',
          relation: rule.consequent.relation,
          object: rule.consequent.object,
          polarity: rule.consequent.polarity,
          quantifier: 'tekil',
          rawText: rule.consequent.polarity === -1 ? `${rule.consequent.object} değil` : rule.consequent.object,
          source: 'cikarim',
          evidenceIds: [fact.id, rule.id],
          confidence: Number(Math.min(0.93, fact.confidence * rule.confidence).toFixed(2)),
          auditStatus: 'bekliyor',
        };
        const key = propKey(conclusionProp);
        if (!knownKeys.has(key)) {
          knownKeys.add(key);
          combinedProps.push(conclusionProp);
          derived.push({
            id: makeInfId('inf-mp', seq++),
            mode: 'tumdengelim',
            subMode: 'modus_ponens',
            premiseIds: [fact.id, rule.id],
            usedSemanticMemory: semanticPropIds.has(fact.id) || semanticRuleIds.has(rule.id),
            ruleUsed: `Modus Ponens (${rule.kind}): "${rule.rawText}"`,
            conclusionText: `Zincirleme çıkarım: "${conclusionProp.rawText}" gerçekleşir.`,
            conclusionProposition: conclusionProp,
            evidenceTrail: [fact.rawText, rule.rawText],
            confidence: conclusionProp.confidence,
            isNovelConclusion: !inputKeys.has(key),
            cycle: params.cycle,
            auditStatus: 'bekliyor',
          });
          addedInHop += 1;
        }
      }
    }

    // 4. NEW — Modus Tollens (Karşıt Olumsuz):
    // 4a. (Tüm C => P) + (S => ¬P) => (S is_not_a C)
    // 4b. (A => B) + (¬B) => (¬A)
    for (const fact of [...combinedProps]) {
      const factStateStr =
        fact.subject === 'durum' ? fact.object : `${fact.subject} ${fact.object}`;

      for (const rule of combinedRules) {
        if (rule.kind === 'taksonomi' && fact.polarity !== rule.consequent.polarity && fact.relation !== 'is_a') {
          if (clauseMatches(fact.object, rule.consequent.object) || clauseMatches(factStateStr, rule.consequent.object)) {
            const conclusionProp: AcraProposition = {
              id: makeInfId('cprop', seq),
              subject: fact.subject,
              relation: 'is_a',
              object: rule.antecedent.object,
              polarity: -1,
              quantifier: 'tekil',
              rawText: `${fact.subject} bir ${rule.antecedent.object} değildir`,
              source: 'cikarim',
              evidenceIds: [fact.id, rule.id],
              confidence: Number(Math.min(0.92, fact.confidence * rule.confidence).toFixed(2)),
              auditStatus: 'bekliyor',
            };
            const key = propKey(conclusionProp);
            if (!knownKeys.has(key)) {
              knownKeys.add(key);
              combinedProps.push(conclusionProp);
              derived.push({
                id: makeInfId('inf-mt', seq++),
                mode: 'tumdengelim',
                subMode: 'modus_tollens',
                premiseIds: [fact.id, rule.id],
                usedSemanticMemory: semanticPropIds.has(fact.id) || semanticRuleIds.has(rule.id),
                ruleUsed: `Modus Tollens (Ters Kıyas): "${rule.rawText}" + "${fact.rawText}"`,
                conclusionText: `Karşıt olumsuz çıkarım: ${fact.subject} bir ${rule.antecedent.object} değildir.`,
                conclusionProposition: conclusionProp,
                evidenceTrail: [fact.rawText, rule.rawText],
                confidence: conclusionProp.confidence,
                isNovelConclusion: !inputKeys.has(key),
                cycle: params.cycle,
                auditStatus: 'bekliyor',
              });
              addedInHop += 1;
            }
          }
        } else if (
          (rule.kind === 'kosul' || rule.kind === 'nedensellik') &&
          fact.polarity !== rule.consequent.polarity &&
          (clauseMatches(factStateStr, rule.consequent.object) || clauseMatches(fact.object, rule.consequent.object))
        ) {
          const invertedPolarity: 1 | -1 = rule.antecedent.polarity === 1 ? -1 : 1;
          const conclusionProp: AcraProposition = {
            id: makeInfId('cprop', seq),
            subject: 'durum',
            relation: 'occurs',
            object: rule.antecedent.object,
            polarity: invertedPolarity,
            quantifier: 'tekil',
            rawText: `${rule.antecedent.object} ${invertedPolarity === -1 ? 'gerçekleşmemiştir' : 'gerçekleşmiştir'}`,
            source: 'cikarim',
            evidenceIds: [fact.id, rule.id],
            confidence: Number(Math.min(0.91, fact.confidence * rule.confidence).toFixed(2)),
            auditStatus: 'bekliyor',
          };
          const key = propKey(conclusionProp);
          if (!knownKeys.has(key)) {
            knownKeys.add(key);
            combinedProps.push(conclusionProp);
            derived.push({
              id: makeInfId('inf-mtc', seq++),
              mode: 'tumdengelim',
              subMode: 'modus_tollens',
              premiseIds: [fact.id, rule.id],
              usedSemanticMemory: semanticPropIds.has(fact.id) || semanticRuleIds.has(rule.id),
              ruleUsed: `Modus Tollens (Koşul Terslemesi): "${rule.rawText}" + "${fact.rawText}"`,
              conclusionText: `Sonuç (${rule.consequent.object}) gerçekleşmediği için ön koşul olan "${rule.antecedent.object}" gerçekleşmemiştir.`,
              conclusionProposition: conclusionProp,
              evidenceTrail: [fact.rawText, rule.rawText],
              confidence: conclusionProp.confidence,
              isNovelConclusion: !inputKeys.has(key),
              cycle: params.cycle,
              auditStatus: 'bekliyor',
            });
            addedInHop += 1;
          }
        }
      }
    }

    // 5. NEW — Disjunctive Syllogism (Seçenek Eleme): (A veya B) + (¬A) => B
    for (const rule of combinedRules) {
      if (rule.kind !== 'secenek') continue;
      for (const fact of [...combinedProps]) {
        const factStr = fact.subject === 'durum' ? fact.object : `${fact.subject} ${fact.object}`;
        const negatesLeft =
          fact.polarity !== rule.antecedent.polarity &&
          (clauseMatches(factStr, rule.antecedent.object) || clauseMatches(fact.object, rule.antecedent.object));
        const negatesRight =
          fact.polarity !== rule.consequent.polarity &&
          (clauseMatches(factStr, rule.consequent.object) || clauseMatches(fact.object, rule.consequent.object));

        const targetBranch = negatesLeft ? rule.consequent : negatesRight ? rule.antecedent : null;
        if (!targetBranch) continue;

        const conclusionProp: AcraProposition = {
          id: makeInfId('cprop', seq),
          subject: 'durum',
          relation: targetBranch.relation,
          object: targetBranch.object,
          polarity: targetBranch.polarity,
          quantifier: 'tekil',
          rawText: targetBranch.polarity === -1 ? `${targetBranch.object} değildir` : targetBranch.object,
          source: 'cikarim',
          evidenceIds: [fact.id, rule.id],
          confidence: Number(Math.min(0.91, fact.confidence * rule.confidence).toFixed(2)),
          auditStatus: 'bekliyor',
        };
        const key = propKey(conclusionProp);
        if (!knownKeys.has(key)) {
          knownKeys.add(key);
          combinedProps.push(conclusionProp);
          derived.push({
            id: makeInfId('inf-ds', seq++),
            mode: 'tumdengelim',
            subMode: 'secenek_eleme',
            premiseIds: [fact.id, rule.id],
            usedSemanticMemory: semanticPropIds.has(fact.id) || semanticRuleIds.has(rule.id),
            ruleUsed: `Seçenek Eleme (Disjunctive Syllogism): "${rule.rawText}"`,
            conclusionText: `Bir seçenek elendiği için diğer zorunlu sonuç geçerlidir: "${conclusionProp.rawText}".`,
            conclusionProposition: conclusionProp,
            evidenceTrail: [fact.rawText, rule.rawText],
            confidence: conclusionProp.confidence,
            isNovelConclusion: !inputKeys.has(key),
            cycle: params.cycle,
            auditStatus: 'bekliyor',
          });
          addedInHop += 1;
        }
      }
    }

    // 6. NEW — Quantitative Threshold Comparison: (var = V) + (var op L => C) => C
    const numericProps = combinedProps.filter((p) => p.relation === 'equals_value' && p.polarity === 1);
    for (const np of numericProps) {
      const val = Number(np.object);
      if (Number.isNaN(val)) continue;
      for (const rule of combinedRules) {
        if (rule.kind !== 'esik' || !rule.threshold) continue;
        if (!clauseMatches(np.subject, rule.threshold.variable)) continue;

        const {op, limit} = rule.threshold;
        const triggered =
          op === '>'
            ? val > limit
            : op === '>='
              ? val >= limit
              : op === '<'
                ? val < limit
                : val <= limit;
        if (!triggered) continue;

        const conclusionProp: AcraProposition = {
          id: makeInfId('cprop', seq),
          subject: 'durum',
          relation: rule.consequent.relation,
          object: rule.consequent.object,
          polarity: rule.consequent.polarity,
          quantifier: 'tekil',
          rawText: rule.consequent.object,
          source: 'cikarim',
          evidenceIds: [np.id, rule.id],
          confidence: Number(Math.min(0.97, np.confidence * rule.confidence).toFixed(2)),
          auditStatus: 'bekliyor',
        };
        const key = propKey(conclusionProp);
        if (!knownKeys.has(key)) {
          knownKeys.add(key);
          combinedProps.push(conclusionProp);
          derived.push({
            id: makeInfId('inf-th', seq++),
            mode: 'tumdengelim',
            subMode: 'esik_karari',
            premiseIds: [np.id, rule.id],
            usedSemanticMemory: semanticPropIds.has(np.id) || semanticRuleIds.has(rule.id),
            ruleUsed: `Sayısal Eşik Kararı (${np.subject} = ${val} ${op} ${limit}): "${rule.rawText}"`,
            conclusionText: `Eşik karşılaştırması (${val} ${op} ${limit}) sağlandığından "${rule.consequent.object}" gerçekleşir.`,
            conclusionProposition: conclusionProp,
            evidenceTrail: [np.rawText, rule.rawText],
            confidence: conclusionProp.confidence,
            isNovelConclusion: !inputKeys.has(key),
            cycle: params.cycle,
            auditStatus: 'bekliyor',
          });
          addedInHop += 1;
        }
      }
    }

    // 7. NEW — Hypothetical Syllogism / Rule Chaining: (A => B) + (B => C) => Derived Rule (A => C)
    if (hop === 0) {
      const chainableRules = combinedRules.filter(
        (r) => (r.kind === 'kosul' || r.kind === 'nedensellik') && r.source === 'girdi',
      );
      for (const r1 of chainableRules) {
        for (const r2 of combinedRules) {
          if (r1.id === r2.id || (r2.kind !== 'kosul' && r2.kind !== 'nedensellik')) continue;
          if (r1.consequent.polarity !== r2.antecedent.polarity) continue;
          if (!clauseMatches(r1.consequent.object, r2.antecedent.object)) continue;
          if (clauseMatches(r1.antecedent.object, r2.consequent.object)) continue;

          const rk = `kosul|${r1.antecedent.object}|${r2.consequent.object}|${r2.consequent.polarity}`;
          if (knownRuleKeys.has(rk)) continue;
          knownRuleKeys.add(rk);

          const newRule: AcraRule = {
            id: makeInfId('crule', seq),
            kind: 'kosul',
            antecedent: {...r1.antecedent},
            consequent: {...r2.consequent},
            rawText: `${r1.antecedent.object} gerçekleşirse ${r2.consequent.object}`,
            source: 'cikarim',
            supportCount: 2,
            confidence: Number(Math.min(0.9, r1.confidence * r2.confidence).toFixed(2)),
            auditStatus: 'bekliyor',
          };
          derivedRules.push(newRule);
          combinedRules.push(newRule);

          const ruleProp: AcraProposition = {
            id: makeInfId('crprop', seq),
            subject: r1.antecedent.object,
            relation: 'implies',
            object: r2.consequent.object,
            polarity: r2.consequent.polarity,
            quantifier: 'kosul',
            rawText: newRule.rawText,
            source: 'cikarim',
            evidenceIds: [r1.id, r2.id],
            confidence: newRule.confidence,
            auditStatus: 'bekliyor',
          };
          derived.push({
            id: makeInfId('inf-hs', seq++),
            mode: 'tumdengelim',
            subMode: 'kosul_zinciri',
            premiseIds: [r1.id, r2.id],
            usedSemanticMemory: semanticRuleIds.has(r2.id),
            ruleUsed: `Varsayımsal Kıyas (Kural Zincirleme): "${r1.rawText}" + "${r2.rawText}"`,
            conclusionText: `Yeni türetilen bileşik kural: "${r1.antecedent.object}" gerçekleşirse doğrudan "${r2.consequent.object}" sonucuna yol açar.`,
            conclusionProposition: ruleProp,
            evidenceTrail: [r1.rawText, r2.rawText],
            confidence: newRule.confidence,
            isNovelConclusion: true,
            cycle: params.cycle,
            auditStatus: 'bekliyor',
          });
          addedInHop += 1;
        }
      }
    }

    if (addedInHop === 0) break;
  }

  return {inferences: derived, derivedRules};
}

/**
 * 3B. TÜMEVARIM MOTORU (Inductive Generalization):
 * Identifies repeated shared patterns across >= 2 distinct subjects in current + semantic facts.
 */
export function runInductiveEngine(params: {
  propositions: AcraProposition[];
  semanticMemory: AcraMemoryState['semantic'];
  cycle: number;
  focusEntities?: string[];
  suppressForDefinitionalQuery?: boolean;
}): AcraInferenceRecord[] {
  if (params.suppressForDefinitionalQuery) {
    return [];
  }
  const semanticPropIds = new Set(params.semanticMemory.facts.map((f) => f.id));
  const focusSet = new Set((params.focusEntities || []).map((e) => foldTurkish(e)));
  const isWebFact = (p: AcraProposition) =>
    p.evidenceIds.some((id) => id.startsWith('src:') || id.startsWith('topic:'));

  const inputDirectFacts = params.propositions.filter(
    (p) =>
      p.polarity === 1 &&
      p.subject !== 'durum' &&
      p.relation !== 'equals_value' &&
      p.source === 'girdi' &&
      !isWebFact(p),
  );
  const relevantSemanticFacts = params.semanticMemory.facts.filter(
    (p) =>
      p.polarity === 1 &&
      p.subject !== 'durum' &&
      p.relation !== 'equals_value' &&
      !isWebFact(p) &&
      (focusSet.size === 0 ||
        focusSet.has(foldTurkish(p.subject)) ||
        focusSet.has(foldTurkish(p.object))),
  );
  const allFacts = [...inputDirectFacts, ...relevantSemanticFacts];

  const byPredicate = new Map<string, AcraProposition[]>();
  for (const f of allFacts) {
    const key = `${f.relation}|${f.object}`;
    const list = byPredicate.get(key) || [];
    if (!list.some((x) => x.subject === f.subject)) {
      list.push(f);
      byPredicate.set(key, list);
    }
  }

  const results: AcraInferenceRecord[] = [];
  let seq = 1;
  for (const [predKey, group] of byPredicate.entries()) {
    if (group.length < 2) continue;
    if (!group.some((g) => g.source === 'girdi' && !isWebFact(g))) continue;

    const subjects = group.map((g) => g.subject).slice(0, 5);
    const [, predObj] = predKey.split('|');
    const conf = Number(Math.min(0.76, 0.52 + group.length * 0.06).toFixed(2));
    const prop: AcraProposition = {
      id: makeInfId('iprop', seq),
      subject: subjects.join('_ve_'),
      relation: 'inductive_pattern',
      object: predObj,
      polarity: 1,
      quantifier: 'bazi',
      rawText: `Benzer örnekler (${subjects.join(', ')}) ortak özellik taşır: ${predObj}`,
      source: 'cikarim',
      evidenceIds: group.map((g) => g.id),
      confidence: conf,
      auditStatus: 'bekliyor',
    };
    results.push({
      id: makeInfId('inf-ind', seq++),
      mode: 'tumevarim',
      subMode: 'tumevarim',
      premiseIds: group.map((g) => g.id),
      usedSemanticMemory: group.some((g) => semanticPropIds.has(g.id)),
      ruleUsed: `Tümevarım (${group.length} gözlemden genelleme)`,
      conclusionText: `Tümevarım genellemesi: "${subjects.join(', ')}" örneklerinin tamamı "${predObj}" özelliği taşıyor; bu kümede ortak örüntü olabilir.`,
      conclusionProposition: prop,
      evidenceTrail: group.map((g) => g.rawText),
      confidence: conf,
      isNovelConclusion: true,
      cycle: params.cycle,
      auditStatus: 'bekliyor',
    });
  }

  return results;
}

/**
 * 3C. ABDÜKTİF ÇIKARIM MOTORU (Abductive Best-Explanation Search):
 * Given observed effects/states, searches backward through known causal/conditional rules
 * to uncover plausible root-cause explanations ranked by coverage.
 */
export function runAbductiveEngine(params: {
  propositions: AcraProposition[];
  rules: AcraRule[];
  semanticMemory: AcraMemoryState['semantic'];
  cycle: number;
}): AcraInferenceRecord[] {
  const semanticRuleIds = new Set(params.semanticMemory.rules.map((r) => r.id));
  const combinedRules = [...params.rules, ...params.semanticMemory.rules];
  const observedEffects = params.propositions.filter((p) => p.polarity === 1);
  if (observedEffects.length === 0) return [];

  const causeMap = new Map<
    string,
    {rule: AcraRule; matchedFacts: AcraProposition[]; allRules: AcraRule[]}
  >();

  for (const obs of observedEffects) {
    const obsStr = obs.subject === 'durum' ? obs.object : `${obs.subject} ${obs.object}`;
    for (const rule of combinedRules) {
      if (rule.kind !== 'kosul' && rule.kind !== 'nedensellik') continue;
      if (clauseMatches(obsStr, rule.consequent.object) || clauseMatches(obs.object, rule.consequent.object)) {
        const entry = causeMap.get(rule.antecedent.object) || {
          rule,
          matchedFacts: [],
          allRules: [],
        };
        if (!entry.matchedFacts.some((f) => f.id === obs.id)) {
          entry.matchedFacts.push(obs);
        }
        if (!entry.allRules.some((r) => r.id === rule.id)) {
          entry.allRules.push(rule);
        }
        causeMap.set(rule.antecedent.object, entry);

        // Multi-hop abductive trace: if another rule X -> antecedent exists, propose X as deeper root cause
        for (const upstreamRule of combinedRules) {
          if (upstreamRule.id === rule.id || (upstreamRule.kind !== 'kosul' && upstreamRule.kind !== 'nedensellik')) {
            continue;
          }
          if (clauseMatches(rule.antecedent.object, upstreamRule.consequent.object)) {
            const rootEntry = causeMap.get(upstreamRule.antecedent.object) || {
              rule: upstreamRule,
              matchedFacts: [],
              allRules: [],
            };
            if (!rootEntry.matchedFacts.some((f) => f.id === obs.id)) {
              rootEntry.matchedFacts.push(obs);
            }
            if (!rootEntry.allRules.some((r) => r.id === upstreamRule.id)) {
              rootEntry.allRules.push(upstreamRule);
            }
            if (!rootEntry.allRules.some((r) => r.id === rule.id)) {
              rootEntry.allRules.push(rule);
            }
            causeMap.set(upstreamRule.antecedent.object, rootEntry);
          }
        }
      }
    }
  }

  const results: AcraInferenceRecord[] = [];
  let seq = 1;
  const ranked = Array.from(causeMap.entries()).sort(
    (a, b) => b[1].matchedFacts.length - a[1].matchedFacts.length || b[1].allRules.length - a[1].allRules.length,
  );

  for (const [cause, info] of ranked.slice(0, 4)) {
    const alreadyStated = observedEffects.some((f) =>
      clauseMatches(f.subject === 'durum' ? f.object : `${f.subject} ${f.object}`, cause),
    );
    if (alreadyStated) continue;

    const conf = Number(
      Math.min(0.84, 0.56 + info.matchedFacts.length * 0.14).toFixed(2),
    );
    const conclusionProp: AcraProposition = {
      id: makeInfId('aprop', seq),
      subject: 'olasi_neden',
      relation: 'abductive_cause',
      object: cause,
      polarity: 1,
      quantifier: 'bazi',
      rawText: `Olası kök neden: ${cause}`,
      source: 'cikarim',
      evidenceIds: [
        ...info.matchedFacts.map((m) => m.id),
        ...info.allRules.map((r) => r.id),
      ],
      confidence: conf,
      auditStatus: 'bekliyor',
    };

    results.push({
      id: makeInfId('inf-abd', seq++),
      mode: 'abduksiyon',
      subMode: 'abduksiyon',
      premiseIds: conclusionProp.evidenceIds,
      usedSemanticMemory: info.allRules.some((r) => semanticRuleIds.has(r.id)),
      ruleUsed: `Abdüktif Geriye İzleme (${info.matchedFacts.length} gözlemi açıklar)`,
      conclusionText: `Abdüktif aday neden: "${cause}" gerçekleşmiş olabilir (açıklanan bulgu: ${info.matchedFacts.map((f) => f.rawText).join('; ')}).`,
      conclusionProposition: conclusionProp,
      evidenceTrail: [
        ...info.matchedFacts.map((m) => `Gözlem: ${m.rawText}`),
        ...info.allRules.map((r) => `Kural: ${r.rawText}`),
      ],
      confidence: conf,
      isNovelConclusion: true,
      cycle: params.cycle,
      auditStatus: 'bekliyor',
    });
  }

  return results;
}
