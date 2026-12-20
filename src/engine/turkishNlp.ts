export const VECTOR_DIM = 64;

export const TURKISH_STOPWORDS = new Set([
  've', 'ile', 'ama', 'fakat', 'ancak', 'lakin', 'de', 'da', 'ki', 'mi', 'mu', 'mı', 'mü',
  'bir', 'bu', 'su', 'şu', 'o', 'veya', 'ya', 'hem', 'ne', 'gibi', 'kadar', 'icin', 'için',
  'göre', 'gore', 'daha', 'çok', 'cok', 'en', 'pek', 'az', 'bile', 'sadece', 'yalniz', 'yalnız',
  'hep', 'hiç', 'hic', 'her', 'bazı', 'bazi', 'tüm', 'tum', 'bütün', 'butun', 'diğer', 'diger',
  'şey', 'sey', 'ben', 'sen', 'biz', 'siz', 'onlar', 'beni', 'seni', 'onu', 'bana', 'sana',
  'ona', 'benim', 'senin', 'onun', 'bizim', 'sizin', 'olan', 'olarak', 'oldu', 'olur', 'olsa',
  'var', 'yok', 'degil', 'değil', 'diye', 'ise', 'çünkü', 'cunku', 'zaten', 'belki', 'sanki',
  'artık', 'artik', 'henüz', 'henuz', 'hala', 'hâlâ', 'şimdi', 'simdi', 'burada', 'orada',
  'şurada', 'nasıl', 'nasil', 'neden', 'niçin', 'nicin', 'niye', 'kim', 'hangi', 'nere',
]);

export function turkishLower(input: string): string {
  return input
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .trim();
}

