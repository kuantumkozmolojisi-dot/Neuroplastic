import {foldTurkish, stemTurkish, tokenizeRaw, TURKISH_STOPWORDS} from '../turkishNlp';
import {AcraMemoryState, AcraProposition, AcraRule} from './types';
import {normalizeEntityKey, textMentionsConcept} from './acraPerception';

export type KnowledgeAspect =
  | 'tanim'
  | 'fayda_islev'
  | 'nasil_calisir'
  | 'ozellik'
  | 'neden_sonuc'
  | 'kullanim'
  | 'zarar_risk'
  | 'tarihce_koken'
  | 'sayisal_veri';

export interface AspectAnalysisResult {
  topic: string;
  conceptKey: string;
  aspect: KnowledgeAspect;
  aspectLabel: string;
  isExploratoryQuestion: boolean;
  hasTopicInMemory: boolean;
  hasAspectCoverageInMemory: boolean;
  matchingTopicFacts: AcraProposition[];
  matchingAspectFacts: AcraProposition[];
  suggestedSearchQueries: string[];
  honestGapMessage?: string;
  summary: string;
}

const ASPECT_LABELS: Record<KnowledgeAspect, string> = {
  tanim: 'tanım ve kimlik',
  fayda_islev: 'faydaları ve işlevi',
  nasil_calisir: 'çalışma / oluşum mekanizması',
  ozellik: 'özellikleri ve bileşimi',
  neden_sonuc: 'nedensellik ve gerekçesi',
  kullanim: 'kullanım ve tüketim biçimi',
  zarar_risk: 'zararları ve riskleri',
  tarihce_koken: 'tarihçesi ve kökeni',
  sayisal_veri: 'sayısal ve besin değerleri',
};

const ASPECT_EVIDENCE_PATTERNS: Record<KnowledgeAspect, RegExp> = {
  tanim: /(bir .*dir|turudur|denir|denilir|meyve|bitki|agac|hayvan|organ|element|gezegen|kavram|sistem|yontem|bilim|familya|cins|sebze|arac)/,
  fayda_islev:
    /(fayda|yarar|ise yarar|katki|destek|korur|guclendir|bagisiklik|sindir|kalp|kolesterol|vitamin|mineral|lif|antioksidan|saglik|iyilestir|onler|dusurur|yardimci|enerji verir|besleyici|etki|tedavi|kullanilir|gorevi|islev)/,
  nasil_calisir:
    /(calisir|olusur|gerceklesir|surec|asama|mekanizma|sayesinde|ile uret|donustur|tepkime|dongu|isik|oksijen|fotosentez|solunum)/,
  ozellik:
    /(ozellik|renk|tat|koku|yapi|sert|yumusak|eksi|tatli|sari|yesil|kirmizi|boyut|agirlik|sicaklik|sogug|dayanikli|yetisir|icinde|icerir|zengin|yuksek|dusuk|kaynak)/,
  neden_sonuc:
    /(neden|sebebi|cunku|dolayi|yol acar|sonucunda|kaynaklan|etkiler|iliski)/,
  kullanim:
    /(tuket|yenir|pisir|recel|komposto|marmelat|suyu|kurut|sakla|kullanim|kullanilir|uygulanir|yapilir|hazirlanir|icilir|servis)/,
  zarar_risk:
    /(zarar|risk|yan etki|alerji|toksik|zehirli|asiri|tehlike|dikkat|kacin|sakinca|sorun|hastalik)/,
  tarihce_koken:
    /(tarih|koken|anavatan|ilk kez|yuzyil|milattan|eski|ortaya cik|yayil|anadolu|antik|osmanli)/,
  sayisal_veri:
    /(\d+\s*(?:kcal|kalori|gram|gr|mg|kg|%|yuzde|derece|yil|metre|km|litre))/,
};

