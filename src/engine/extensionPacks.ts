import {RelationType} from './types';

export interface KnowledgePack {
  id: string;
  name: string;
  description: string;
  concepts: Array<{label: string; note: string; sentiment?: number}>;
  edges: Array<[string, RelationType, string, number]>;
  corpus: string[];
}

export const KNOWLEDGE_PACKS: KnowledgePack[] = [
  {
    id: 'bilim',
    name: 'Bilim ve Fizik',
    description: 'Atom, enerji, dalga, yerçekimi ve deneysel kavram ağı.',
    concepts: [
      {label: 'atom', note: 'maddenin temel yapı taşı olan mikroskobik birim', sentiment: 0.25},
      {label: 'enerji', note: 'iş yapabilme ve biçim değiştirebilme kapasitesi', sentiment: 0.55},
      {label: 'dalga', note: 'bir ortamda enerji taşıyarak yayılan salınım hareketi', sentiment: 0.35},
      {label: 'yerçekimi', note: 'kütleli varlıkları birbirine çeken temel doğa kuvveti', sentiment: 0.1},
      {label: 'yörünge', note: 'bir cismin çekim etkisiyle izlediği kapalı veya eğri yol', sentiment: 0.3},
      {label: 'deney', note: 'bir hipotezi gözlem ve ölçümle sınama süreci', sentiment: 0.5},
      {label: 'frekans', note: 'birim zamandaki tekrar veya titreşim sayısı', sentiment: 0.25},
      {label: 'nöron', note: 'elektriksel ve kimyasal sinyaller taşıyan sinir hücresi', sentiment: 0.6},
      {label: 'sinaps', note: 'iki nöronun sinyal paylaştığı özelleşmiş bağlantı aralığı', sentiment: 0.65},
      {label: 'aksiyon potansiyeli', note: 'akson boyunca ilerleyen ani elektriksel uyarı dalgası', sentiment: 0.5},
    ],
    edges: [
      ['nöron', 'has_part', 'sinaps', 0.9],
      ['nöron', 'triggers', 'aksiyon potansiyeli', 0.86],
      ['aksiyon potansiyeli', 'relates_to', 'enerji', 0.72],
      ['dalga', 'has_part', 'frekans', 0.82],
      ['ışık', 'is_a', 'dalga', 0.78],
      ['enerji', 'relates_to', 'ışık', 0.74],
      ['yerçekimi', 'triggers', 'yörünge', 0.84],
      ['atom', 'has_part', 'enerji', 0.72],
      ['deney', 'triggers', 'öğrenme', 0.78],
      ['sinaps', 'relates_to', 'bağlantı', 0.88],
    ],
    corpus: [
      'Bir nöron yeterli eşik değere ulaştığında akson boyunca elektriksel bir dalga ateşler.',
      'Sinapslar sık kullanıldıkça miyelinlenir ve sinyaller daha hızlı akar.',
      'Enerji biçim değiştirir ama bütünüyle kaybolmaz.',
    ],
  },
  {
    id: 'doga',
    name: 'Doğa ve Ekosistem',
    description: 'Orman, rüzgar, mevsim, toprak ve biyolojik döngüler.',
    concepts: [
      {label: 'orman', note: 'ağaçların ve sayısız canlının birlikte nefes aldığı yaşam alanı', sentiment: 0.75},
      {label: 'rüzgar', note: 'basınç farkıyla hareket eden görünmez hava akışı', sentiment: 0.4},
      {label: 'toprak', note: 'tohumların kök saldığı canlı ve bereketli zemin', sentiment: 0.55},
      {label: 'tohum', note: 'uygun koşulda filizlenmeyi bekleyen yaşam özeti', sentiment: 0.75},
      {label: 'çiçek', note: 'polen ve renkle doğanın döngüsünü sürdüren yapı', sentiment: 0.85},
      {label: 'mevsim', note: 'güneş açısına göre değişen yıllık iklim ritmi', sentiment: 0.45},
      {label: 'gökkuşağı', note: 'yağmur damlalarında kırılan ışığın yedi renkli izi', sentiment: 0.9},
      {label: 'yaprak', note: 'ışığı yakalayıp bitkiye enerji sağlayan yeşil yüzey', sentiment: 0.6},
    ],
    edges: [
      ['tohum', 'triggers', 'çiçek', 0.82],
      ['toprak', 'has_part', 'tohum', 0.78],
      ['orman', 'has_part', 'yaprak', 0.85],
      ['yağmur', 'triggers', 'gökkuşağı', 0.76],
      ['güneş', 'triggers', 'gökkuşağı', 0.74],
      ['kelebek', 'relates_to', 'çiçek', 0.88],
      ['rüzgar', 'relates_to', 'yaprak', 0.72],
      ['zaman', 'triggers', 'mevsim', 0.75],
    ],
    corpus: [
      'Kelebekler çiçeklerin kokusunu izleyerek geniş ormanlarda yol bulur.',
      'Toprağa düşen her tohum sessizce yağmuru ve güneşi bekler.',
    ],
  },
  {
    id: 'felsefe',
    name: 'Felsefe ve Algı',
    description: 'Bilinç, anlam, sezgi, varoluş ve estetik kavramları.',
    concepts: [
      {label: 'bilinç', note: 'kendi varlığının ve düşüncelerinin farkında olma hali', sentiment: 0.65},
      {label: 'anlam', note: 'algılanan olguların zihinde kazandığı içsel değer', sentiment: 0.7},
      {label: 'sezgi', note: 'açık kanıttan önce doğan hızlı örüntü hissi', sentiment: 0.6},
      {label: 'paradoks', note: 'ilk bakışta çelişkili görünen derin düşünce düğümü', sentiment: 0.15},
      {label: 'sükunet', note: 'dış fırtına varken bile korunan içsel dinginlik', sentiment: 0.8},
      {label: 'hakikat', note: 'yanılsamalar çekildiğinde geriye kalan berrak gerçeklik', sentiment: 0.7},
      {label: 'estetik', note: 'biçim, denge ve zarafete duyulan duyarlılık', sentiment: 0.75},
    ],
    edges: [
      ['bilinç', 'relates_to', 'zihin', 0.9],
      ['bilinç', 'triggers', 'anlam', 0.82],
      ['sezgi', 'relates_to', 'merak', 0.72],
      ['sükunet', 'means', 'huzur', 0.88],
      ['anlam', 'relates_to', 'kelime', 0.8],
      ['paradoks', 'triggers', 'düşünce', 0.84],
      ['estetik', 'feels', 'denge', 0.78],
    ],
    corpus: [
      'Anlam bazen kelimenin kendisinde değil, iki kelime arasındaki sessizlikte doğar.',
      'Bilinç kendi örüntülerini izleyebildiğinde dönüşüm hızlanır.',
    ],
  },
];
