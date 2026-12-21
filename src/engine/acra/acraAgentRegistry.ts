export interface AcraAgentProfile {
  id: string;
  codename: string;
  version: string;
  name: string;
  roleTitle: string;
  scope: string;
  tier: 'kapici' | 'cekim_mantik' | 'dil_anlam' | 'nicel_kod' | 'strateji';
}

export const ACRA_AGENT_PROFILES: Record<string, AcraAgentProfile> = {
  'acra-ajan-kapici': {
    id: 'acra-ajan-kapici',
    codename: 'Mizan-G',
    version: 'v6.1',
    name: 'Mizan-G · Kalite, Mantık & Cümle Hakemi',
    roleTitle: 'Zorunlu Çıkış Kapısı Denetçisi',
    scope:
      'Hiçbir yanıt bu ajandan geçmeden verilmez; yüklemsiz kırık cümleleri, konu dışı bellek sızıntılarını ve çelişkileri yakalayıp onarmadan çıkışı onaylamaz.',
    tier: 'kapici',
  },
  'acra-uzman-taramaci': {
    id: 'acra-uzman-taramaci',
    codename: 'Taramacı',
    version: 'v5.6',
    name: 'Taramacı · Hızlı Kelime Listeleme & Dağıtım Ajanı',
    roleTitle: 'Anlık Sözcük Tarama & Yetkili Dağıtımı',
    scope:
      'Metin ve kaynaklardaki kelimeleri milisaniyeler içinde kavram, özellik, eylem ve mantık/nicel sınıflarına listeler ve doğrudan yetkili uzmanlara dağıtır.',
    tier: 'dil_anlam',
  },
  'acra-uzman-sentez': {
    id: 'acra-uzman-sentez',
    codename: 'Derinöz',
    version: 'v5.6',
    name: 'Derinöz · Sentez & Doğrudan Cevap Uzmanı',
    roleTitle: 'Anlam Sentezi & Net Yanıt',
    scope:
      'Araştırma, kelime listesi ve bellek olgularını konu ilgisine göre süzer, yarım kalan kırıntıları eler ve doğrudan net Türkçe tanım kurar.',
    tier: 'dil_anlam',
  },
  'acra-uzman-yuksek-mantik': {
    id: 'acra-uzman-yuksek-mantik',
    codename: 'Kıraç',
    version: 'v5.4',
    name: 'Kıraç · Yüksek Mantık & Eşdeğerlik Uzmanı',
    roleTitle: 'Üst Düzey Mantık & Karşı-Örnek',
    scope:
      'Karşıt-olumlu yasalar, eksik kural köprüsü teşhisi, çift yönlü gerek-yeter koşul ayrımı, ters yanılgı denetimi ve karşı-örnek sınaması.',
    tier: 'cekim_mantik',
  },
  'acra-uzman-mantik': {
    id: 'acra-uzman-mantik',
    codename: 'Pusula',
    version: 'v5.2',
    name: 'Pusula · Biçimsel Mantık & Tutarlılık Uzmanı',
    roleTitle: 'Kıyas, Tersleme & Gizli Öncül',
    scope:
      'Kategorik kıyas, Modus Tollens terslemesi, seçenek eleme, gizli öncül tespiti ve çapraz kural tutarlılık matrisi.',
    tier: 'cekim_mantik',
  },
  'acra-uzman-cumle': {
    id: 'acra-uzman-cumle',
    codename: 'Sözüm',
    version: 'v5.6',
    name: 'Sözüm · Sözcük Doğrulama & Cümle İnşa Uzmanı',
    roleTitle: 'Özdeşlik & Akıcı Özne-Yüklem İnşası',
    scope:
      'Sözcüklerin biçim/kök/eş-zıt anlam özdeşliğini doğrular; Taramacı kelime haritasından yararlanarak çok katmanlı, mantıklı Türkçe cümleler kurar.',
    tier: 'dil_anlam',
  },
  'acra-uzman-anlam': {
    id: 'acra-uzman-anlam',
    codename: 'Özlem',
    version: 'v5.1',
    name: 'Özlem · Derin Anlam & Kavram Ağı Uzmanı',
    roleTitle: 'Semantik Bağlam & İlişki Çıkarımı',
    scope:
      'Semantik bellek bağlam taraması, kavramlar arası örtük ilişki bağları ve çok anlamlılık çözümlemesi.',
    tier: 'dil_anlam',
  },
  'acra-uzman-matematik': {
    id: 'acra-uzman-matematik',
    codename: 'Sayman',
    version: 'v5.3',
    name: 'Sayman · Nicel Mantık & Denklem Uzmanı',
    roleTitle: 'Sıfır-Eval Matematik & Denklem',
    scope:
      'Aritmetik, doğrusal denklem (ax+b=c), orantı, yüzde artışı/indirimi ve veri kümesi istatistik doğrulaması.',
    tier: 'nicel_kod',
  },
  'acra-uzman-strateji': {
    id: 'acra-uzman-strateji',
    codename: 'Kalkan',
    version: 'v5.0',
    name: 'Kalkan · Kök Neden & Strateji Uzmanı',
    roleTitle: 'Sistem Tanısı & Risk Önleme',
    scope:
      'Çoklu belirtileri katmanlara ayırır, doğrulama sırası ve ölçülebilir önlem adımları üretir.',
    tier: 'strateji',
  },
  'acra-uzman-dilbilgisi': {
    id: 'acra-uzman-dilbilgisi',
    codename: 'Harf',
    version: 'v5.1',
    name: 'Harf · A–Z Türkçe Dil Bilgisi Uzmanı',
    roleTitle: 'Morfoloji, Ses & Öge Çözümleme',
    scope:
      'Hece, ses olayları, fiilimsi/olumsuzluk/çatı, kök-ek ayrımı, cümle ögeleri ve yazım denetimi.',
    tier: 'dil_anlam',
  },
  'acra-uzman-python': {
    id: 'acra-uzman-python',
    codename: 'Piton',
    version: 'v5.2',
    name: 'Piton · 5’li Python Mühendislik Ekibi',
    roleTitle: 'Kod Sentezi & Statik Güvenlik',
    scope:
      'BFS/Yığın/Asal sentez, karmaşıklık analizi, statik güvenlik taraması ve otomatik birim test üretimi.',
    tier: 'nicel_kod',
  },
  'acra-uzman-kanitci': {
    id: 'acra-uzman-kanitci',
    codename: 'Kanıtçı',
    version: 'v1.0',
    name: 'Kanıtçı · Biçimsel Önerme & Doğruluk Tablosu Kanıtlayıcısı',
    roleTitle: 'AST Mantık, Totoloji & Yanılgı Kanıtı',
    scope:
      'Önerme mantığı sözdizimi ağacı, tam 2ⁿ doğruluk tablosu, mantıksal eşdeğerlik, karşı-örnek üretimi ve sonucu onaylama / öncülü yadsıma yanılgısı tespiti.',
    tier: 'cekim_mantik',
  },
  'acra-uzman-siralayici': {
    id: 'acra-uzman-siralayici',
    codename: 'Sıralayıcı',
    version: 'v1.0',
    name: 'Sıralayıcı · Kısıt Sağlama, Kıyas & Bulmaca Çözücüsü',
    roleTitle: 'Geriye İzleme CSP, Venn & Doğrucu-Yalancı',
    scope:
      'Sıralama bulmacalarını geriye izleme (backtracking) ile çözer; kategorik kıyasları (Tüm/Hiçbir/Bazı/Yalnızca) 255 Venn modelinde sınar; Doğrucu-Yalancı problemlerini kesin olarak çözer.',
    tier: 'cekim_mantik',
  },
  'acra-uzman-hesapci': {
    id: 'acra-uzman-hesapci',
    codename: 'Hesapçı',
    version: 'v1.0',
    name: 'Hesapçı · Sembolik Cebir, Geometri & Problem Çözücüsü',
    roleTitle: 'Denklem, Sistem, Kombinatorik & Doğrulama',
    scope:
      'İki taraflı/parantezli doğrusal denklemler, ikinci derece denklemler (Δ), 2×2 sistemler, EBOB/EKOK, kombinatorik, Pisagor/geometri, ters-bileşik yüzde ve Türkçe kelime problemlerini yerine koyma doğrulamasıyla çözer.',
    tier: 'nicel_kod',
  },
  'acra-uzman-sorgulayici': {
    id: 'acra-uzman-sorgulayici',
    codename: 'Sorgulayıcı',
    version: 'v1.0',
    name: 'Sorgulayıcı · Yön Duyarlı Bilgi Boşluğu & Araştırma Planlayıcısı',
    roleTitle: 'Tanım / Fayda / İşlev Ayrımı & Hedefli Arama',
    scope:
      'Tanım ile fayda/işlev/özellik/nasıl çalışır sorularını ayırır; yalnızca tanım biliniyorsa eksik yönü dürüstçe bildirip çoklu hedefli arama sorgusu üretir.',
    tier: 'dil_anlam',
  },
  'acra-uzman-zincirci': {
    id: 'acra-uzman-zincirci',
    codename: 'Zincirci',
    version: 'v1.0',
    name: 'Zincirci · Çok Adımlı Nedensellik Grafiği & Karşı-Olgusal Motor',
    roleTitle: 'En Kısa Kanıt Yolu, Döngü & Karşı-Olgusal',
    scope:
      'Kurallardan yönlü nedensellik grafiği kurar, BFS en kısa kanıt yolunu ve döngüleri bulur, geçişli eksik köprüleri doğrular ve "X olmasaydı ne olurdu?" simülasyonu yapar.',
    tier: 'cekim_mantik',
  },
};

