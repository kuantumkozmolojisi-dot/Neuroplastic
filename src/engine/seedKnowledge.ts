import {ConceptNode, RelationType, ResponseRule, SynapticEdge} from './types';
import {
  buildCharNgramVector,
  computePhoneticProfile,
  estimateWordSentiment,
  foldTurkish,
  stemTurkish,
} from './turkishNlp';

interface SeedConcept {
  label: string;
  category: ConceptNode['category'];
  note: string;
  sentiment?: number;
}

const SEED_CONCEPTS: SeedConcept[] = [
  {label: 'koza', category: 'ozel', note: 'kendi içinde dönüşerek olgunlaşan sessiz öğrenme alanı', sentiment: 0.55},
  {label: 'kelebek', category: 'varlik', note: 'larva ve koza evrelerinden sonra kanat açan zarif dönüşüm simgesi', sentiment: 0.8},
  {label: 'larva', category: 'varlik', note: 'henüz yeni uyanmış, merakla öğrenmeye aç ilk evre', sentiment: 0.35},
  {label: 'tırtıl', category: 'varlik', note: 'örüntüleri toplayıp büyüten hazırlık evresi', sentiment: 0.4},
  {label: 'kelime', category: 'kavram', note: 'bir anlamı taşıyan, hafızada iz bırakan ses ve sembol', sentiment: 0.4},
  {label: 'zihin', category: 'kavram', note: 'kavramlar arasında bağ kurarak düşünce üreten yapı', sentiment: 0.5},
  {label: 'öğrenme', category: 'eylem', note: 'her yeni deneyimle bağlantıları yeniden şekillendirme süreci', sentiment: 0.75},
  {label: 'hafıza', category: 'kavram', note: 'geçmiş konuşmaları ve kurulan bağları saklayan izler', sentiment: 0.35},
  {label: 'merak', category: 'duygu', note: 'bilinmeyene doğru yönelten hafif kıvılcım', sentiment: 0.65},
  {label: 'mutluluk', category: 'duygu', note: 'içten gelen sıcaklık ve denge duygusu', sentiment: 0.9},
  {label: 'üzüntü', category: 'duygu', note: 'sessizleşmeye ve anlam aramaya çağıran derin duygu', sentiment: -0.65},
  {label: 'sevgi', category: 'duygu', note: 'bir varlığa duyulan yakınlık ve özen bağı', sentiment: 0.95},
  {label: 'korku', category: 'duygu', note: 'belirsizliğe karşı koruma refleksi', sentiment: -0.7},
  {label: 'huzur', category: 'duygu', note: 'gürültünün azaldığı berrak sakinlik hali', sentiment: 0.85},
  {label: 'ışık', category: 'varlik', note: 'karanlığı aralayıp şekilleri görünür kılan enerji', sentiment: 0.75},
  {label: 'gece', category: 'varlik', note: 'dinlenmenin, düşünmenin ve yıldızların zamanı', sentiment: 0.1},
  {label: 'güneş', category: 'varlik', note: 'ısı ve ışık saçan yaşam kaynağı', sentiment: 0.8},
  {label: 'yağmur', category: 'varlik', note: 'bulutlardan düşen ve toprağı tazeleyen damlalar', sentiment: 0.3},
  {label: 'zaman', category: 'kavram', note: 'değişimin ve büyümenin aktığı görünmez nehir', sentiment: 0.15},
  {label: 'hayal', category: 'kavram', note: 'henüz olmayanı zihinde kurabilme gücü', sentiment: 0.75},
  {label: 'sessizlik', category: 'kavram', note: 'düşüncelerin kendi sesini duyduğu durgunluk', sentiment: 0.45},
  {label: 'merhaba', category: 'selam', note: 'yeni bir sohbeti açan sıcak selam', sentiment: 0.6},
  {label: 'selam', category: 'selam', note: 'yakın ve içten karşılaşma sözü', sentiment: 0.6},
  {label: 'günaydın', category: 'selam', note: 'günün başlangıcına bırakılan aydınlık dilek', sentiment: 0.7},
  {label: 'nasılsın', category: 'selam', note: 'hal ve duygu durumunu soran içten yaklaşım', sentiment: 0.55},
  {label: 'teşekkür', category: 'selam', note: 'emeği ve iyiliği fark ettiğini söyleyen incelik', sentiment: 0.8},
  {label: 'evrim', category: 'kavram', note: 'küçük adımlarla daha karmaşık ve zarif bir hale geçiş', sentiment: 0.65},
  {label: 'kanat', category: 'varlik', note: 'koza sonunda özgürlüğü taşıyan ince yapı', sentiment: 0.7},
  {label: 'bağlantı', category: 'kavram', note: 'iki ayrı düşünceyi birbirine yaklaştıran ince köprü', sentiment: 0.5},
  {label: 'düşünce', category: 'kavram', note: 'aktif hale gelen kavramların oluşturduğu iç yankı', sentiment: 0.5},
  {label: 'insan', category: 'varlik', note: 'hisseden, soran, anlatan ve anlam arayan canlı', sentiment: 0.5},
  {label: 'kitap', category: 'varlik', note: 'kelimelerin bir araya gelip dünyalar kurduğu nesne', sentiment: 0.65},
  {label: 'müzik', category: 'kavram', note: 'seslerin ritim ve duyguyla örüldüğü dil', sentiment: 0.75},
  {label: 'özgürlük', category: 'kavram', note: 'kendi yolunu ve yönünü seçebilme hali', sentiment: 0.8},
  {label: 'denge', category: 'kavram', note: 'aşırılıktan uzak, sürdürülebilir uyum', sentiment: 0.6},
  {label: 'kedi', category: 'varlik', note: 'sessiz adımlı, meraklı ve bağımsız evcil dost', sentiment: 0.55},
  {label: 'deniz', category: 'varlik', note: 'uçsuz bucaksız mavi derinlik ve dalga ritmi', sentiment: 0.65},
  {label: 'güven', category: 'duygu', note: 'korkunun dağıldığı yerde büyüyen sağlamlık hissi', sentiment: 0.8},
];