const ASPECT_QUERY_SUFFIX: Record<KnowledgeAspect, string> = {
  tanim: 'tanımı ve özellikleri',
  fayda_islev: 'faydaları',
  nasil_calisir: 'nasıl çalışır',
  ozellik: 'özellikleri',
  neden_sonuc: 'nedenleri',
  kullanim: 'kullanımı',
  zarar_risk: 'zararları',
  tarihce_koken: 'tarihçesi kökeni',
  sayisal_veri: 'besin değeri',
};

/**
 * Strips Turkish genitive/possessive suffixes from the topic head inside questions like:
 *  "Elmanın faydaları nelerdir?" -> "Elma"
 *  "Ayvanın özellikleri ne?" -> "Ayva"
 *  "Zeytinyağı ne işe yarar?" -> "Zeytinyağı"
 */
function cleanTurkishTopicSurface(raw: string): string {
  const cleaned = raw.trim().replace(/[?!.,;:"']+$/g, '').replace(/^(?:bana|lutfen|acaba|peki)\s+/i, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return cleaned;
  const lastIdx = words.length - 1;
  const w = words[lastIdx];
  const f = foldTurkish(w);
  // Only strip genitive suffix if the word clearly ends in genitive (-nın/-nin/-nun/-nün/-ın/-in/-un/-ün)
  if (w.length >= 5 && /(?:nın|nin|nun|nün|ın|in|un|ün)$/i.test(w)) {
    const stripped = w.replace(/(?:nın|nin|nun|nün|ın|in|un|ün)$/i, '');
    if (stripped.length >= 3 && !TURKISH_STOPWORDS.has(foldTurkish(stripped))) {
      // Fix soft consonant: "ayvan" shouldn't trigger; "elmanın" -> "elma", "ağacın" -> "ağaç"
      words[lastIdx] = stripped
        .replace(/ğ$/i, 'k')
        .replace(/c$/i, 'ç')
        .replace(/d$/i, 't')
        .replace(/b$/i, 'p');
      if (f === 'suyun') words[lastIdx] = 'su';
    }
  }
  return words.join(' ').trim();
}

export function classifyQuestionAspectAndTopic(rawInput: string): {
  topic: string;
  conceptKey: string;
  aspect: KnowledgeAspect;
  isExploratoryQuestion: boolean;
} {
  const cleaned = rawInput.trim().replace(/[?!.]+$/g, '').trim();
  const f = foldTurkish(cleaned);

  // Order matters: check specific facets BEFORE generic "nedir"
  const aspectPatterns: Array<{aspect: KnowledgeAspect; re: RegExp}> = [
    {
      aspect: 'fayda_islev',
      re: /^(.+?)\s+(?:ne işe yarar|ne ise yarar|faydaları|faydalari|yararları|yararlari|faydası|faydasi|ne faydası|ne faydasi|işlevi|islevi|görevi|gorevi|sağlığa etkisi|sagliga etkisi|faydalı mı|faydali mi)(?:\s+(?:nelerdir|neler|nedir|ne|var mı|var mi))?$/i,
    },
    {
      aspect: 'zarar_risk',
      re: /^(.+?)\s+(?:zararları|zararlari|zararı|zarari|riskleri|yan etkileri|tehlikesi|sakıncaları|sakincalari)(?:\s+(?:nelerdir|neler|nedir|ne))?$/i,
    },
    {
      aspect: 'kullanim',
      re: /^(.+?)\s+(?:nasıl tüketilir|nasil tuketilir|nasıl kullanılır|nasil kullanilir|nerede kullanılır|nerede kullanilir|nasıl yenir|nasil yenir|nasıl yapılır|nasil yapilir)(?:\s+.*)?$/i,
    },
    {
      aspect: 'ozellik',
      re: /^(.+?)\s+(?:özellikleri|ozellikleri|özelliği|ozelligi|nitelikleri|içeriği|icerigi|ne içerir|ne icerir|nerede yetişir|nerede yetisir)(?:\s+(?:nelerdir|neler|nedir|ne))?$/i,
    },
    {
      aspect: 'sayisal_veri',
      re: /^(.+?)\s+(?:besin değeri|besin degeri|kalorisi|kaç kalori|kac kalori|vitamin değeri|değeri)(?:\s+(?:nedir|nelerdir|kac|kaç))?$/i,
    },
    {
      aspect: 'tarihce_koken',
      re: /^(.+?)\s+(?:tarihçesi|tarihcesi|kökeni|kokeni|anavatanı|anavatani|nereden gelir|ilk nerede)(?:\s+(?:nedir|nelerdir))?$/i,
    },
    {
      aspect: 'nasil_calisir',
      re: /^(.+?)\s+(?:nasıl çalışır|nasil calisir|nasıl oluşur|nasil olusur|nasıl gerçekleşir|nasil gerceklesir|nasıl büyür|nasil buyur)(?:\s+.*)?$/i,
    },
    {
      aspect: 'neden_sonuc',
      re: /^(.+?)\s+(?:neden olur|neden uçar|neden ucar|neden oluşur|neden olusur|niçin|nicin|sebebi nedir)$/i,
    },
    {
      aspect: 'tanim',
      re: /^(.+?)\s+(?:nedir|ne demek|ne demektir|kimdir|hakkında bilgi ver|hakkinda bilgi ver|hakkında|hakkinda|tanımla|tanimla)$/i,
    },
  ];

  for (const {aspect, re} of aspectPatterns) {
    const m = cleaned.match(re);
    if (m && m[1].trim().length >= 2) {
      const topic = cleanTurkishTopicSurface(m[1]);
      return {
        topic,
        conceptKey: normalizeEntityKey(topic),
        aspect,
        isExploratoryQuestion: true,
      };
    }
  }

  // Generic aspect-hinted question (e.g. "Elma vitaminleri ve faydaları nelerdir?")
  let inferredAspect: KnowledgeAspect = 'tanim';
  if (/(fayda|yarar|ise yarar|islev|gorev)/.test(f)) inferredAspect = 'fayda_islev';
  else if (/(zarar|yan etki|risk)/.test(f)) inferredAspect = 'zarar_risk';
  else if (/(nasil calis|nasil olus)/.test(f)) inferredAspect = 'nasil_calisir';
  else if (/(ozellik|icerik|vitamin)/.test(f)) inferredAspect = 'ozellik';
  else if (/(tarihce|koken|anavatan)/.test(f)) inferredAspect = 'tarihce_koken';
  else if (/(tuket|kullanil)/.test(f)) inferredAspect = 'kullanim';

  const words = tokenizeRaw(cleaned).filter((w) => !TURKISH_STOPWORDS.has(foldTurkish(w)));
  const isSingleBareTerm = words.length === 1 && !/\d/.test(words[0]);
  const isAnalytical = /\b(kac|hesapla|kodu yaz|python|dil bilgisi|analiz et|denklem|ebob|ekok|olasilik|kombinasyon|permutasyon|sirala|dogrucu|yalanci|totoloji|gecerli mi|esdeger mi)\b/i.test(
    f,
  );
  const isQuestionOnly =
    rawInput.includes('?') &&
    !isAnalytical &&
    !/\b(tum|butun|her|hicbir|ise|olursa|artarsa|veya|bazi|yalnizca)\b/i.test(f) &&
    !/[=+\-*/^<>]|(\|-|⊢|⊨)/.test(rawInput);

  const topic = cleanTurkishTopicSurface(words.slice(0, 3).join(' ') || cleaned);
  return {
    topic,
    conceptKey: normalizeEntityKey(topic),
    aspect: inferredAspect,
    isExploratoryQuestion: isSingleBareTerm || isQuestionOnly,
  };
}

export function factMatchesAspect(factText: string, aspect: KnowledgeAspect): boolean {
  const f = foldTurkish(factText);
  return ASPECT_EVIDENCE_PATTERNS[aspect].test(f);
}

/**
 * SORGULAYICI v1.0 — Aspect-Aware Knowledge Gap Analyzer & Research Planner.
 * Prevents the classic failure where knowing "Elma bir meyvedir" (definition)
 * caused the system to falsely claim it knows "Elma ne işe yarar?" (benefit/function)!
 */
export function analyzeKnowledgeAspectGap(
  rawInput: string,
  memory: AcraMemoryState,
): AspectAnalysisResult {
  const {topic, conceptKey, aspect, isExploratoryQuestion} = classifyQuestionAspectAndTopic(rawInput);
  const topicTag = `topic:${conceptKey}`;
  const aspectTag = `aspect:${aspect}`;
  const aspectLabel = ASPECT_LABELS[aspect];

  const matchingTopicFacts = memory.semantic.facts.filter(
    (f) =>
      f.auditStatus === 'onaylandi' &&
      (normalizeEntityKey(f.subject) === conceptKey ||
        f.evidenceIds.includes(topicTag) ||
        textMentionsConcept(f.rawText, topic)),
  );

  const matchingRules: AcraRule[] = memory.semantic.rules.filter(
    (r) =>
      r.auditStatus === 'onaylandi' &&
      (textMentionsConcept(r.rawText, topic) ||
        normalizeEntityKey(r.antecedent.object) === conceptKey),
  );

  const matchingAspectFacts = matchingTopicFacts.filter(
    (f) => f.evidenceIds.includes(aspectTag) || factMatchesAspect(f.rawText, aspect),
  );

  const hasTopicInMemory = matchingTopicFacts.length > 0 || matchingRules.length > 0;

  // A single memorized sentence is a recall, not enough evidence for a useful answer.
  // Count distinct statements so duplicate imports cannot fake coverage.
  const uniqueTopicFactCount = new Set(
    matchingTopicFacts.map((fact) => foldTurkish(fact.rawText.trim()).replace(/\s+/g, ' ')),
  ).size;
  const uniqueAspectFactCount = new Set(
    matchingAspectFacts.map((fact) => foldTurkish(fact.rawText.trim()).replace(/\s+/g, ' ')),
  ).size;

  // For a definition, require at least two distinct verified statements and at least
  // one genuinely definitional statement. For narrower aspects, require two distinct
  // aspect-matching statements. One learned sentence must never suppress research.
  const hasAspectCoverageInMemory =
    aspect === 'tanim'
      ? uniqueTopicFactCount >= 2 &&
        matchingTopicFacts.some((fact) => factMatchesAspect(fact.rawText, 'tanim'))
      : uniqueAspectFactCount >= 2;

  const suggestedSearchQueries =
    aspect === 'tanim'
      ? [topic, `${topic} ${ASPECT_QUERY_SUFFIX[aspect]}`]
      : [`${topic} ${ASPECT_QUERY_SUFFIX[aspect]}`, topic];

  let honestGapMessage: string | undefined;
  if (isExploratoryQuestion && !hasAspectCoverageInMemory) {
    if (hasTopicInMemory) {
      honestGapMessage = `"${topic}" kavramının genel tanımını biliyorum, ancak ${aspectLabel} hakkında doğrulanmış bilgim yok. Bu eksik yönü araştırmalıyım.`;
    } else {
      honestGapMessage = `Ben bunu bilmiyorum, bunu öğrenmeliyim: "${topic}" hakkında (${aspectLabel}) yanıt verebilmem için doğrulanmış bilgim yok.`;
    }
  }

  const summary = hasAspectCoverageInMemory
    ? `Sorgulayıcı: "${topic}" (${aspectLabel}) için bellekte ${matchingAspectFacts.length || matchingTopicFacts.length} doğrulanmış olgu mevcut.`
    : honestGapMessage ||
      `Sorgulayıcı: "${topic}" için hedefli yön analizi tamamlandı (${aspectLabel}).`;

  return {
    topic,
    conceptKey,
    aspect,
    aspectLabel,
    isExploratoryQuestion,
    hasTopicInMemory,
    hasAspectCoverageInMemory,
    matchingTopicFacts,
    matchingAspectFacts,
    suggestedSearchQueries,
    honestGapMessage,
    summary,
  };
}

export function getAspectLabel(aspect: KnowledgeAspect): string {
  return ASPECT_LABELS[aspect];
}

export function extractTopicRoot(topic: string): string {
  return stemTurkish(foldTurkish(topic));
}
