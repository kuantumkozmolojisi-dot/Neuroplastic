import {GrammarRuleEntry, SupportedLang, VocabularyEntry} from './types';
import {foldTurkish} from './turkishNlp';

export function buildSeedVocabulary(): VocabularyEntry[] {
  const now = Date.now();
  return [
    {
      id: 'voc-tr-noruplastisite',
      word: 'nöroplastisite',
      lang: 'tr',
      partOfSpeech: 'terim',
      meaning: 'Beynin deneyim ve öğrenmeyle sinaptik bağlantılarını yeniden düzenleme yeteneği',
      root: 'nöro-',
      affixes: ['-plast', '-isite'],
      synonyms: ['esneklik', 'uyarlanabilirlik'],
      antonyms: ['katılık'],
      exampleSentence: 'Düzenli tekrar, nöroplastisite yoluyla hafıza yollarını güçlendirir.',
      usageCount: 3,
      correctCount: 0,
      incorrectCount: 0,
      masteryPercent: 0,
      createdAt: now,
    },
    {
      id: 'voc-tr-gozlem',
      word: 'gözlem',
      lang: 'tr',
      partOfSpeech: 'isim',
      meaning: 'Bir olguyu veya nesneyi dikkatle inceleyip veri toplama işi',
      root: 'göz',
      affixes: ['-le', '-m'],
      synonyms: ['müşahede', 'inceleme'],
      antonyms: ['dalgınlık', 'ihmal'],
      exampleSentence: 'Bilimsel hipotez her zaman sistemli gözlemle sınanır.',
      usageCount: 4,
      correctCount: 0,
      incorrectCount: 0,
      masteryPercent: 0,
      createdAt: now,
    },
    {
      id: 'voc-tr-cikarim',
      word: 'çıkarım',
      lang: 'tr',
      partOfSpeech: 'isim',
      meaning: 'Mevcut verilerden ve öncüllerden mantıksal sonuç elde etme',
      root: 'çık',
      affixes: ['-ar', '-ım'],
      synonyms: ['sonuç', 'istidlal'],
      antonyms: ['varsayımsızlık'],
      exampleSentence: 'Kaynakları karşılaştırarak daha sağlam bir çıkarım yaptık.',
      usageCount: 2,
      correctCount: 0,
      incorrectCount: 0,
      masteryPercent: 0,
      createdAt: now,
    },
    {
      id: 'voc-en-synapse',
      word: 'synapse',
      lang: 'en',
      partOfSpeech: 'terim',
      meaning: 'Sinir hücreleri arasında elektriksel veya kimyasal sinyal geçiş noktası',
      root: 'syn-',
      affixes: ['-apse'],
      synonyms: ['junction', 'connection'],
      antonyms: ['separation'],
      exampleSentence: 'Strengthening a synapse makes signal transmission faster.',
      usageCount: 2,
      correctCount: 0,
      incorrectCount: 0,
      masteryPercent: 0,
      createdAt: now,
    },
    {
      id: 'voc-en-hypothesis',
      word: 'hypothesis',
      lang: 'en',
      partOfSpeech: 'isim',
      meaning: 'Deney ve gözlemle sınanmak üzere öne sürülen bilimsel önerme',
      root: 'hypo-',
      affixes: ['-thesis'],
      synonyms: ['proposition', 'assumption'],
      antonyms: ['certainty', 'proof'],
      exampleSentence: 'The team designed an experiment to test the hypothesis.',
      usageCount: 3,
      correctCount: 0,
      incorrectCount: 0,
      masteryPercent: 0,
      createdAt: now,
    },
  ];
}

