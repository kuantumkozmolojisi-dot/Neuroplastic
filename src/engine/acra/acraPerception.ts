import {evaluateMathExpression} from './acraMathSolver';
import {foldTurkish, stemTurkish, tokenizeRaw, TURKISH_STOPWORDS} from '../turkishNlp';
import {
  AcraGap,
  AcraPerceptionResult,
  AcraProposition,
  AcraRule,
} from './types';

function makeAcraId(prefix: string, seed: number): string {
  return `${prefix}-${Date.now().toString(36)}-${seed}`;
}

export function cleanClause(raw: string): string {
  return raw
    .trim()
    .replace(/^["""'']+|["""'']+$/g, '')
    .replace(/[.!?;,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeEntityKey(raw: string): string {
  let c = foldTurkish(cleanClause(raw));
  c = c.replace(/^(bir|bu|su|o|her|tum|butun|hicbir|bazi)\s+/g, '');
  const parts = c.split(' ').filter(Boolean);
  const normParts = parts.map((w) => {
    let x = w;
    x = x.replace(/(dir|dirler|tir|tirler|dur|durler|tur|turler)$/i, '');
    x = x.replace(/(ler|lar)$/i, '');
    if (x.length >= 4) {
      x = x.replace(/(dir|tir|dur|tur)$/i, '');
    }
    return x.length >= 2 ? x : w;
  });
  return normParts.join(' ').trim();
}

export function normalizePredicateKey(raw: string): string {
  const cleaned = foldTurkish(cleanClause(raw))
    .replace(/\b(ise|olur|olabilir|oluyor|gerceklesir|demektir|anlamina gelir)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = cleaned.split(' ').filter(Boolean);
  if (tokens.length === 1 && tokens[0].length >= 6) {
    tokens[0] = tokens[0].replace(/(dir|tir|dur|tur)$/i, '');
  }
  return tokens.join(' ').trim();
}

/**
 * Normalizes negative Turkish verbal/nominal predicates to polarity=-1 + canonical positive predicate.
 */
/**
 * Exact concept matching for Turkish text. Unlike substring matching, "elma"
 * does not match "elmas"; inflected forms such as "elmanın" are normalized
 * through the existing Turkish stemmer before comparison.
 */
export function textMentionsConcept(rawText: string, concept: string): boolean {
  const wanted = tokenizeRaw(concept).map((token) => stemTurkish(token)).filter((token) => token.length >= 2);
  const actual = tokenizeRaw(rawText).map((token) => stemTurkish(token)).filter(Boolean);
  if (wanted.length === 0 || actual.length === 0 || wanted.length > actual.length) return false;

  for (let start = 0; start <= actual.length - wanted.length; start++) {
    if (wanted.every((token, offset) => actual[start + offset] === token)) return true;
  }
  return false;
}

function parseNegatedPredicate(rawClause: string): {isNegated: boolean; positiveText: string} {
  const f = foldTurkish(cleanClause(rawClause));
  if (/\b(degildir|degil|yoktur|yok|olmaz|etmez|yapmaz|calismaz|acilmaz|acilmiyor|calismiyor|yagmiyor|kesilmedi)\b/i.test(f)) {
    const cleaned = f
      .replace(/\b(degildir|degil|yoktur|yok|olmaz|etmez|yapmaz)\b/gi, '')
      .replace(/\b(calismaz|calismiyor)\b/gi, 'calis')
      .replace(/\b(acilmaz|acilmiyor)\b/gi, 'acil')
      .replace(/\b(yagmiyor|yagmaz|yagmadi)\b/gi, 'yag')
      .replace(/\b(kesilmedi|kesilmiyor)\b/gi, 'kesil')
      .replace(/\s+/g, ' ')
      .trim();
    return {isNegated: true, positiveText: cleaned || f};
  }
  // Verb stem negative: uçmuyor -> uc, uçmaz -> uc, almıyor -> al, yaşamaz -> yasa
  const verbalNegMatch = f.match(/^(.*)\b([a-z]{2,})(miyor|miyorlar|muyor|muyorlar|mıyor|maz|mez|madi|medi|amiyor|emiyor|amaz|emez)\b(.*)$/i);
  if (verbalNegMatch) {
    const prefix = verbalNegMatch[1].trim();
    const verbStem = verbalNegMatch[2];
    const suffix = verbalNegMatch[4].trim();
    const rebuilt = [prefix, stemTurkish(verbStem), suffix].filter(Boolean).join(' ').trim();
    return {isNegated: true, positiveText: rebuilt || f};
  }
  return {isNegated: false, positiveText: f};
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?;\n])\s+|\n+/)
    .map((s) => cleanClause(s))
    .filter((s) => s.length >= 2);
}

/**
 * 2. ALGILAMA MOTORU (Perception Engine v2):
 * Parses Turkish / logical / technical / quantitative statements into structured propositions,
 * universal/negative taxonomy, conditional/causal rules, disjunctives (A veya B), threshold rules,
 * named numeric values, entities, and knowledge gaps.
 */
export function perceiveInput(rawInput: string): AcraPerceptionResult {
  const input = rawInput.trim();
  const sentences = splitSentences(input);
  const propositions: AcraProposition[] = [];
  const rules: AcraRule[] = [];
  const gaps: AcraGap[] = [];
  const entitiesSet = new Set<string>();
  const namedValues: Array<{name: string; value: number; rawText: string}> = [];
  let seq = 1;

  // Numeric arithmetic detection (safe zero-eval recursive-descent parser with ×, ÷, ^, √)
  const numericMatches =
    input.match(/(?:√\s*\(?[0-9+\-*/^.,\s]+\)?|sqrt\s*\([0-9+\-*/^.,\s]+\)|(?<!\w)\(?\s*-?\d+(?:[.,]\d+)?(?:\s*[+\-*/×÷^]\s*\(?\s*-?\d+(?:[.,]\d+)?\)?)+\s*\)?)/gi) ||
    [];
  const numericExpressions: Array<{expr: string; value: number}> = [];
  for (const m of numericMatches.slice(0, 6)) {
    const val = evaluateMathExpression(m);
    if (val !== null) numericExpressions.push({expr: m.trim(), value: val});
  }

  // Extract question/goal
  const questionSentence = sentences.find((s) =>
    /\?|nedir|nelerdir|nasil|neden|nicin|kim|hangi|sonuc|cikar|olabilir|ne olur|ne ise yarar|fayda|yarar|zarar|mi$|mu$|mi\?|mu\?/i.test(foldTurkish(s)),
  );
  const goal = questionSentence || sentences[sentences.length - 1] || input.slice(0, 120);

  // Keep the subject of a definitional/exploratory question in working focus.
  // The question itself is intentionally not converted into a factual proposition.
  if (questionSentence) {
    const focusMatch = cleanClause(questionSentence).match(
      /^(.+?)\s+(?:nedir|nelerdir|ne demek(?:tir)?|kimdir|ne işe yarar|ne ise yarar|faydaları|faydalari|yararları|yararlari|zararları|zararlari|özellikleri|ozellikleri|nasıl çalışır|nasil calisir|nasıl oluşur|nasil olusur|nasıl yapılır|nasil yapilir|neden|niçin|nicin|niye|hangi)\b/i,
    );
    if (focusMatch?.[1]) {
      const focus = normalizeEntityKey(focusMatch[1]);
      if (focus.length >= 2 && !TURKISH_STOPWORDS.has(focus)) entitiesSet.add(focus);
    }
  }

  for (const sentence of sentences) {
    const lowerF = foldTurkish(sentence);
    const isAspectOrFactQuestion =
      /\b(nedir|nelerdir|ne demek|ne ise yarar|faydalari|yararlari|zararlari|ozellikleri|kimdir|nasil calisir|nasil olusur|nasil tuketilir)\b/i.test(
        lowerF,
      );
    const isQuestion =
      (rawInput.includes('?') && (sentence === questionSentence || isAspectOrFactQuestion)) ||
      (/^(peki|o halde|sonuc|neden|nicin|nasil|ne)\b/i.test(lowerF) && !/ise|bir .*|tum |hicbir |veya /i.test(lowerF));
    if (isQuestion && (isAspectOrFactQuestion || !/ise|bir .*dir|tum |hicbir /i.test(lowerF))) {
      continue;
    }

    // Pattern 0: Threshold Rule -> "Sıcaklık 100 üzerindeyse su kaynar" / "Hız 120'nin üstündeyse ceza kesilir" / "Puan 50 altındaysa kalır"
    const threshMatch = sentence.match(
      /^(?:eğer|eger\s+)?([a-zA-ZçğıöşüÇĞİÖŞÜ]+)\s+(-?\d+(?:[.,]\d+)?)\s*(?:'?[a-zçğıöşü]*\s*)?(?:derece(?:nin)?\s*)?(?:ve\s*)?(üzerinde|uzerinde|üstünde|ustunde|üstü|ustu|büyük|buyuk|fazla|altında|altinda|küçük|kucuk|az|aşarsa|asarsa|geçerse|gecerse|düşerse|duserse)[^\s,]*\s*(?:ise)?[,:\s]+(.+)$/i,
    );
    if (threshMatch) {
      const varKey = normalizeEntityKey(threshMatch[1]);
      const limitVal = Number(threshMatch[2].replace(',', '.'));
      const opWord = foldTurkish(threshMatch[3]);
      const op: '>' | '>=' | '<' | '<=' =
        /(alt|kucuk|az|duserse)/.test(opWord)
          ? '<'
          : /(ve uzerinde|en az)/.test(lowerF)
            ? '>='
            : '>';
      const consRaw = cleanClause(threshMatch[4]);
      const negInfo = parseNegatedPredicate(consRaw);
      const consKey = normalizePredicateKey(negInfo.positiveText);
      if (varKey && !Number.isNaN(limitVal) && consKey) {
        entitiesSet.add(varKey);
        entitiesSet.add(consKey);
        rules.push({
          id: makeAcraId('rule', seq++),
          kind: 'esik',
          antecedent: {subject: varKey, relation: op, object: String(limitVal), polarity: 1},
          consequent: {relation: 'occurs', object: consKey, polarity: negInfo.isNegated ? -1 : 1},
          threshold: {variable: varKey, op, limit: limitVal},
          rawText: sentence,
          source: 'girdi',
          supportCount: 1,
          confidence: 0.94,
          auditStatus: 'bekliyor',
        });
        continue;
      }
    }

    // Pattern A0: Exclusive Universal -> "Yalnızca/Sadece A'lar B'dir" ≡ "Tüm B'ler A'dır" (reverse direction!)
    const onlyMatch = sentence.match(
      /^(yalnızca|yalnizca|sadece)\s+([^\s,;]+(?:\s+[^\s,;]+)?)\s+(.+)$/i,
    );
    if (onlyMatch && !/ise\b|durumda\b/i.test(lowerF)) {
      const aKey = normalizeEntityKey(onlyMatch[2]);
      const negInfo = parseNegatedPredicate(onlyMatch[3]);
      const bKey = normalizeEntityKey(negInfo.positiveText);
      if (aKey && bKey) {
        entitiesSet.add(aKey);
        entitiesSet.add(bKey);
        rules.push({
          id: makeAcraId('rule', seq++),
          kind: 'taksonomi',
          antecedent: {relation: 'is_a', object: bKey, polarity: 1},
          consequent: {relation: 'has_property', object: aKey, polarity: negInfo.isNegated ? -1 : 1},
          rawText: sentence,
          source: 'girdi',
          supportCount: 1,
          confidence: 0.92,
          auditStatus: 'bekliyor',
        });
        continue;
      }
    }

    // Pattern A1: Particular Quantifier -> "Bazı/Kimi A'lar B'dir / değildir" (I / O proposition, NOT universal!)
    const someMatch = sentence.match(/^(bazı|bazi|kimi)\s+([^\s,;]+)\s+(.+)$/i);
    if (someMatch) {
      const subjKey = normalizeEntityKey(someMatch[2]);
      const negInfo = parseNegatedPredicate(someMatch[3]);
      const objKey = normalizeEntityKey(negInfo.positiveText);
      if (subjKey && objKey) {
        entitiesSet.add(subjKey);
        entitiesSet.add(objKey);
        propositions.push({
          id: makeAcraId('prop', seq++),
          subject: subjKey,
          relation: 'has_property',
          object: objKey,
          polarity: negInfo.isNegated ? -1 : 1,
          quantifier: 'bazi',
          rawText: sentence,
          source: 'girdi',
          evidenceIds: ['input-direct'],
          confidence: 0.9,
          auditStatus: 'bekliyor',
        });
        continue;
      }
    }

    // Pattern A: Universal positive or negative taxonomy -> "Tüm/Bütün/Her/Hiçbir X Y'dir / değildir"
    const univMatch = sentence.match(
      /^(tüm|tum|bütün|butun|her|hiçbir|hicbir)\s+([^\s,;]+(?:\s+[^\s,;]+)?)\s+(.+)$/i,
    );
    if (univMatch) {
      const qWord = foldTurkish(univMatch[1]);
      const antRaw = cleanClause(univMatch[2]);
      const consRaw = cleanClause(univMatch[3]);
      const universalNeg = qWord === 'hicbir';
      const negInfo = parseNegatedPredicate(consRaw);
      const neg = universalNeg ? !negInfo.isNegated : negInfo.isNegated;
      const antKey = normalizeEntityKey(antRaw);
      const consKey = normalizeEntityKey(negInfo.positiveText);
      if (antKey && consKey) {
        entitiesSet.add(antKey);
        entitiesSet.add(consKey);
        rules.push({
          id: makeAcraId('rule', seq++),
          kind: 'taksonomi',
          antecedent: {relation: 'is_a', object: antKey, polarity: 1},
          consequent: {relation: 'has_property', object: consKey, polarity: neg ? -1 : 1},
          rawText: sentence,
          source: 'girdi',
          supportCount: 1,
          confidence: 0.92,
          auditStatus: 'bekliyor',
        });
        continue;
      }
    }

    // Pattern B: Disjunctive rule -> "Ya A ya da B" / "A veya B" / "A ya da B"
    const disjMatch = sentence.match(/^(?:ya\s+)?(.+?)\s+(?:veya|ya da)\s+(.+)$/i);
    if (disjMatch && !/olursa|artarsa|ise\b/i.test(lowerF)) {
      const leftNeg = parseNegatedPredicate(disjMatch[1]);
      const rightNeg = parseNegatedPredicate(disjMatch[2]);
      const leftKey = normalizePredicateKey(leftNeg.positiveText);
      const rightKey = normalizePredicateKey(rightNeg.positiveText);
      if (leftKey.length >= 3 && rightKey.length >= 3) {
        entitiesSet.add(leftKey);
        entitiesSet.add(rightKey);
        rules.push({
          id: makeAcraId('rule', seq++),
          kind: 'secenek',
          antecedent: {relation: 'occurs', object: leftKey, polarity: leftNeg.isNegated ? -1 : 1},
          consequent: {relation: 'occurs', object: rightKey, polarity: rightNeg.isNegated ? -1 : 1},
          rawText: sentence,
          source: 'girdi',
          supportCount: 1,
          confidence: 0.9,
          auditStatus: 'bekliyor',
        });
        continue;
      }
    }

    // Pattern C: Conditional / Biconditional rule -> "Eğer A ise B" / "Ancak ve ancak A-ysa B" / "A olursa B"
    // Skip quantitative % word problems like "200 gram %30 ... karıştırılırsa yeni oran..."
    const isQuantitativeWordProblem = /%\s*\d/.test(sentence) && /(karistir|zam|indirim|fiyat|oran)/i.test(lowerF);
    const condMatch =
      !isQuantitativeWordProblem &&
      (sentence.match(/^(?:eğer|eger|ancak ve ancak)\s+(.+?)\s+ise[,:\s]+(.+)$/i) ||
        sentence.match(/^(.+?)\s+ise[,:\s]+(.+)$/i) ||
        sentence.match(
          /^(?:ancak ve ancak\s+)?(.+?\b[a-zA-ZçğıöşüÇĞİÖŞÜ]{2,}(?:arsa|erse|ırsa|irsa|ursa|ürse|mazsa|mezse|lıysa|liysa|luysa|lüysa|ysa|yse))[,:\s]+(.+)$/i,
        ));
    if (condMatch) {
      const rawAnte = /\bise[,:\s]+/i.test(sentence)
        ? cleanClause(condMatch[1])
        : cleanClause(condMatch[1].replace(/^(?:ancak ve ancak|yalnizca|sadece)\s+/i, '').replace(/(?:ysa|yse|sa|se)$/i, ''));
      const rawCons = cleanClause(condMatch[2]);
      const anteNeg = parseNegatedPredicate(rawAnte);
      const consNeg = parseNegatedPredicate(rawCons);
      const antKey = normalizePredicateKey(anteNeg.positiveText);
      const consKey = normalizePredicateKey(consNeg.positiveText);

      if (antKey.length >= 2 && consKey.length >= 2) {
        entitiesSet.add(antKey);
        entitiesSet.add(consKey);
        rules.push({
          id: makeAcraId('rule', seq++),
          kind: 'kosul',
          antecedent: {relation: 'occurs', object: antKey, polarity: anteNeg.isNegated ? -1 : 1},
          consequent: {relation: 'occurs', object: consKey, polarity: consNeg.isNegated ? -1 : 1},
          rawText: sentence,
          source: 'girdi',
          supportCount: 1,
          confidence: 0.89,
          auditStatus: 'bekliyor',
        });
        continue;
      }
    }

    // Pattern D: Causal statements -> "X Y'ye neden olur / yol açar" (SOV) or "X neden olur: Y"
    const causalMatchSov = sentence.match(
      /^(.+)\s+([^\s]+)\s+(?:neden olur|yol açar|yol acar|sebebiyet verir|tetikler)$/i,
    );
    const causalMatchSv = sentence.match(
      /^(.+?)\s+(?:neden olur|yol açar|yol acar|sebebiyet verir|sağlar|saglar|tetikler)[,:\s]+(.+)$/i,
    );
    const causalMatch = causalMatchSov || causalMatchSv;
    if (causalMatch && causalMatch[1] && causalMatch[2]) {
      const cause = normalizePredicateKey(causalMatch[1]);
      const rawEffect = causalMatch[2].replace(/'(?:ye|ya|e|a)$/i, '');
      const effect = normalizePredicateKey(rawEffect);
      if (cause && effect) {
        entitiesSet.add(cause);
        entitiesSet.add(effect);
        rules.push({
          id: makeAcraId('rule', seq++),
          kind: 'nedensellik',
          antecedent: {relation: 'occurs', object: cause, polarity: 1},
          consequent: {relation: 'occurs', object: effect, polarity: 1},
          rawText: sentence,
          source: 'girdi',
          supportCount: 1,
          confidence: 0.87,
          auditStatus: 'bekliyor',
        });
        continue;
      }
    }

    // Pattern E: Named numeric observations -> "Hız = 140" / "Sıcaklık 105 derece" / "Puan 45"
    const namedNumMatch = sentence.match(
      /^([a-zA-ZçğıöşüÇĞİÖŞÜ]+(?:\s+[a-zA-ZçğıöşüÇĞİÖŞÜ]+)?)\s*(?:=|değeri|degeri|:|\s)\s*(-?\d+(?:[.,]\d+)?)\s*(?:derece|km|km\/s|%|birim|puan|saat|tl|gb|mb)?$/i,
    );
    if (namedNumMatch) {
      const varName = normalizeEntityKey(namedNumMatch[1]);
      const val = Number(namedNumMatch[2].replace(',', '.'));
      if (varName && !Number.isNaN(val)) {
        namedValues.push({name: varName, value: val, rawText: sentence});
        entitiesSet.add(varName);
        propositions.push({
          id: makeAcraId('prop', seq++),
          subject: varName,
          relation: 'equals_value',
          object: String(val),
          polarity: 1,
          quantifier: 'tekil',
          rawText: sentence,
          source: 'girdi',
          evidenceIds: ['input-direct'],
          confidence: 0.96,
          auditStatus: 'bekliyor',
        });
        continue;
      }
    }

    // Split compound observational clauses on ", " or " ve " cleanly before atomic extraction
    const atomicSubClauses = /\s+ve\s+|,\s+/i.test(sentence)
      ? sentence.split(/\s+ve\s+|,\s+/i).map((c) => cleanClause(c)).filter((c) => c.length >= 3)
      : [sentence];

    for (const subClause of atomicSubClauses) {
      // Taxonomy / Classification -> "X bir Y'dir" / "X bir Y değildir"
      const isAMatch =
        subClause.match(/^(.+?)\s+bir\s+([^\s,;]+(?:\s+[^\s,;]+)?)$/i) ||
        subClause.match(/^(.+?)\s+([^\s,;]+)\s+(?:türüdür|turudur|sınıfıdır|sinifidir)$/i);
      if (isAMatch) {
        const subj = normalizeEntityKey(isAMatch[1]);
        const rawObj = cleanClause(isAMatch[2]);
        const negInfo = parseNegatedPredicate(rawObj);
        const obj = normalizeEntityKey(negInfo.positiveText);
        if (subj && obj) {
          entitiesSet.add(subj);
          entitiesSet.add(obj);
          propositions.push({
            id: makeAcraId('prop', seq++),
            subject: subj,
            relation: 'is_a',
            object: obj,
            polarity: negInfo.isNegated ? -1 : 1,
            quantifier: 'tekil',
            rawText: subClause,
            source: 'girdi',
            evidenceIds: ['input-direct'],
            confidence: 0.92,
            auditStatus: 'bekliyor',
          });
          continue;
        }
      }

      // Factual predicate -> "<Subject> <Predicate>" (handles Turkish negative verbs & adjectives too!)
      const words = tokenizeRaw(subClause);
      if (words.length >= 2) {
        const subj = normalizeEntityKey(words[0]);
        const predRaw = words.slice(1).join(' ');
        const negPred = parseNegatedPredicate(predRaw);
        const predKey = normalizePredicateKey(negPred.positiveText);
        entitiesSet.add(subj);
        if (predKey) {
          const predTokenCount = predKey.split(' ').filter(Boolean).length;
          propositions.push({
            id: makeAcraId('prop', seq++),
            subject: subj,
            relation: predTokenCount <= 1 ? 'has_property' : 'occurs_state',
            object: predKey,
            polarity: negPred.isNegated ? -1 : 1,
            quantifier: 'tekil',
            rawText: subClause,
            source: 'girdi',
            evidenceIds: ['input-direct'],
            confidence: 0.87,
            auditStatus: 'bekliyor',
          });
          const fullNeg = parseNegatedPredicate(subClause);
          const fullKey = normalizePredicateKey(fullNeg.positiveText);
          if (fullKey && fullKey !== predKey) {
            propositions.push({
              id: makeAcraId('prop', seq++),
              subject: 'durum',
              relation: 'occurs',
              object: fullKey,
              polarity: fullNeg.isNegated ? -1 : 1,
              quantifier: 'tekil',
              rawText: subClause,
              source: 'girdi',
              evidenceIds: ['input-direct'],
              confidence: 0.86,
              auditStatus: 'bekliyor',
            });
          }
        }
      } else if (words.length === 1) {
        const term = normalizeEntityKey(words[0]);
        entitiesSet.add(term);
        gaps.push({
          id: makeAcraId('gap', seq++),
          description: `"${words[0]}" tek başına verildi; yüklem, ilişki veya soru bağlamı eksik.`,
          targetConcept: term,
          severity: 'yuksek',
          resolved: false,
        });
      }
    }
  }

  // Domain detection
  const detectedDomains: string[] = [];
  const fAll = foldTurkish(input);
  if (/\b(dil bilgisi|dilbilgisi|hece|kok|ek|ozne|yuklem|unlu uyumu|ses olayi|fiilimsi|imla)\b/i.test(fAll)) {
    detectedDomains.push('dilbilgisi');
  }
  if (/\b(python|def |class |import |asal|fibonacci|algoritma|kod|graf|yigin|palindrom)\b/i.test(fAll)) {
    detectedDomains.push('python');
  }
  if (
    numericExpressions.length > 0 ||
    namedValues.length > 0 ||
    /\b(hesap|toplam|oran|oranti|ortalama|yuzde|sayi|esik|limit|kac|denklem|ebob|ekok|faktoriyel|kombinasyon|permutasyon|alan|cevre|hipotenus|hiz|yaslari|karistir|zam|indirim)\b/i.test(fAll) ||
    /[0-9xy]\s*[=+\-*\/×÷^]\s*[0-9xy(]/.test(input)
  ) {
    detectedDomains.push('matematik');
  }
  if (/\b(yavasladi|hata|ariza|risk|sistem|sunucu|bellek|disk|kesildi|sorun|cozum|strateji)\b/i.test(fAll)) {
    detectedDomains.push('sistem_strateji');
  }
  if (rules.length > 0 || propositions.length > 0) {
    detectedDomains.push('mantik_cikarim');
  }
  if (detectedDomains.length === 0) detectedDomains.push('kavramsal_anlam');

  // Intent classification
  let intent: AcraPerceptionResult['intent'] = 'genel_analiz';
  if (detectedDomains.includes('python')) intent = 'kod_muhendisligi';
  else if (detectedDomains.includes('dilbilgisi')) intent = 'dilbilgisi';
  else if (/\b(neden|nicin|olabilir|sebebi|nasil olus|kaynaklan)\b/i.test(fAll)) intent = 'neden_aciklama';
  else if (/\b(dogrula|celiski|yanlis mi|dogru mu|kanitla|tutarli mi)\b/i.test(fAll)) intent = 'dogrulama';
  else if (rules.length > 0 || /\b(o halde|sonuc|cikar|ne olur|nasildir)\b/i.test(fAll)) {
    intent = 'cikarim_sorgusu';
  }

  // Missing gap check: non-chaining rules without any matching observation
  if (rules.length === 1 && propositions.length === 0 && namedValues.length === 0) {
    gaps.push({
      id: makeAcraId('gap', seq++),
      description: 'Tekil kural tanımlandı ancak tetikleyici gözlem veya ikinci zincir kuralı henüz yok.',
      targetConcept: rules[0].antecedent.object,
      severity: 'orta',
      resolved: false,
    });
  }

  const cleanEntities = Array.from(entitiesSet)
    .filter((e) => e.length >= 2 && !TURKISH_STOPWORDS.has(e))
    .slice(0, 14);

  return {
    goal,
    intent,
    propositions,
    rules,
    entities: cleanEntities,
    gaps,
    numericExpressions,
    namedValues,
    detectedDomains,
  };
}