export function foldTurkish(input: string): string {
  return turkishLower(input)
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function capitalizeTurkish(word: string): string {
  if (!word) return word;
  const first = word[0];
  const upperFirst = first === 'i' ? 'İ' : first === 'ı' ? 'I' : first.toUpperCase();
  return upperFirst + word.slice(1);
}

const SUFFIX_PATTERNS = [
  /(larından|lerinden|larındaki|lerindeki)$/,
  /(ıyorum|iyorum|uyorum|üyorum|yorsun|yoruz|yorlar)$/,
  /(acaktır|ecektir|acaksın|eceksin|acağız|eceğiz)$/,
  /(mışlar|mişler|muşlar|müşler|dılar|diler|dular|düler)$/,
  /(sınız|siniz|sunuz|sünüz|tığım|tiğim|tuğum|tüğüm)$/,
  /(ları|leri|lara|lere|larda|lerde|lardan|lerden)$/,
  /(ında|inde|unda|ünde|ından|inden|undan|ünden)$/,
  /(mak|mek|yor|muş|miş|müş|mış|acak|ecek|abilir|ebilir)$/,
  /(lik|lık|luk|lük|siz|sız|suz|süz|cik|cık|cuk|çük)$/,
  /(lar|ler|den|dan|ten|tan|nin|nın|nun|nün|yle|yla)$/,
  /(im|ım|um|üm|in|ın|un|ün|iz|ız|uz|üz|de|da|te|ta)$/,
  /(ci|cı|cu|cü|li|lı|lu|lü|si|sı|su|sü)$/,
  /(ye|ya|yi|yı|yu|yü|i|ı|u|ü|e|a)$/,
];

export function stemTurkish(rawWord: string): string {
  let w = foldTurkish(rawWord).replace(/\s+/g, '');
  if (w.length <= 3) return w;

  for (let pass = 0; pass < 2; pass++) {
    let changed = false;
    for (const pat of SUFFIX_PATTERNS) {
      const m = w.match(pat);
      if (m && w.length - m[0].length >= 3) {
        w = w.slice(0, -m[0].length);
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }
  return w;
}

export function tokenizeRaw(text: string): string[] {
  const cleaned = text
    .replace(/["""'’`()\[\]{}.,!?;:…—–/\\|<>+=*~^]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  return cleaned.split(' ').filter((t) => t.length > 0 && !/^\d+$/.test(t));
}

export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 4) return Math.abs(m - n) + 2;

  const dp: number[][] = Array.from({length: m + 1}, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

export function normalizedSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  const dist = damerauLevenshtein(a, b);
  return Math.max(0, 1 - dist / maxLen);
}

function fnv1aHash(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function normalizeVector(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm < 1e-8) return vec.slice();
  return vec.map((v) => v / norm);
}

export function buildCharNgramVector(rawText: string): number[] {
  const folded = `^${foldTurkish(rawText).replace(/\s+/g, '')}$`;
  const vec = new Array<number>(VECTOR_DIM).fill(0);
  if (folded.length < 3) return vec;

  // 2-gram, 3-gram, 4-gram signed feature hashing (deterministic & zero-API)
  for (let n = 2; n <= 4; n++) {
    const weight = n === 3 ? 1.2 : n === 4 ? 1.0 : 0.65;
    for (let i = 0; i <= folded.length - n; i++) {
      const gram = folded.slice(i, i + n);
      const h = fnv1aHash(gram);
      const idx = h % VECTOR_DIM;
      const sign = (h & 1) === 0 ? 1 : -1;
      vec[idx] += sign * weight;
    }
  }
  return normalizeVector(vec);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom < 1e-8) return 0;
  return dot / denom;
}

export function alignVectors(a: number[], b: number[], lr: number): [number[], number[]] {
  const na = a.slice();
  const nb = b.slice();
  for (let i = 0; i < VECTOR_DIM; i++) {
    const diff = nb[i] - na[i];
    na[i] += diff * lr;
    nb[i] -= diff * lr;
  }
  return [normalizeVector(na), normalizeVector(nb)];
}

export function charNgramOverlap(a: string, b: string): number {
  const fa = foldTurkish(a).replace(/\s+/g, '');
  const fb = foldTurkish(b).replace(/\s+/g, '');
  if (fa.length < 3 || fb.length < 3) return normalizedSimilarity(fa, fb);
  const setA = new Set<string>();
  const setB = new Set<string>();
  for (let i = 0; i <= fa.length - 3; i++) setA.add(fa.slice(i, i + 3));
  for (let i = 0; i <= fb.length - 3; i++) setB.add(fb.slice(i, i + 3));
  let inter = 0;
  for (const g of setA) {
    if (setB.has(g)) inter++;
  }
  return inter / (setA.size + setB.size - inter || 1);
}

const POSITIVE_LEX = new Set([
  'iyi', 'guzel', 'harika', 'mutlu', 'sevgi', 'sevinç', 'sevinc', 'muhtesem', 'muhteşem',
  'super', 'süper', 'umut', 'huzur', 'baris', 'barış', 'tatli', 'tatlı', 'sicak', 'sıcak',
  'parlak', 'ozgur', 'özgür', 'kanat', 'kelebek', 'renk', 'bahar', 'gunes', 'güneş',
  'sev', 'teşekkür', 'tesekkur', 'sağol', 'sagol', 'aferin', 'bravo', 'dogru', 'doğru',
  'basari', 'başarı', 'yildiz', 'yıldız', 'isik', 'ışık', 'keyif', 'keyifli', 'neşeli',
  'neseli', 'guven', 'güven', 'sakin', 'rahat', 'merak', 'hayal', 'ilham', 'zarif',
  'kusursuz', 'mükemmel', 'mukemmel', 'tatmin', 'canli', 'canlı', 'gelis', 'geliş',
]);

const NEGATIVE_LEX = new Set([
  'kotu', 'kötü', 'uzgun', 'üzgün', 'uzuntu', 'üzüntü', 'korku', 'kork', 'sinir', 'ofke',
  'öfke', 'nefret', 'yalniz', 'yalnız', 'karanlik', 'karanlık', 'zor', 'aci', 'acı', 'hata',
  'yanlis', 'yanlış', 'bozuk', 'eksik', 'yorgun', 'sikici', 'sıkıcı', 'berbat', 'kabus',
  'hayir', 'hayır', 'sorun', 'problem', 'kaygi', 'kaygı', 'stres', 'endise', 'endişe',
  'kirgin', 'kırgın', 'pişman', 'pisman', 'soğuk', 'soguk', 'bos', 'boş', 'umutsuz',
]);

export function estimateWordSentiment(raw: string): number {
  const f = foldTurkish(raw);
  const s = stemTurkish(raw);
  if (POSITIVE_LEX.has(f) || POSITIVE_LEX.has(s)) return 0.7;
  if (NEGATIVE_LEX.has(f) || NEGATIVE_LEX.has(s)) return -0.7;
  return 0;
}

export function estimateSentenceSentiment(text: string): number {
  const tokens = tokenizeRaw(text);
  if (tokens.length === 0) return 0;
  let score = 0;
  let hits = 0;
  for (const t of tokens) {
    const w = estimateWordSentiment(t);
    if (w !== 0) {
      score += w;
      hits++;
    }
  }
  if (hits === 0) return 0;
  return Math.max(-1, Math.min(1, score / Math.sqrt(hits)));
}

const VOWELS = new Set(['a', 'e', 'ı', 'i', 'o', 'ö', 'u', 'ü']);
const BACK_VOWELS = new Set(['a', 'ı', 'o', 'u']);

export function computePhoneticProfile(raw: string): {
  syllables: number;
  vowelRatio: number;
  hasBackVowel: boolean;
  length: number;
  signature: string;
} {
  const clean = turkishLower(raw).replace(/[^a-zçğıöşü]/g, '');
  let vowels = 0;
  let backVowels = 0;
  let sig = '';
  for (const ch of clean) {
    if (VOWELS.has(ch)) {
      vowels++;
      if (BACK_VOWELS.has(ch)) backVowels++;
      sig += 'V';
    } else {
      sig += 'C';
    }
  }
  const collapsedSig = sig.replace(/C+/g, 'C').replace(/V+/g, 'V');
  return {
    syllables: Math.max(1, vowels),
    vowelRatio: clean.length > 0 ? Number((vowels / clean.length).toFixed(2)) : 0,
    hasBackVowel: backVowels >= Math.max(1, Math.ceil(vowels / 2)),
    length: clean.length,
    signature: collapsedSig || 'C',
  };
}

export function phoneticSimilarity(
  a: {syllables: number; vowelRatio: number; hasBackVowel: boolean; length: number; signature: string},
  b: {syllables: number; vowelRatio: number; hasBackVowel: boolean; length: number; signature: string},
): number {
  const sylDiff = Math.abs(a.syllables - b.syllables);
  const sylScore = Math.max(0, 1 - sylDiff / 4);
  const ratioScore = Math.max(0, 1 - Math.abs(a.vowelRatio - b.vowelRatio) * 2.2);
  const harmonyScore = a.hasBackVowel === b.hasBackVowel ? 1 : 0.35;
  const sigScore = normalizedSimilarity(a.signature, b.signature);
  return Number((sylScore * 0.3 + ratioScore * 0.25 + harmonyScore * 0.2 + sigScore * 0.25).toFixed(3));
}