export function buildSeedGrammarRules(): GrammarRuleEntry[] {
  return [
    {
      id: 'gr-tr-buyuk-unlu',
      lang: 'tr',
      category: 'ek_turetme',
      title: 'Büyük Ünlü Uyumu',
      explanation:
        'Türkçe kökenli kelimelerde kalın ünlülerden (a, ı, o, u) sonra kalın, ince ünlülerden (e, i, ö, ü) sonra ince ünlüler gelir.',
      example: 'kalın → kapı, dalga · ince → kelebek, deniz',
      exceptionNote: 'Bazı ekler (-yor, -ken, -ki) ve alıntı kelimeler bu kurala uymaz.',
      quizQuestion: 'Büyük ünlü uyumuna uymayan yaygın iki ek hangileridir?',
      expectedKeywords: ['yor', 'ken', 'ki'],
      correctCount: 0,
      incorrectCount: 0,
    },
    {
      id: 'gr-tr-de-da',
      lang: 'tr',
      category: 'yazim_noktalama',
      title: 'Bağlaç "de/da" ve Bulunma Eki "-de/-da"',
      explanation:
        'Bağlaç olan "de/da" ayrı yazılır ve cümleden çıkarıldığında anlam tamamen bozulmaz. Bulunma durumu eki olan "-de/-da" ise bitişik yazılır.',
      example: 'Koza da öğrendi (bağlaç) · Hafızada saklandı (ek)',
      exceptionNote: 'Bağlaç olan "de/da" asla "-te/-ta" biçimini almaz.',
      quizQuestion: 'Cümleden çıkarıldığında anlamı bozmayan "de/da" nasıl yazılır?',
      expectedKeywords: ['ayrı', 'ayri', 'bağlaç', 'baglac'],
      correctCount: 0,
      incorrectCount: 0,
    },
    {
      id: 'gr-tr-sozdizimi',
      lang: 'tr',
      category: 'sozdizimi',
      title: 'Türkçe Özne–Nesne–Yüklem Dizilişi',
      explanation: 'Türkçede kurallı cümlelerde yüklem genellikle sonda yer alır: Özne + (Tümleç) + Nesne + Yüklem.',
      example: 'Koza (özne) yeni kavramları (nesne) öğrenir (yüklem).',
      quizQuestion: 'Türkçede kurallı cümlelerde yüklem genellikle nerede bulunur?',
      expectedKeywords: ['sonda', 'son'],
      correctCount: 0,
      incorrectCount: 0,
    },
    {
      id: 'gr-en-svo',
      lang: 'en',
      category: 'sozdizimi',
      title: 'English SVO Word Order',
      explanation: 'İngilizce düz cümlelerde temel sıra Özne + Fiil + Nesne (Subject–Verb–Object) şeklindedir.',
      example: 'The brain (S) forms (V) new connections (O).',
      quizQuestion: 'İngilizce düz cümlelerde temel öğe dizilişi nasıldır?',
      expectedKeywords: ['svo', 'subject', 'verb', 'object', 'özne', 'fiil', 'nesne'],
      correctCount: 0,
      incorrectCount: 0,
    },
    {
      id: 'gr-en-present-perfect',
      lang: 'en',
      category: 'zaman_cekim',
      title: 'Present Perfect Tense (have/has + V3)',
      explanation: 'Geçmişte başlayıp etkisi şimdi süren veya zamanı belirtilmemiş deneyimler için kullanılır.',
      example: 'Koza has tested ten hypotheses today.',
      quizQuestion: 'Present Perfect zaman yapısı hangi yardımcı fiillerle kurulur?',
      expectedKeywords: ['have', 'has'],
      correctCount: 0,
      incorrectCount: 0,
    },
  ];
}

export function createVocabularyEntry(params: {
  word: string;
  lang: SupportedLang;
  partOfSpeech: VocabularyEntry['partOfSpeech'];
  meaning: string;
  root?: string;
  affixes?: string;
  synonyms?: string;
  antonyms?: string;
  exampleSentence?: string;
}): VocabularyEntry {
  const splitList = (raw?: string) =>
    (raw || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  return {
    id: `voc-${params.lang}-${foldTurkish(params.word).replace(/\s+/g, '-')}-${Date.now().toString(36)}`,
    word: params.word.trim(),
    lang: params.lang,
    partOfSpeech: params.partOfSpeech,
    meaning: params.meaning.trim(),
    root: params.root?.trim() || params.word.trim().slice(0, 4),
    affixes: splitList(params.affixes),
    synonyms: splitList(params.synonyms),
    antonyms: splitList(params.antonyms),
    exampleSentence: params.exampleSentence?.trim() || '',
    usageCount: 1,
    correctCount: 0,
    incorrectCount: 0,
    masteryPercent: 0,
    createdAt: Date.now(),
  };
}

export function evaluateVocabularyQuiz(
  entry: VocabularyEntry,
  userAnswer: string,
): {updated: VocabularyEntry; passed: boolean} {
  const ans = foldTurkish(userAnswer);
  const meaningTokens = foldTurkish(entry.meaning)
    .split(' ')
    .filter((t) => t.length >= 4);
  const synTokens = entry.synonyms.map((s) => foldTurkish(s));
  const passed =
    ans.length >= 2 &&
    (meaningTokens.some((tok) => ans.includes(tok)) || synTokens.some((s) => s && ans.includes(s)));

  const correctCount = entry.correctCount + (passed ? 1 : 0);
  const incorrectCount = entry.incorrectCount + (passed ? 0 : 1);
  const total = correctCount + incorrectCount;
  return {
    passed,
    updated: {
      ...entry,
      correctCount,
      incorrectCount,
      masteryPercent: total > 0 ? Math.round((correctCount / total) * 100) : 0,
      lastTestedAt: Date.now(),
    },
  };
}

export function evaluateGrammarQuiz(
  rule: GrammarRuleEntry,
  userAnswer: string,
): {updated: GrammarRuleEntry; passed: boolean} {
  const ans = foldTurkish(userAnswer);
  const passed = rule.expectedKeywords.some((kw) => ans.includes(foldTurkish(kw)));
  return {
    passed,
    updated: {
      ...rule,
      correctCount: rule.correctCount + (passed ? 1 : 0),
      incorrectCount: rule.incorrectCount + (passed ? 0 : 1),
      lastTestedAt: Date.now(),
    },
  };
}

export const POS_LABELS: Record<VocabularyEntry['partOfSpeech'], string> = {
  isim: 'İsim',
  fiil: 'Fiil',
  sifat: 'Sıfat',
  zarf: 'Zarf',
  terim: 'Terim',
};

export const GRAMMAR_CAT_LABELS: Record<GrammarRuleEntry['category'], string> = {
  sozcuk_turu: 'Sözcük Türleri',
  sozdizimi: 'Sözdizimi',
  zaman_cekim: 'Zaman ve Çekim',
  ek_turetme: 'Ek ve Türetme',
  yazim_noktalama: 'Yazım ve Noktalama',
  anlam_istisna: 'Anlam ve İstisna',
};
