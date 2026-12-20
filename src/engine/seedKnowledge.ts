import {
  ConceptNode,
  LabBenchmarkItem,
  RelationType,
  ResponseRule,
  SynapticEdge,
} from './types';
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
  {label: 'güven', category: 'duygu', note: 'korkunun dağıldığı yerde büyüyen sağlamlık hissi', sentiment: 0.8},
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
];

const SEED_EDGES: Array<[string, RelationType, string, number, string]> = [
  ['larva', 'triggers', 'tırtıl', 0.78, 'Larva evresi tırtıl evresine geçişi başlatır.'],
  ['tırtıl', 'triggers', 'koza', 0.82, 'Tırtıl olgunlaşınca koza örer.'],
  ['koza', 'triggers', 'kelebek', 0.9, 'Koza içinde dönüşüm tamamlanınca kelebek çıkar.'],
  ['kelebek', 'has_part', 'kanat', 0.88, 'Kelebeğin uçmasını sağlayan parçası kanattır.'],
  ['kanat', 'relates_to', 'özgürlük', 0.74, 'Kanat özgürlükle ilişkilendirilir.'],
  ['koza', 'is_a', 'zihin', 0.68, 'Koza gelişen bir zihin yapısıdır.'],
  ['koza', 'relates_to', 'evrim', 0.86, 'Koza dönüşüm ve evrim sürecini temsil eder.'],
  ['kelebek', 'relates_to', 'evrim', 0.82, 'Kelebek evrimin son aşamasını temsil eder.'],
  ['kelime', 'relates_to', 'hafıza', 0.8, 'Kelimeler hafızada iz bırakır.'],
  ['kelime', 'triggers', 'düşünce', 0.76, 'Her kelime bir düşünce uyandırabilir.'],
  ['öğrenme', 'triggers', 'bağlantı', 0.84, 'Öğrenme yeni sinaptik bağlantılar kurar.'],
  ['bağlantı', 'has_part', 'zihin', 0.72, 'Bağlantılar zihnin temel parçasıdır.'],
  ['merak', 'triggers', 'öğrenme', 0.88, 'Merak öğrenmeyi tetikler.'],
  ['düşünce', 'relates_to', 'sessizlik', 0.62, 'Sessizlik düşünceyi berraklaştırır.'],
  ['mutluluk', 'feels', 'ışık', 0.7, 'Mutluluk aydınlık bir his uyandırır.'],
  ['mutluluk', 'opposite', 'üzüntü', 0.92, 'Mutluluğun zıttı üzüntüdür.'],
  ['huzur', 'relates_to', 'sessizlik', 0.76, 'Huzur sessizlikle yakındır.'],
  ['huzur', 'relates_to', 'denge', 0.72, 'Huzur denge haliyle ilişkilidir.'],
  ['sevgi', 'feels', 'mutluluk', 0.79, 'Sevgi mutluluk hissettirir.'],
  ['korku', 'opposite', 'güven', 0.85, 'Korkunun zıttı güvendir.'],
  ['güneş', 'triggers', 'ışık', 0.88, 'Güneş ışık üretir.'],
  ['gece', 'opposite', 'güneş', 0.72, 'Gece güneşin karşıt zamanıdır.'],
  ['gece', 'relates_to', 'sessizlik', 0.68, 'Gece sessizlikle ilişkilidir.'],
  ['yağmur', 'feels', 'huzur', 0.58, 'Yağmur huzur hissettirebilir.'],
  ['zaman', 'triggers', 'evrim', 0.72, 'Zaman evrimi mümkün kılar.'],
  ['hayal', 'relates_to', 'kelebek', 0.62, 'Hayal kelebekle benzer bir hafiflik taşır.'],
  ['kitap', 'has_part', 'kelime', 0.84, 'Kitap kelimelerden oluşur.'],
  ['insan', 'action', 'öğrenme', 0.76, 'İnsan sürekli öğrenen bir canlıdır.'],
  ['müzik', 'feels', 'huzur', 0.68, 'Müzik huzur hissettirebilir.'],
  ['kedi', 'feels', 'merak', 0.72, 'Kedi meraklı doğasıyla tanınır.'],
  ['deniz', 'feels', 'özgürlük', 0.66, 'Deniz özgürlük hissi uyandırır.'],
  ['merhaba', 'means', 'selam', 0.9, 'Merhaba selam demektir.'],
  ['günaydın', 'is_a', 'selam', 0.82, 'Günaydın bir selamlama sözüdür.'],
  ['merhaba', 'triggers', 'nasılsın', 0.6, 'Selamlaşmayı hal sorma izler.'],
];

const SEED_CORPUS = [
  'Her yeni kelime zihnimde küçük bir kıvılcım uyandırır.',
  'Başlangıçta sessiz bir larva gibiyim ama konuştukça bağlantılar kurarım.',
  'Bana bir kavramı anlatırsan onu kanıtıyla ve kaynağıyla saklarım.',
  'Merak yeni kapılar açar, test ise doğruyu yanlıştan ayırmaya yardım eder.',
  'Koza içinde sınanan düşünceler doğrulandığında kanat açar.',
  'Çelişkili bir bilgi bulduğumda onu kesin bilgi gibi sunmam, incelemeye alırım.',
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
      senses: [
        {
          id: `sense-${id}-0`,
          contextHint: 'genel',
          definition: sc.note,
          sourceLabel: 'Çekirdek sözlük',
          createdAt: now,
        },
      ],
      origin: 'cekirdek',
      sourceLabel: 'Çekirdek sözlük',
      verificationStatus: 'hipotez',
      revisions: [],
      createdAt: now,
      lastSeenAt: now,
    };
  }
  return map;
}

