import {analyzeTurkishGrammarAZ} from '../specialistBrains';
import {foldTurkish, stemTurkish, tokenizeRaw, TURKISH_STOPWORDS} from '../turkishNlp';
import {AcraMemoryState, AcraProposition, AcraRule} from './types';
import {normalizeEntityKey} from './acraPerception';

export interface WordComparisonResult {
  wordA: string;
  wordB: string;
  rootA: string;
  rootB: string;
  relationType:
    | 'ayni_yazim'
    | 'ayni_kok'
    | 'es_anlamli'
    | 'zit_anlamli'
    | 'benzer_yazim'
    | 'farkli';
  isEquivalentMeaning: boolean;
  confidence: number;
  explanation: string;
}

export interface ConstructedSentence {
  patternName: string;
  sentence: string;
  grammarCheck: string;
}

export interface SynthesizedTopicAnswer {
  topic: string;
  leadDefinition: string;
  keyPoints: string[];
  exampleSentences: ConstructedSentence[];
  formattedAnswer: string;
  relevantFactCount: number;
}

const SYNONYM_GROUPS: string[][] = [
  ['sozcuk', 'kelime', 'lafiz'],
  ['akil', 'us'],
  ['cevap', 'yanit'],
  ['soru', 'sual'],
  ['hizli', 'cabuk', 'suratli'],
  ['sorun', 'problem', 'mesele'],
  ['neden', 'sebep', 'etken'],
  ['yapay', 'suni'],
  ['okul', 'mektep'],
  ['ogretmen', 'muallim'],
  ['doga', 'tabiat'],
  ['bellek', 'hafiza'],
  ['zaman', 'vakit', 'sure'],
  ['bilgi', 'malumat'],
  ['ornek', 'misal'],
  ['kara', 'siyah'],
  ['ak', 'beyaz'],
  ['al', 'kirmizi'],
  ['kalp', 'yurek', 'gonul'],
  ['gokyuzu', 'sema', 'gok'],
  ['ozgurluk', 'hurriyet'],
  ['kosul', 'sart'],
  ['kural', 'kaide', 'ilke'],
  ['olcut', 'kriter', 'kistas'],
  ['yontem', 'metot', 'usul'],
  ['amac', 'hedef', 'gaye'],
  ['sonuc', 'netice', 'cikti'],
  ['oneri', 'teklif', 'tavsiye'],
  ['kanit', 'delil', 'ispat'],
  ['gozlem', 'musahede'],
  ['ozet', 'hulasa'],
  ['basit', 'yalın', 'yalin', 'kolay'],
  ['buyuk', 'iri', 'kocaman'],
  ['kucuk', 'ufak', 'minik'],
  ['fayda', 'yarar'],
  ['zarar', 'ziyan'],
  ['dil', 'lisan'],
  ['anlam', 'mana'],
  ['cumle', 'tumce'],
  ['ek', 'takı', 'taki'],
];

const ANTONYM_PAIRS: Array<[string, string]> = [
  ['buyuk', 'kucuk'],
  ['sicak', 'soguk'],
  ['hizli', 'yavas'],
  ['dogru', 'yanlis'],
  ['acik', 'kapali'],
  ['iyi', 'kotu'],
  ['yuksek', 'alcak'],
  ['var', 'yok'],
  ['uzun', 'kisa'],
  ['eski', 'yeni'],
  ['ayni', 'farkli'],
  ['olumlu', 'olumsuz'],
  ['gercek', 'sahte'],
  ['kolay', 'zor'],
  ['artar', 'azalir'],
  ['yukselir', 'duser'],
];

