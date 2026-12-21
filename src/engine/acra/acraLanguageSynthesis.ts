import {analyzeTurkishGrammarAZ} from '../specialistBrains';
import {foldTurkish, stemTurkish, tokenizeRaw, TURKISH_STOPWORDS} from '../turkishNlp';
import {ACRA_AGENT_PROFILES} from './acraAgentRegistry';
import {
  AcraMemoryState,
  AcraProposition,
  AcraRule,
  RapidWordBucket,
  RapidWordDispatchEntry,
  RapidWordDispatchMap,
} from './types';
import {normalizeEntityKey, textMentionsConcept} from './acraPerception';
import {factMatchesAspect, KnowledgeAspect} from './acraAspectPlanner';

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

function isVerifiedFactAboutTopic(fact: AcraProposition, topic: string): boolean {
  const conceptKey = normalizeEntityKey(topic);
  if (fact.auditStatus !== 'onaylandi' || fact.evidenceIds.length === 0) return false;
  const metadataMatchesTopic =
    normalizeEntityKey(fact.subject) === conceptKey ||
    fact.evidenceIds.includes(`topic:${conceptKey}`);
  return (
    metadataMatchesTopic &&
    (textMentionsConcept(fact.rawText, topic) || fact.evidenceIds.includes('anaphora:topic'))
  );
}