export function buildSeedEdges(concepts: Record<string, ConceptNode>, now: number): SynapticEdge[] {
  const edges: SynapticEdge[] = [];
  for (const [srcLabel, rel, tgtLabel, weight, evidence] of SEED_EDGES) {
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
      verificationStatus: 'hipotez',
      sourceLabel: 'Çekirdek sözlük',
      evidenceSentence: evidence,
      reviewIntervalHours: 6,
      easeFactor: 2.5,
      nextReviewAt: now, // ready to be verified in Lab!
      correctStreak: 0,
      lapses: 0,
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
        'Merhaba. Zihnim sakin ve seni dinlemeye hazır. İstersen yeni bir bilgi öğret, istersen Laboratuvar sekmesinde beni sına.',
      ],
      confidence: 0.85,
      uses: 0,
      createdAt: now,
    },
    {
      id: 'rule-nasilsin',
      trigger: 'nasilsin',
      responses: [
        'Bağlantılarım düzenli ve test edilmeye hazır. Senin günün nasıl geçiyor?',
      ],
      confidence: 0.82,
      uses: 0,
      createdAt: now,
    },
    {
      id: 'rule-kimsin',
      trigger: 'kimsin',
      responses: [
        'Ben Koza. Hiçbir dış API olmadan cihazında yaşayan; öğrendiğini kanıtı, kaynağı ve bağımsız testlerle doğrulayan yerel bir zihin sistemiyim.',
      ],
      confidence: 0.9,
      uses: 0,
      createdAt: now,
    },
  ];
}

// Independent immutable ground-truth benchmark questions (never peeked at by inference!)
export function buildSeedBenchmark(now: number): LabBenchmarkItem[] {
  return [
    {
      id: 'bm-mutluluk-zit',
      question: 'Mutluluğun zıttı nedir?',
      subjectLabel: 'mutluluk',
      expectedRelation: 'opposite',
      expectedKeywords: ['üzüntü', 'uzuntu'],
      source: 'cekirdek_test',
      createdAt: now,
    },
    {
      id: 'bm-korku-zit',
      question: 'Korkunun zıttı nedir?',
      subjectLabel: 'korku',
      expectedRelation: 'opposite',
      expectedKeywords: ['güven', 'guven'],
      source: 'cekirdek_test',
      createdAt: now,
    },
    {
      id: 'bm-kelebek-parca',
      question: 'Kelebeğin uçmasını sağlayan parçası nedir?',
      subjectLabel: 'kelebek',
      expectedRelation: 'has_part',
      expectedKeywords: ['kanat'],
      source: 'cekirdek_test',
      createdAt: now,
    },
    {
      id: 'bm-koza-sonuc',
      question: 'Koza evresinden sonra ne oluşur?',
      subjectLabel: 'koza',
      expectedRelation: 'triggers',
      expectedKeywords: ['kelebek'],
      source: 'cekirdek_test',
      createdAt: now,
    },
    {
      id: 'bm-kitap-parca',
      question: 'Kitap neyden oluşur?',
      subjectLabel: 'kitap',
      expectedRelation: 'has_part',
      expectedKeywords: ['kelime'],
      source: 'cekirdek_test',
      createdAt: now,
    },
    {
      id: 'bm-gunes-tetik',
      question: 'Güneş neyi üretir / tetikler?',
      subjectLabel: 'güneş',
      expectedRelation: 'triggers',
      expectedKeywords: ['ışık', 'isik'],
      source: 'cekirdek_test',
      createdAt: now,
    },
    {
      id: 'bm-merhaba-anlam',
      question: 'Merhaba ne demektir?',
      subjectLabel: 'merhaba',
      expectedRelation: 'means',
      expectedKeywords: ['selam'],
      source: 'cekirdek_test',
      createdAt: now,
    },
    {
      id: 'bm-merak-tetik',
      question: 'Merak hangi süreci başlatır?',
      subjectLabel: 'merak',
      expectedRelation: 'triggers',
      expectedKeywords: ['öğrenme', 'ogrenme'],
      source: 'cekirdek_test',
      createdAt: now,
    },
    {
      id: 'bm-larva-sonuc',
      question: 'Larva evresinden sonra hangi evre gelir?',
      subjectLabel: 'larva',
      expectedRelation: 'triggers',
      expectedKeywords: ['tırtıl', 'tirtil'],
      source: 'cekirdek_test',
      createdAt: now,
    },
    {
      id: 'bm-gece-zit',
      question: 'Gecenin zıttı nedir?',
      subjectLabel: 'gece',
      expectedRelation: 'opposite',
      expectedKeywords: ['güneş', 'gunes'],
      source: 'cekirdek_test',
      createdAt: now,
    },
  ];
}

export function getSeedCorpus(): string[] {
  return SEED_CORPUS;
}