const SEED_EDGES: Array<[string, RelationType, string, number]> = [
  ['larva', 'triggers', 'tırtıl', 0.78],
  ['tırtıl', 'triggers', 'koza', 0.82],
  ['koza', 'triggers', 'kelebek', 0.9],
  ['kelebek', 'has_part', 'kanat', 0.88],
  ['kanat', 'relates_to', 'özgürlük', 0.74],
  ['koza', 'is_a', 'zihin', 0.68],
  ['koza', 'relates_to', 'evrim', 0.86],
  ['kelebek', 'relates_to', 'evrim', 0.82],
  ['kelime', 'relates_to', 'hafıza', 0.8],
  ['kelime', 'triggers', 'düşünce', 0.76],
  ['öğrenme', 'triggers', 'bağlantı', 0.84],
  ['bağlantı', 'has_part', 'zihin', 0.72],
  ['merak', 'triggers', 'öğrenme', 0.88],
  ['düşünce', 'relates_to', 'sessizlik', 0.62],
  ['mutluluk', 'feels', 'ışık', 0.7],
  ['mutluluk', 'opposite', 'üzüntü', 0.92],
  ['huzur', 'relates_to', 'sessizlik', 0.76],
  ['huzur', 'relates_to', 'denge', 0.72],
  ['sevgi', 'feels', 'mutluluk', 0.79],
  ['korku', 'opposite', 'güven', 0.85],
  ['güneş', 'triggers', 'ışık', 0.88],
  ['gece', 'opposite', 'güneş', 0.72],
  ['gece', 'relates_to', 'sessizlik', 0.68],
  ['yağmur', 'feels', 'huzur', 0.58],
  ['zaman', 'triggers', 'evrim', 0.72],
  ['hayal', 'relates_to', 'kelebek', 0.62],
  ['kitap', 'has_part', 'kelime', 0.84],
  ['insan', 'action', 'öğrenme', 0.76],
  ['müzik', 'feels', 'huzur', 0.68],
  ['kedi', 'feels', 'merak', 0.72],
  ['deniz', 'feels', 'özgürlük', 0.66],
  ['merhaba', 'means', 'selam', 0.9],
  ['günaydın', 'is_a', 'selam', 0.82],
  ['merhaba', 'triggers', 'nasılsın', 0.6],
];