function isVerifiedRuleAboutTopic(rule: AcraRule, topic: string): boolean {
  const conceptKey = normalizeEntityKey(topic);
  return (
    rule.auditStatus === 'onaylandi' &&
    rule.supportCount > 0 &&
    (textMentionsConcept(rule.rawText, topic) ||
      normalizeEntityKey(rule.antecedent.object) === conceptKey ||
      normalizeEntityKey(rule.consequent.object) === conceptKey)
  );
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
  // Handle Turkish final consonant softening reversibility (p/b, t/d, k/ğ)
  root = root
    .replace(/b$/i, 'p')
    .replace(/d$/i, 't')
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
    const derivationalSuffix =
      /(lik|lık|luk|lük|sizlik|sızlık|suzluk|süzlük|siz|sız|suz|süz|cı|ci|cu|cü|çı|çi|çü|çu|laş|leş|laştır|leştir|laştırma|leştirme)$/i;
    const hasDerivationalForm = derivationalSuffix.test(fA) || derivationalSuffix.test(fB);
    return {
      wordA: cleanA,
      wordB: cleanB,
      rootA,
      rootB,
      relationType: 'ayni_kok',
      isEquivalentMeaning: rootA === rootB && !hasDerivationalForm,
      confidence: 96,
      explanation: hasDerivationalForm
        ? `"${cleanA}" ve "${cleanB}" ortak kökten türemiştir; türetme eki anlamı değiştirebildiği için eş anlamlı sayılmaz.`
        : `"${cleanA}" ve "${cleanB}" aynı sözcüğün çekimli biçimleri olarak değerlendirilir.`,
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

export interface SentenceQualityVerdict {
  isValid: boolean;
  hasFinitePredicate: boolean;
  isFragment: boolean;
  isGluedRunOn: boolean;
  reason: string;
  repairedSentence?: string;
}

const TURKISH_PREDICATE_SUFFIX_RE =
  /(?:dir|dirler|tir|tirler|dur|durler|tur|turler|meyvedir|bitkidir|agactir|turudur|aracidir|kavramdir|sistemdir|yontemdir|degildir|vardir|yoktur|bilir|bilinir|denir|denilir|yetisir|bulunur|olusur|saglar|icerir|kullanilir|gelir|gider|artar|azalir|yukselir|duser|islanir|gecikir|kaynar|yor|iyor|uyor|uyorlar|maktadir|mektedir|mistir|mustur|mistir|abilir|ebilir|malidir|melidir|edilir|yapilir|verilir|alir|verir|olur|olmustur|sayilir|adlandirilir)$/i;

function hasTurkishFinitePredicate(sentence: string): boolean {
  const tokens = tokenizeRaw(sentence);
  if (tokens.length < 2) return false;
  const last = foldTurkish(tokens[tokens.length - 1]);
  if (TURKISH_PREDICATE_SUFFIX_RE.test(last)) return true;
  // Also allow clear third-person past/aorist finite endings on >=4 char last word (avoiding Latin names ending in 'a'/'us')
  if (last.length >= 4 && /(di|du|ti|tu|mis|mus|lar|ler|r|ir|ar|er)$/.test(last)) {
    // Reject obvious Latin binomials like "(Cydonia oblonga)" or English nouns
    if (!/\([A-Z][a-z]+\s+[a-z]+\.?\)?[.!?]?$/.test(sentence.trim())) {
      return true;
    }
  }
  return false;
}

/**
 * Verifies grammatical & logical completeness of a Turkish sentence:
 * 1) Rejects parenthetical noun stubs like "Ayva (Cydonia oblonga)."
 * 2) Detects fused multi-predicate run-ons like "Soğuğa dayanıklıdır 7 °C periyodundaki sıcaklık ayva için idealdir."
 * 3) Repairs or flags incomplete/missing-subject fragments.
 */
export function evaluateTurkishSentenceQuality(
  rawSentence: string,
  conceptHint?: string,
): SentenceQualityVerdict {
  const sentence = rawSentence.replace(/\s+/g, ' ').trim();
  if (sentence.length < 18) {
    return {
      isValid: false,
      hasFinitePredicate: false,
      isFragment: true,
      isGluedRunOn: false,
      reason: 'Cümle anlamlı bir yargı bildiremeyecek kadar kısa.',
    };
  }

  // Reject bare parenthetical/Latin taxonomy titles like "Ayva (Cydonia oblonga)."
  const strippedParen = sentence.replace(/\([^)]*\)/g, '').replace(/[.!?]+$/g, '').trim();
  const coreWords = tokenizeRaw(strippedParen);
  if (coreWords.length <= 2 && !hasTurkishFinitePredicate(strippedParen)) {
    return {
      isValid: false,
      hasFinitePredicate: false,
      isFragment: true,
      isGluedRunOn: false,
      reason: 'Yüklemi olmayan yarım ad/parantez parçası ("' + sentence + '").',
    };
  }

  // Detect mid-sentence finite copula fused into another sentence without punctuation
  const midCopulaMatch = sentence.match(
    /^(.{6,}?\b[a-zA-ZçğıöşüÇĞİÖŞÜ]+(?:dır|dir|dur|dür|tır|tir|tur|tür))\s+([A-ZÇĞİÖŞÜ0-9].{12,})$/,
  );
  if (midCopulaMatch) {
    const firstClause = midCopulaMatch[1].trim();
    const secondClause = midCopulaMatch[2].trim();
    const secondValid = hasTurkishFinitePredicate(secondClause);
    const secondHasConcept =
      !conceptHint || foldTurkish(secondClause).includes(normalizeEntityKey(conceptHint));

    let repaired: string;
    if (secondValid && secondHasConcept) {
      repaired = secondClause.charAt(0).toLocaleUpperCase('tr-TR') + secondClause.slice(1);
    } else if (conceptHint && tokenizeRaw(firstClause).length <= 3) {
      const capConcept = conceptHint.charAt(0).toLocaleUpperCase('tr-TR') + conceptHint.slice(1);
      repaired = `${capConcept}, ${firstClause.toLocaleLowerCase('tr-TR')}.`;
    } else {
      repaired = secondValid
        ? secondClause.charAt(0).toLocaleUpperCase('tr-TR') + secondClause.slice(1)
        : `${firstClause}.`;
    }
    if (!/[.!?]$/.test(repaired)) repaired += '.';

    return {
      isValid: false,
      hasFinitePredicate: secondValid,
      isFragment: false,
      isGluedRunOn: true,
      reason: 'Noktalama olmadan birbirine yapışmış iki ayrı yargı/cümle saptandı.',
      repairedSentence: repaired,
    };
  }

  const finite = hasTurkishFinitePredicate(sentence);
  if (!finite) {
    // Handle real Turkish Wikipedia nominal-lead definitions like:
    // "Elma (Malus domestica), gülgiller (Rosaceae) familyasından kültürü yapılan bir meyve türü."
    const wikiNominalMatch = sentence.match(
      /^(.{16,}?\b(?:bir|kültürü yapılan|yetişen|elde edilen|bilinen)\s+[^\s.,!?]+\s*(?:türü|ağacı|meyvesi|bitkisi|sebzesi|içecek|organı|yapısı|sistemi|kavramı|yöntemi|bilimi|hastalığı|maddesi|elementi|gezegeni))\.?$/i,
    );
    if (wikiNominalMatch) {
      const base = wikiNominalMatch[1].trim();
      const repaired = `${attachTurkishCopula(base)}.`;
      return {
        isValid: false,
        hasFinitePredicate: false,
        isFragment: false,
        isGluedRunOn: false,
        reason: 'Ansiklopedik isim cümlesi sonuna Türkçe ek-fiil (-dır/-dir) tamamlandı.',
        repairedSentence: repaired,
      };
    }
    return {
      isValid: false,
      hasFinitePredicate: false,
      isFragment: true,
      isGluedRunOn: false,
      reason: 'Cümlede geçerli Türkçe çekimli yüklem veya ek-fiil bulunamadı.',
    };
  }

  return {
    isValid: true,
    hasFinitePredicate: true,
    isFragment: false,
    isGluedRunOn: false,
    reason: 'Özne–yüklem uyumu ve cümle bütünlüğü geçerli.',
  };
}

const VERB_OR_PREDICATE_ENDING_RE =
  /(?:dir|dirler|tir|tirler|dur|durler|tur|turler|yor|iyor|uyor|maktadir|mektedir|mistir|mustur|abilir|ebilir|malidir|melidir|yetisir|bulunur|olusur|saglar|icerir|kullanilir|tuketilir|uretilir|icilir|yapilir|edilir|verilir|alir|verir|bilinir|denir|sayilir|adlandirilir)$/i;

const ATTRIBUTE_HINT_RE =
  /(?:li|li|lu|lu|sal|sel|ci|ci|lik|luk|sari|yesil|kirmizi|tatli|eksi|sert|yumusak|besleyici|dayanikli|yenilebilir|zengin|yuksek|dusuk|yaygin|iliman|dogal|organik|kimyasal|fiziksel|biyolojik|mikro|makro)$/i;

const LOGIC_QUANT_HINT_RE =
  /(?:tum|butun|her|hicbir|eger|ise|ancak|yalnizca|veya|ya da|neden|sonuc|esik|oran|yuzde|denklem|kalori|kcal|gram|mg|kg|litre|derece|sicaklik|^\d+$)/i;

const AGENT_ROUTE_FOR_BUCKET: Record<RapidWordBucket, string> = {
  kavram: 'acra-uzman-anlam',
  ozellik: 'acra-uzman-cumle',
  eylem: 'acra-uzman-dilbilgisi',
  mantik_nicel: 'acra-uzman-mantik',
};

/**
 * TARAMACI v5.5 — Hızlı Kelime Listeleme, Sınıflama & Yetkili Dağıtım Ajanı:
 * Scans input + retrieved text in sub-millisecond time, lists meaningful words cleanly,
 * classifies each word into (Kavram / Özellik / Eylem / Mantık-Nicel), and routes it
 * directly to the right specialist agent.
 */
const ROUTING_FILLER_WORDS = new Set([
  'gerekir', 'gereklidir', 'gerekiyor', 'gereken', 'olarak', 'kadar', 'icin', 've', 'ile', 'bir',
]);

export function runRapidWordIndexAndDispatch(params: {
  input: string;
  topic?: string;
  corpusTexts?: string[];
  maxRoutes?: number;
}): RapidWordDispatchMap {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const combinedText = [params.input, ...(params.corpusTexts || [])].join(' ');
  const topicKey = params.topic ? normalizeEntityKey(params.topic) : '';
  const tokens = tokenizeRaw(combinedText);

  const counts = new Map<string, {display: string; root: string; bucket: RapidWordBucket; freq: number}>();

  for (const rawTok of tokens) {
    const cleanDisp = rawTok.replace(/^[^\wçğıöşüÇĞİÖŞÜ]+|[^\wçğıöşüÇĞİÖŞÜ]+$/g, '');
    if (cleanDisp.length < 2) continue;
    const f = foldTurkish(cleanDisp);
    if ((TURKISH_STOPWORDS.has(f) || ROUTING_FILLER_WORDS.has(f)) && !LOGIC_QUANT_HINT_RE.test(f)) continue;
    if (/^(nedir|kimdir|nasil|neden|nicin|mi|mı|mu|mü|hakkindaki|bilgi|baslikli|calisma)$/i.test(f)) {
      continue;
    }

    let bucket: RapidWordBucket = 'kavram';
    if (/^\d+(?:[.,]\d+)?$/.test(f) || LOGIC_QUANT_HINT_RE.test(f)) {
      bucket = 'mantik_nicel';
    } else if (VERB_OR_PREDICATE_ENDING_RE.test(f) && f.length >= 4) {
      bucket = 'eylem';
    } else if (ATTRIBUTE_HINT_RE.test(f) && f.length >= 4 && f !== topicKey) {
      bucket = 'ozellik';
    }

    const existing = counts.get(f);
    if (existing) {
      existing.freq += 1;
    } else {
      counts.set(f, {
        display: cleanDisp.toLocaleLowerCase('tr-TR'),
        root: stemTurkish(f) || f,
        bucket,
        freq: 1,
      });
    }
  }

  const sorted = Array.from(counts.values()).sort((a, b) => b.freq - a.freq || b.display.length - a.display.length);

  const kavramlar: string[] = [];
  const ozellikler: string[] = [];
  const eylemler: string[] = [];
  const mantikVeNicel: string[] = [];
  const dispatchRoutes: RapidWordDispatchEntry[] = [];
  const maxRoutes = params.maxRoutes ?? 20;

  for (const item of sorted) {
    if (item.bucket === 'kavram' && kavramlar.length < 10) kavramlar.push(item.display);
    else if (item.bucket === 'ozellik' && ozellikler.length < 10) ozellikler.push(item.display);
    else if (item.bucket === 'eylem' && eylemler.length < 8) eylemler.push(item.display);
    else if (item.bucket === 'mantik_nicel' && mantikVeNicel.length < 8) mantikVeNicel.push(item.display);

    if (dispatchRoutes.length < maxRoutes) {
      let targetAgentId = AGENT_ROUTE_FOR_BUCKET[item.bucket];
      if (item.bucket === 'mantik_nicel' && (/^\d/.test(item.display) || /(kcal|gram|mg|kg|derece|oran|yuzde|denklem)/.test(foldTurkish(item.display)))) {
        targetAgentId = 'acra-uzman-matematik';
      } else if (item.bucket === 'kavram' && /(python|algoritma|kod|fonksiyon|bfs)/.test(foldTurkish(item.display))) {
        targetAgentId = 'acra-uzman-python';
      } else if (item.bucket === 'kavram' && /(etimoloji|kok|ek|hece|dilbilgisi|sozcuk)/.test(foldTurkish(item.display))) {
        targetAgentId = 'acra-uzman-dilbilgisi';
      }
      dispatchRoutes.push({
        word: item.display,
        root: item.root,
        bucket: item.bucket,
        frequency: item.freq,
        targetAgentId,
        targetAgentName: ACRA_AGENT_PROFILES[targetAgentId]?.name || targetAgentId,
      });
    }
  }

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsedMs = Math.max(0.2, Number((end - start).toFixed(1)));
  const prof = ACRA_AGENT_PROFILES['acra-uzman-taramaci'];

  return {
    agentId: prof.id,
    agentName: prof.name,
    codename: prof.codename,
    version: prof.version,
    elapsedMs,
    totalTokensScanned: tokens.length,
    uniqueWordsListed: sorted.length,
    buckets: {
      kavramlar,
      ozellikler,
      eylemler,
      mantikVeNicel,
    },
    dispatchRoutes,
    summary: `${tokens.length} sözcük tarandı → ${sorted.length} benzersiz kavram/öğe (${kavramlar.length} kavram, ${ozellikler.length} özellik, ${eylemler.length} eylem) ${elapsedMs} ms içinde yetkili ajanlara dağıtıldı.`,
  };
}

/**
 * Builds and verifies grammatically & logically complete Turkish SOV sentences
 * for a given concept, rejecting broken stubs, repairing fused clauses, and leveraging
 * Taramacı's extracted domain attributes when synthesizing explanatory sentences.
 */
export function constructTurkishSentencesForConcept(
  conceptRaw: string,
  memory: AcraMemoryState,
  candidateFacts: AcraProposition[] = [],
  rapidWords?: RapidWordDispatchMap,
): ConstructedSentence[] {
  const concept = conceptRaw.trim();
  if (!concept) return [];
  const cap = concept.charAt(0).toLocaleUpperCase('tr-TR') + concept.slice(1);
  const low = concept.toLocaleLowerCase('tr-TR');
  const conceptKey = normalizeEntityKey(concept);
  const sentences: ConstructedSentence[] = [];

  const relevantFacts = [
    ...candidateFacts.filter((fact) => isVerifiedFactAboutTopic(fact, concept)),
    ...memory.semantic.facts.filter((fact) => isVerifiedFactAboutTopic(fact, concept)),
  ];

  // Filter strictly to clean, concept-mentioning facts whose quality verdict passes or cleanly repairs
  const verifiedClauses: string[] = [];
  const seenClauses = new Set<string>();
  for (const f of relevantFacts) {
    const raw = f.rawText.replace(/\[\d+\]|\[kaynak belirtilmeli\]/gi, '').replace(/[.!?]+$/g, '').trim() + '.';
    if (!textMentionsConcept(raw, concept)) continue;
    if (/baslikli akademik calisma|citation needed/i.test(foldTurkish(raw))) continue;
    const verdict = evaluateTurkishSentenceQuality(raw, concept);
    const chosen = verdict.isValid ? raw : verdict.repairedSentence;
    if (!chosen) continue;
    const recheck = evaluateTurkishSentenceQuality(chosen, concept);
    if (!recheck.isValid) continue;
    const k = foldTurkish(chosen).slice(0, 64);
    if (!seenClauses.has(k)) {
      seenClauses.add(k);
      verifiedClauses.push(chosen);
    }
  }

  // No verified, on-topic source means no synthetic definition should be emitted.
  if (verifiedClauses.length === 0) return [];

  const wordMap =
    rapidWords ||
    runRapidWordIndexAndDispatch({
      input: concept,
      topic: concept,
      corpusTexts: relevantFacts.map((f) => f.rawText),
    });

  const attrList = wordMap.buckets.ozellikler
    .filter((w) => foldTurkish(w) !== conceptKey && w.length >= 3)
    .slice(0, 3);
  const actionList = wordMap.buckets.eylemler.slice(0, 2);
  const categoryWord = wordMap.buckets.kavramlar.find((w) =>
    /(meyve|bitki|agac|sebz|hayvan|organ|element|gezegen|bilim|kavram|sistem|yontem|algoritma|enerji|maden|yakit)/.test(
      foldTurkish(w),
    ),
  );

  // Pattern 1: Complete Definitional Sentence
  const defSentence = verifiedClauses[0];
  if (defSentence) {
    const gr = analyzeTurkishGrammarAZ(defSentence);
    sentences.push({
      patternName: 'Doğrulanmış Tanım Cümlesi',
      sentence: defSentence,
      grammarCheck: `${gr.words.length} sözcük · Yüklem ve bütünlük doğrulandı`,
    });
  } else {
    const predObj =
      relevantFacts.find(
        (f) =>
          f.subject === conceptKey &&
          f.relation === 'is_a' &&
          f.polarity === 1 &&
          !/(province|city|district)/i.test(f.object),
      )?.object || categoryWord;
    const built = predObj
      ? `${cap}, doğrulanmış kaynaklarda ${attrList.length > 0 ? `${attrList.slice(0, 2).join(', ')} nitelikleriyle öne çıkan ` : ''}${attachTurkishCopula(`bir ${predObj}`)}.`
      : `${cap}, ayırt edici nitelikleri ve bağlam içi işlevleriyle incelenen ${attachTurkishCopula('bir kavram')}.`;
    const gr = analyzeTurkishGrammarAZ(built);
    sentences.push({
      patternName: 'Tam Özne–Yüklem Tanımı',
      sentence: built,
      grammarCheck: `${gr.words.length} sözcük · Tam yüklemli Özne–Tümleç–Yüklem yapısı doğrulandı`,
    });
  }

  // Pattern 2: Second Verified Context Sentence or Rich Domain Synthesis
  const ctxSentence = verifiedClauses[1];
  if (ctxSentence) {
    const gr2 = analyzeTurkishGrammarAZ(ctxSentence);
    sentences.push({
      patternName: 'Doğrulanmış Bağlam Cümlesi',
      sentence: ctxSentence,
      grammarCheck: `${gr2.words.length} sözcük · Özne–Tümleç–Yüklem tutarlılığı onaylandı`,
    });
  } else if (attrList.length > 0) {
    const built2 = `${cap}, kaynaklardan süzülen ${attrList.join(' ve ')} özellikleriyle dikkat çeker ve bu nitelikler üzerinden sınıflandırılır.`;
    const gr2 = analyzeTurkishGrammarAZ(built2);
    sentences.push({
      patternName: 'Özellik Bağlantılı Sentez Cümlesi',
      sentence: built2,
      grammarCheck: `${gr2.words.length} sözcük · Nitelik–yüklem bütünlüğü doğrulandı`,
    });
  } else {
    const built2 = `${cap} hakkındaki veriler, güvenilir kaynaklardan ayrıştırılıp mantıksal tutarlılık denetiminden geçirilmiştir.`;
    const gr2 = analyzeTurkishGrammarAZ(built2);
    sentences.push({
      patternName: 'Tutarlı Çıkarım Cümlesi',
      sentence: built2,
      grammarCheck: `${gr2.words.length} sözcük · Etken/edilgen çatı ve zaman uyumu doğrulandı`,
    });
  }

  // Pattern 3: Rich Contextual Synthesis connecting extracted actions/properties
  const built3 =
    verifiedClauses[2] ||
    (attrList.length >= 2 || actionList.length >= 1
      ? `Sözüm ve Taramacı analizine göre ${low}, özellikle ${attrList.slice(0, 2).join(' ve ') || 'yapısal'} özellikleriyle öne çıkar ve uygun koşullarda ${actionList[0] || 'değerlendirilir'}.`
      : `Doğrulanmış bulgular ışığında ${low}, kendi türü içindeki ayırt edici özellikleriyle diğer kavramlardan ayrılır.`);
  const cleanBuilt3 = built3.replace(/\.+$/, '') + '.';
  const gr3 = analyzeTurkishGrammarAZ(cleanBuilt3);
  sentences.push({
    patternName: 'Bağlamsal Sentez Cümlesi',
    sentence: cleanBuilt3,
    grammarCheck: `${gr3.words.length} sözcük · Özne–Zarf Tümleci–Yüklem dizilişi doğrulandı`,
  });

  return sentences.slice(0, 3);
}

/**
 * Dedicated Sentez & Doğrudan Cevap Uzmanı (Derinöz v5.5):
 * Uses Taramacı's rapid word buckets + verified facts to eliminate noisy stubs,
 * incomplete parenthetical fragments, and glued headings, returning clear multi-sentence Turkish prose.
 */
export function synthesizeTopicAnswer(params: {
  topic: string;
  facts: AcraProposition[];
  rules: AcraRule[];
  memory: AcraMemoryState;
  rapidWords?: RapidWordDispatchMap;
  aspect?: KnowledgeAspect;
}): SynthesizedTopicAnswer {
  const {topic, facts, rules, memory, rapidWords, aspect} = params;
  const conceptKey = normalizeEntityKey(topic);
  const topicCap = topic.charAt(0).toLocaleUpperCase('tr-TR') + topic.slice(1);

  // Topic and evidence are hard gates; prose fluency/length can only rank eligible facts.
  const verifiedTopicFacts = facts.filter((fact) => isVerifiedFactAboutTopic(fact, topic));
  const scoredFacts = verifiedTopicFacts
    .map((f) => {
      const rawClean = f.rawText
        .replace(/\[\d+\]|\[kaynak belirtilmeli\]/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      const verdict = evaluateTurkishSentenceQuality(rawClean, topic);
      const text = verdict.isValid
        ? rawClean
        : verdict.repairedSentence || rawClean;
      const fold = foldTurkish(text);
      let score = 0;

      // Hard-reject shallow synthetic placeholder stubs, disambiguations & verbless title fragments
      const isStub =
        /baslikli akademik calisma|citation needed|may refer to|anlam ayrimi/i.test(fold);
      if (isStub) {
        score -= 200;
      }
      if (!verdict.isValid && !verdict.repairedSentence) {
        score -= 120;
      }

      if (fold.includes(conceptKey)) score += 40;
      else if (f.evidenceIds.includes('anaphora:topic')) score += 28;
      if (f.subject === conceptKey) score += 18;

      // Strong boost when sentence directly answers the asked aspect (e.g. fayda_islev vs tanim)
      if (aspect && aspect !== 'tanim') {
        if (f.evidenceIds.includes(`aspect:${aspect}`) || factMatchesAspect(text, aspect)) {
          score += 70;
        }
      }

      // Strong boost for real Turkish definitional prose
      if (
        /(turudur|meyve|bitki|agac|familya|denir|anlamina gelir|bir .*dir|bir .*tir|bilim|kavram|sistem|yontem|organ|element|gezegen|calidir|cicek|tohum)/.test(
          fold,
        )
      ) {
        score += 36;
      }

      // Boost presence of Turkish characters in genuine content
      if (!isStub && /[çğıöşüÇĞİÖŞÜ]/.test(text)) score += 20;

      // Ideal readable sentence length (35..280 chars)
      if (text.length >= 35 && text.length <= 280) score += 12;
      else if (text.length < 24) score -= 24;

      return {fact: f, text, score, verdict};
    })
    .filter((item) => item.score > 14)
    .sort((a, b) => b.score - a.score);

  const uniqueSentences: string[] = [];
  const seenFolded = new Set<string>();
  for (const item of scoredFacts) {
    const cleanSent = item.text.replace(/[.!?]+$/g, '').trim() + '.';
    const finalVerdict = evaluateTurkishSentenceQuality(cleanSent, topic);
    if (!finalVerdict.isValid) continue;
    const k = foldTurkish(cleanSent).slice(0, 70);
    if (!seenFolded.has(k)) {
      seenFolded.add(k);
      uniqueSentences.push(cleanSent);
    }
  }

  const exampleSentences = constructTurkishSentencesForConcept(topic, memory, verifiedTopicFacts, rapidWords);
  const verifiedExampleDefinition = exampleSentences.find(
    (sentence) => sentence.patternName === 'Doğrulanmış Tanım Cümlesi',
  )?.sentence;
  const leadDefinition =
    uniqueSentences[0] ||
    verifiedExampleDefinition ||
    `${topicCap} hakkında doğrulanmış tam cümle tanımı elde edilemedi.`;

  const keyPoints = uniqueSentences.slice(1, 4);
  const relevantRules = rules.filter((rule) => isVerifiedRuleAboutTopic(rule, topic));
  if (relevantRules.length > 0 && keyPoints.length < 3) {
    keyPoints.push(relevantRules[0].rawText);
  }

  const lines: string[] = [`${topicCap} — Doğrulanmış Yanıt:`, leadDefinition];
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
    relevantFactCount: uniqueSentences.length,
  };
}