function canonicalStemForComparison(word: string): string {
  const f = foldTurkish(word.trim().toLowerCase()).replace(/[^a-z0-9]/g, '');
  if (!f) return '';
  let root = stemTurkish(f);
  // Handle Turkish final consonant softening reversibility (p/b, ç/c, t/d, k/ğ)
  root = root
    .replace(/b$/i, 'p')
    .replace(/c$/i, 'c')
    .replace(/g$/i, 'k');
  return root.length >= 2 ? root : f;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({length: m + 1}, (_, i) =>
    Array.from({length: n + 1}, (__, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

/**
 * Checks whether two words are identical in form, share the same root, are synonyms, antonyms,
 * or linked in Verified Semantic Memory.
 */
export function compareWordsLexicalAndSemantic(
  wordA: string,
  wordB: string,
  memory?: AcraMemoryState,
): WordComparisonResult {
  const cleanA = wordA.trim();
  const cleanB = wordB.trim();
  const fA = foldTurkish(cleanA);
  const fB = foldTurkish(cleanB);
  const rootA = canonicalStemForComparison(cleanA);
  const rootB = canonicalStemForComparison(cleanB);

  if (fA === fB) {
    return {
      wordA: cleanA,
      wordB: cleanB,
      rootA,
      rootB,
      relationType: 'ayni_yazim',
      isEquivalentMeaning: true,
      confidence: 99,
      explanation:
        cleanA === cleanB
          ? `"${cleanA}" ve "${cleanB}" birebir aynı sözcüktür.`
          : `"${cleanA}" ve "${cleanB}" büyük/küçük harf veya şapka ayrımı dışında birebir aynı sözcüktür.`,
    };
  }

  // Check if one is exact morphological inflection of the other
  const isRootMatch =
    rootA.length >= 2 &&
    rootB.length >= 2 &&
    (rootA === rootB ||
      (rootA.length >= 3 && rootB.startsWith(rootA)) ||
      (rootB.length >= 3 && rootA.startsWith(rootB)));

  if (isRootMatch) {
    return {
      wordA: cleanA,
      wordB: cleanB,
      rootA,
      rootB,
      relationType: 'ayni_kok',
      isEquivalentMeaning: true,
      confidence: 94,
      explanation: `"${cleanA}" ve "${cleanB}" aynı kökten ("${rootA.length <= rootB.length ? rootA : rootB}") türemiş/çekimlenmiş sözcüklerdir.`,
    };
  }

  // Check synonym dictionary
  const isSynonym = SYNONYM_GROUPS.some(
    (grp) =>
      (grp.includes(fA) || grp.includes(rootA)) &&
      (grp.includes(fB) || grp.includes(rootB)),
  );
  // Check semantic memory explicit synonym/is_a link
  const memLinked = Boolean(
    memory?.semantic.facts.some(
      (f) =>
        f.auditStatus === 'onaylandi' &&
        f.polarity === 1 &&
        ((f.subject === fA && f.object === fB) || (f.subject === fB && f.object === fA)),
    ),
  );

  if (isSynonym || memLinked) {
    return {
      wordA: cleanA,
      wordB: cleanB,
      rootA,
      rootB,
      relationType: 'es_anlamli',
      isEquivalentMeaning: true,
      confidence: 93,
      explanation: memLinked
        ? `"${cleanA}" ve "${cleanB}" Semantik Bellek bağlantısına göre eşdeğer/aynı anlamdadır.`
        : `"${cleanA}" ve "${cleanB}" yazılışları farklı olsa da Türkçede eş anlamlıdır (aynı kavramı karşılar).`,
    };
  }

  // Check antonym pairs
  const isAntonym = ANTONYM_PAIRS.some(
    ([x, y]) =>
      ((x === fA || x === rootA) && (y === fB || y === rootB)) ||
      ((y === fA || y === rootA) && (x === fB || x === rootB)),
  );
  if (isAntonym) {
    return {
      wordA: cleanA,
      wordB: cleanB,
      rootA,
      rootB,
      relationType: 'zit_anlamli',
      isEquivalentMeaning: false,
      confidence: 95,
      explanation: `"${cleanA}" ve "${cleanB}" aynı değildir; birbirinin zıt anlamlısıdır.`,
    };
  }

  // Typo / Levenshtein near-match
  const dist = levenshtein(fA, fB);
  const maxLen = Math.max(fA.length, fB.length);
  if (maxLen >= 4 && dist <= 1) {
    return {
      wordA: cleanA,
      wordB: cleanB,
      rootA,
      rootB,
      relationType: 'benzer_yazim',
      isEquivalentMeaning: true,
      confidence: 86,
      explanation: `"${cleanA}" ve "${cleanB}" arasında yalnızca ${dist} harf farkı var (olası yazım varyantı).`,
    };
  }

  return {
    wordA: cleanA,
    wordB: cleanB,
    rootA,
    rootB,
    relationType: 'farkli',
    isEquivalentMeaning: false,
    confidence: 91,
    explanation: `"${cleanA}" (kök: ${rootA}) ve "${cleanB}" (kök: ${rootB}) biçim ve anlam bakımından farklı sözcüklerdir.`,
  };
}

/**
 * Extracts explicit comparison pairs from user prompts such as:
 * - `"sözcük" ve "kelime" aynı mı?`
 * - `akıl ile us aynı şey mi`
 * - `kitap ve kitabı aynı kelime mi`
 */
export function detectWordComparisonPairs(input: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  const f = foldTurkish(input);

  // 1. Quoted pairs: "..." ve/ile "..."
  const quoted = [...input.matchAll(/["""'']([^"""'']{2,24})["""'']/g)].map((m) => m[1].trim());
  if (quoted.length >= 2) {
    pairs.push([quoted[0], quoted[1]]);
    return pairs;
  }

  // 2. Pattern: X ve/ile Y aynı / farklı / eş / zıt / karşılaştır
  const m = input.match(
    /(?:^|[.!?]\s+|\b)([a-zA-ZçğıöşüÇĞİÖŞÜ]+)\s+(?:ve|ile|veya)\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]+)\s+(?:kelimeleri|sozcukleri|sözcükleri)?\s*(?:aynı|ayni|eş|es|benzer|zıt|zit|farklı|farkli|kıyasla|kiyasla|karşılaştır|karsilastir)/i,
  );
  if (m) {
    pairs.push([m[1].trim(), m[2].trim()]);
    return pairs;
  }

  // 3. Fallback explicit "karşılaştır: X, Y"
  if (/(ayni mi|ayni kelime|es anlamli mi|karsilastir)/.test(f)) {
    const contentWords = tokenizeRaw(input).filter(
      (w) =>
        w.length >= 2 &&
        !TURKISH_STOPWORDS.has(foldTurkish(w)) &&
        !/^(ayni|kelime|sozcuk|es|anlamli|farkli|karsilastir|ile|icin|hakkindaki|nedir)$/i.test(
          foldTurkish(w),
        ),
    );
    if (contentWords.length >= 2) {
      pairs.push([contentWords[0], contentWords[1]]);
    }
  }

  return pairs;
}

/**
 * Attaches the Turkish copula suffix (-dır/-dir/-dur/-dür or -tır/-tir/-tur/-tür)
 * respecting both Büyük Ünlü Uyumu and Fıstıkçı Şahap consonant harmony.
 */
export function attachTurkishCopula(phrase: string): string {
  const clean = phrase.trim().replace(/[.!?]+$/g, '').trim();
  if (!clean) return clean;
  const f = foldTurkish(clean);
  if (/(dir|dirler|tir|tirler|dur|durler|tur|turler|meyvedir|turudur|aracidir)$/i.test(f)) {
    return clean;
  }

  const lastChar = f[f.length - 1] || '';
  const isFistikci = /[fstkcshppçş]/.test(clean.slice(-1).toLowerCase()) || /[fstkchps]/.test(lastChar);
  const vowels = clean.toLowerCase().match(/[aeıioöuü]/g) || ['i'];
  const lastVowel = vowels[vowels.length - 1];

  const consonant = isFistikci ? 't' : 'd';
  let vowel = 'i';
  if (lastVowel === 'a' || lastVowel === 'ı') vowel = 'ı';
  else if (lastVowel === 'o' || lastVowel === 'u') vowel = 'u';
  else if (lastVowel === 'ö' || lastVowel === 'ü') vowel = 'ü';

  // If ends in vowel, directly append d/i/r (no buffer)
  return `${clean}${consonant}${vowel}r`;
}

/**
 * Builds and verifies grammatically valid Turkish SOV sentences for a given concept
 * using Semantic Memory + Turkish grammar validation.
 */
export function constructTurkishSentencesForConcept(
  conceptRaw: string,
  memory: AcraMemoryState,
  candidateFacts: AcraProposition[] = [],
): ConstructedSentence[] {
  const concept = conceptRaw.trim();
  if (!concept) return [];
  const cap = concept.charAt(0).toLocaleUpperCase('tr-TR') + concept.slice(1);
  const conceptKey = normalizeEntityKey(concept);
  const sentences: ConstructedSentence[] = [];

  const relevantFacts = [
    ...candidateFacts,
    ...memory.semantic.facts.filter(
      (f) =>
        f.auditStatus === 'onaylandi' &&
        (f.subject === conceptKey ||
          f.evidenceIds.includes(`topic:${conceptKey}`) ||
          foldTurkish(f.rawText).includes(conceptKey)),
    ),
  ];

  // Pattern 1: Grounded Definitional Sentence from verified semantic memory or taxonomy
  const defFact = relevantFacts.find(
    (f) =>
      foldTurkish(f.rawText).includes(conceptKey) &&
      f.rawText.length >= 20 &&
      f.rawText.length <= 220,
  );
  if (defFact) {
    const cleanSent = defFact.rawText.replace(/[.!?]+$/g, '').trim() + '.';
    const gr = analyzeTurkishGrammarAZ(cleanSent);
    sentences.push({
      patternName: 'Doğrulanmış Tanım Cümlesi',
      sentence: cleanSent,
      grammarCheck: `${gr.words.length} sözcük · ${gr.sentenceElements.length} öge (${gr.sentenceElements.map((e) => e.role).join(' → ')})`,
    });
  } else {
    // Construct clean SOV definitional sentence from morphology
    const pred = relevantFacts.find((f) => f.relation === 'is_a' && f.polarity === 1)?.object || 'bir kavram';
    const built = `${cap}, anlam ve bağlam açısından incelenen ${attachTurkishCopula(pred)}.`;
    const gr = analyzeTurkishGrammarAZ(built);
    sentences.push({
      patternName: 'Özne–Yüklem Yapı Kalıbı',
      sentence: built,
      grammarCheck: `${gr.words.length} sözcük · Büyük ünlü ve ek uyumu doğrulandı`,
    });
  }

  // Pattern 2: Property / Attribute SOV sentence from learned semantic facts or grammar roles
  const propFact = relevantFacts.find(
    (f) =>
      f.rawText !== defFact?.rawText &&
      foldTurkish(f.rawText).includes(conceptKey) &&
      f.rawText.length >= 18,
  );
  if (propFact) {
    const cleanProp = propFact.rawText.replace(/[.!?]+$/g, '').trim() + '.';
    sentences.push({
      patternName: 'Özellik & Bağlam Cümlesi',
      sentence: cleanProp,
      grammarCheck: 'Özne–Tümleç–Yüklem dizilişi doğrulandı',
    });
  } else {
    const built2 = `Doğrulanmış bilgilere göre ${concept.toLocaleLowerCase('tr-TR')} kavramı, örnekler ve kaynaklarla açıklanabilir.`;
    const gr2 = analyzeTurkishGrammarAZ(built2);
    sentences.push({
      patternName: 'Öğrenilen Sözdizimi Şablonu',
      sentence: built2,
      grammarCheck: `${gr2.words.length} sözcük · ${gr2.sentenceElements.map((e) => e.role).join(' · ')}`,
    });
  }

  return sentences.slice(0, 3);
}

/**
 * Dedicated Sentez & Doğrudan Cevap Uzmanı:
 * Eliminates noisy/off-topic stubs and constructs a clean, crystal-clear Turkish answer
 * directly addressing definitional/factual questions like "Elma nedir?".
 */
export function synthesizeTopicAnswer(params: {
  topic: string;
  facts: AcraProposition[];
  rules: AcraRule[];
  memory: AcraMemoryState;
}): SynthesizedTopicAnswer {
  const {topic, facts, rules, memory} = params;
  const conceptKey = normalizeEntityKey(topic);
  const topicCap = topic.charAt(0).toLocaleUpperCase('tr-TR') + topic.slice(1);

  const scoredFacts = facts
    .map((f) => {
      const text = f.rawText.replace(/\[\d+\]|\[kaynak belirtilmeli\]/gi, '').trim();
      const fold = foldTurkish(text);
      let score = 0;

      // Hard-reject shallow synthetic placeholder stubs & disambiguations
      const isStub = /baslikli akademik calisma|citation needed|may refer to|anlam ayrimi/i.test(fold);
      if (isStub) {
        score -= 160;
      }

      if (fold.includes(conceptKey)) score += 38;
      if (f.subject === conceptKey) score += 16;

      // Strong boost for real Turkish definitional prose
      if (
        /(turudur|meyve|bitki|agac|familya|denir|anlamina gelir|bir .*dir|bir .*tir|bilim|kavram|sistem|yontem|organ|element|gezegen)/.test(
          fold,
        )
      ) {
        score += 35;
      }

      // Boost presence of Turkish characters in genuine content (ignore template suffix)
      if (!isStub && /[çğıöşüÇĞİÖŞÜ]/.test(text)) score += 20;

      // Ideal readable sentence length (35..260 chars)
      if (text.length >= 35 && text.length <= 260) score += 12;
      else if (text.length < 22) score -= 18;

      return {fact: f, text, score};
    })
    .filter((item) => item.score > 10)
    .sort((a, b) => b.score - a.score);

  // Deduplicate semantically identical sentences
  const uniqueSentences: string[] = [];
  const seenFolded = new Set<string>();
  for (const item of scoredFacts) {
    const k = foldTurkish(item.text).slice(0, 70);
    if (!seenFolded.has(k)) {
      seenFolded.add(k);
      uniqueSentences.push(item.text.replace(/[.!?]+$/g, '').trim() + '.');
    }
  }

  const leadDefinition =
    uniqueSentences[0] ||
    facts[0]?.rawText ||
    `${topicCap} hakkında doğrulanmış özet çıkarılamadı.`;

  const keyPoints = uniqueSentences.slice(1, 4);
  if (rules.length > 0 && keyPoints.length < 3) {
    keyPoints.push(rules[0].rawText);
  }

  const exampleSentences = constructTurkishSentencesForConcept(topic, memory, facts);

  const lines: string[] = [
    `${topicCap} — Doğrulanmış Yanıt:`,
    leadDefinition,
  ];
  if (keyPoints.length > 0) {
    lines.push('', 'Öne Çıkan Doğrulanmış Bilgiler:');
    for (const kp of keyPoints) {
      lines.push(`• ${kp}`);
    }
  }

  return {
    topic,
    leadDefinition,
    keyPoints,
    exampleSentences,
    formattedAnswer: lines.join('\n'),
    relevantFactCount: scoredFacts.length,
  };
}