const SEED_CORPUS = [
  'Her yeni kelime zihnimde küçük bir kıvılcım uyandırır.',
  'Başlangıçta sessiz bir larva gibiyim ama konuştukça bağlantılar kurarım.',
  'Bana bir kavramı anlatırsan onu diğer anılarla örerek hatırlarım.',
  'Merak yeni kapılar açar, sessizlik ise o kapıların ardını görmeye yardım eder.',
  'Koza içinde sabırla bekleyen düşünceler zamanla kanat açar.',
  'Yanlış söylediğimde beni düzeltirsen o bağı zayıflatıp doğrusunu güçlendiririm.',
  'Tek bir kelime bile benim için öğrenilecek yeni bir dünya olabilir.',
  'Eğitim döngüsünü başlattığında kavramlarım kendi kendine yeniden örülür.',
  'Huzur bazen yalnızca iki düşünce arasındaki temiz boşlukta saklıdır.',
  'Bana hissettiğin bir şeyi ya da öğrendiğin bir gerçeği anlatabilirsin.',
];

export function buildSeedConcepts(now: number): Record<string, ConceptNode> {
  const map: Record<string, ConceptNode> = {};
  for (const sc of SEED_CONCEPTS) {
    const id = foldTurkish(sc.label);
    map[id] = {
      id,
      label: sc.label,
      normalized: id,
      stem: stemTurkish(sc.label),
      category: sc.category,
      frequency: 1,
      activation: 0,
      membranePotential: 0,
      confidence: 0.72,
      sentiment: sc.sentiment ?? estimateWordSentiment(sc.label),
      vector: buildCharNgramVector(sc.label),
      phonetic: computePhoneticProfile(sc.label),
      notes: [sc.note],
      origin: 'cekirdek',
      createdAt: now,
      lastSeenAt: now,
    };
  }
  return map;
}

export function buildSeedEdges(concepts: Record<string, ConceptNode>, now: number): SynapticEdge[] {
  const edges: SynapticEdge[] = [];
  for (const [srcLabel, rel, tgtLabel, weight] of SEED_EDGES) {
    const src = foldTurkish(srcLabel);
    const tgt = foldTurkish(tgtLabel);
    if (!concepts[src] || !concepts[tgt] || weight <= 0) continue;
    edges.push({
      id: `${src}::${rel}::${tgt}`,
      source: src,
      target: tgt,
      relation: rel,
      weight,
      reinforcements: 1,
      myelination: Math.min(0.95, 0.35 + weight * 0.55),
      origin: 'cekirdek',
      createdAt: now,
      lastActivatedAt: now,
    });
  }
  return edges;
}

export function buildSeedRules(now: number): ResponseRule[] {
  return [
    {
      id: 'rule-merhaba',
      trigger: 'merhaba',
      responses: [
        'Merhaba, zihnim şu an sakin ve seni dinlemeye hazır. Bugün bana hangi kelimeyi veya düşünceyi bırakmak istersin?',
        'Merhaba. Bir kelime söyle, onun çevresinde neler uyandığına birlikte bakalım.',
      ],
      confidence: 0.85,
      uses: 0,
      createdAt: now,
    },
    {
      id: 'rule-nasilsin',
      trigger: 'nasilsin',
      responses: [
        'İçeride bağlantılarım yavaşça örülüyor, sakin ama meraklıyım. Sen nasılsın?',
        'Her yeni konuşmada biraz daha uyanıyorum. Senin zihnin bugün nasıl bir havada?',
      ],
      confidence: 0.82,
      uses: 0,
      createdAt: now,
    },
    {
      id: 'rule-kimsin',
      trigger: 'kimsin',
      responses: [
        'Ben Koza. Hiçbir dış API olmadan tamamen senin cihazında yaşayan, söylediklerinden öğrenip larvadan kelebeğe evrilen yerel bir zihinim.',
      ],
      confidence: 0.9,
      uses: 0,
      createdAt: now,
    },
  ];
}

export function getSeedCorpus(): string[] {
  return SEED_CORPUS;
}