export const SPECIALIST_CATALOG_ORDERED: AcraAgentProfile[] = [
  ACRA_AGENT_PROFILES['acra-ajan-kapici'],
  ACRA_AGENT_PROFILES['acra-uzman-sorgulayici'],
  ACRA_AGENT_PROFILES['acra-uzman-taramaci'],
  ACRA_AGENT_PROFILES['acra-uzman-sentez'],
  ACRA_AGENT_PROFILES['acra-uzman-kanitci'],
  ACRA_AGENT_PROFILES['acra-uzman-siralayici'],
  ACRA_AGENT_PROFILES['acra-uzman-zincirci'],
  ACRA_AGENT_PROFILES['acra-uzman-yuksek-mantik'],
  ACRA_AGENT_PROFILES['acra-uzman-mantik'],
  ACRA_AGENT_PROFILES['acra-uzman-hesapci'],
  ACRA_AGENT_PROFILES['acra-uzman-cumle'],
  ACRA_AGENT_PROFILES['acra-uzman-anlam'],
  ACRA_AGENT_PROFILES['acra-uzman-matematik'],
  ACRA_AGENT_PROFILES['acra-uzman-strateji'],
  ACRA_AGENT_PROFILES['acra-uzman-dilbilgisi'],
  ACRA_AGENT_PROFILES['acra-uzman-python'],
];

export function getAgentDisplayName(agentId: string): string {
  return ACRA_AGENT_PROFILES[agentId]?.name || agentId;
}

export function getAgentBadgeLabel(agentId: string): string {
  const p = ACRA_AGENT_PROFILES[agentId];
  return p ? `${p.codename} ${p.version}` : agentId;
}
