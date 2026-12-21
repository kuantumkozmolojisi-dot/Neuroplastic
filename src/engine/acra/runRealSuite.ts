import {mkdirSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {runBasliderAcra} from './basliderCore';
import {createInitialAcraMemory} from './acraMemory';
import {
  detectKnowledgeGap,
  runAutonomousKnowledgePipeline,
  WebSearchExecutor,
} from './acraKnowledgePipeline';
import {runMultiSourceWebSearch} from '../webSearchAdapters';
import {WebSourceRecord} from '../types';
import {foldTurkish} from '../turkishNlp';

interface RealTestRow {
  id: string;
  category: 'matematik' | 'mantik' | 'bulmaca' | 'nedensellik' | 'arastirma_canli' | 'arastirma_yon';
  agent: string;
  question: string;
  expected: string;
  actual: string;
  passed: boolean;
  liveNetwork?: boolean;
  durationMs: number;
}

const rows: RealTestRow[] = [];

function checkEndToEnd(
  id: string,
  category: RealTestRow['category'],
  agent: string,
  question: string,
  expected: string,
  verify: (answer: string, session: ReturnType<typeof runBasliderAcra>) => boolean,
): void {
  const t0 = Date.now();
  const session = runBasliderAcra(question, createInitialAcraMemory());
  const durationMs = Date.now() - t0;
  const answer = session.finalAnswer.replace(/\n+/g, ' | ').slice(0, 280);
  const passed = verify(session.finalAnswer, session);
  rows.push({
    id,
    category,
    agent,
    question,
    expected,
    actual: answer,
    passed,
    durationMs,
  });
}

async function runSuite(): Promise<void> {
  // ── 1. REAL HARD MATH QUESTIONS (20 problems, straight through runBasliderAcra!) ──
  checkEndToEnd(
    'MAT-01',
    'matematik',
    'Hesapçı',
    '(12 + 8) × 3 - 15 ÷ 3 işleminin sonucu kaçtır?',
    '55',
    (a) => /\b55\b/.test(a),
  );
  checkEndToEnd(
    'MAT-02',
    'matematik',
    'Hesapçı',
    '√144 + 2^5 - 6 işleminin sonucu nedir?',
    '38',
    (a) => /\b38\b/.test(a),
  );
  checkEndToEnd(
    'MAT-03',
    'matematik',
    'Hesapçı',
    '3(x - 2) = 2x + 5 denklemini çöz',
    'x = 11',
    (a) => /x\s*=\s*11\b/.test(a),
  );
  checkEndToEnd(
    'MAT-04',
    'matematik',
    'Hesapçı',
    '(x + 4) / 2 = 7 denkleminin kökü kaçtır?',
    'x = 10',
    (a) => /x\s*=\s*10\b/.test(a),
  );
  checkEndToEnd(
    'MAT-05',
    'matematik',
    'Hesapçı',
    '5x - 7 = 2x + 8 denkleminde x kaçtır?',
    'x = 5',
    (a) => /x\s*=\s*5\b/.test(a),
  );
  checkEndToEnd(
    'MAT-06',
    'matematik',
    'Hesapçı',
    'x² - 5x + 6 = 0 denkleminin kökleri nelerdir?',
    'x₁ = 2, x₂ = 3',
    (a) => /x₁\s*=\s*2/.test(a) && /x₂\s*=\s*3/.test(a),
  );
  checkEndToEnd(
    'MAT-07',
    'matematik',
    'Hesapçı',
    '2x² + 4x + 2 = 0 denkleminin çözüm kümesi nedir?',
    'Δ = 0, x = -1',
    (a) => /x\s*=\s*-1\b/.test(a),
  );
  checkEndToEnd(
    'MAT-08',
    'matematik',
    'Hesapçı',
    'x² + 2x + 5 = 0 denkleminin reel kökü var mı?',
    'reel kök yoktur (Δ = -16)',
    (a) => /reel kök yoktur/i.test(a) && /-16/.test(a),
  );
  checkEndToEnd(
    'MAT-09',
    'matematik',
    'Hesapçı',
    'x + y = 14, x - y = 4 denklem sistemini çöz',
    'x = 9, y = 5',
    (a) => /x\s*=\s*9\b/.test(a) && /y\s*=\s*5\b/.test(a),
  );
  checkEndToEnd(
    'MAT-10',
    'matematik',
    'Hesapçı',
    '2x + 3y = 13, x - y = 1 sisteminin çözümü nedir?',
    'x = 3.2, y = 2.2',
    (a) => /3\.2/.test(a) && /2\.2/.test(a),
  );
  checkEndToEnd(
    'MAT-11',
    'matematik',
    'Hesapçı',
    'EBOB(48, 180) kaçtır?',
    '12',
    (a) => /EBOB\(48,\s*180\)\s*=\s*12/.test(a),
  );
  checkEndToEnd(
    'MAT-12',
    'matematik',
    'Hesapçı',
    'EKOK(12, 18) kaçtır?',
    '36',
    (a) => /EKOK\(12,\s*18\)\s*=\s*36/.test(a),
  );
  checkEndToEnd(
    'MAT-13',
    'matematik',
    'Hesapçı',
    '360 sayısının asal çarpanları nelerdir?',
    '2 × 2 × 2 × 3 × 3 × 5',
    (a) => /2 × 2 × 2 × 3 × 3 × 5/.test(a),
  );
  checkEndToEnd(
    'MAT-14',
    'matematik',
    'Hesapçı',
    'C(10, 3) kombinasyonu kaçtır?',
    '120',
    (a) => /C\(10,\s*3\)\s*=\s*120/.test(a),
  );
  checkEndToEnd(
    'MAT-15',
    'matematik',
    'Hesapçı',
    'P(6, 3) permütasyonu kaçtır?',
    '120',
    (a) => /P\(6,\s*3\)\s*=\s*120/.test(a),
  );
  checkEndToEnd(
    'MAT-16',
    'matematik',
    'Hesapçı',
    '%20 zamla 240 TL olan ürünün eski fiyatı kaçtır?',
    '200',
    (a) => /\b200\b/.test(a),
  );
  checkEndToEnd(
    'MAT-17',
    'matematik',
    'Hesapçı',
    '100 liraya önce %20 zam sonra %20 indirim yapılırsa yeni fiyat ne olur?',
    '96 (net -%4)',
    (a) => /\b96\b/.test(a) && /-?%4/.test(a),
  );
  checkEndToEnd(
    'MAT-18',
    'matematik',
    'Hesapçı',
    'Dik kenarları 9 ve 12 olan dik üçgenin hipotenüsü kaçtır?',
    '15',
    (a) => /hipotenüsü\s*=\s*15/i.test(a),
  );
  checkEndToEnd(
    'MAT-19',
    'matematik',
    'Hesapçı',
    'Ali bir işi 6 günde, Veli 12 günde bitiriyor. İkisi birlikte kaç günde bitirir?',
    '4 gün',
    (a) => /\b4\s+gun|\b4\s+gün/i.test(a),
  );
  checkEndToEnd(
    'MAT-20',
    'matematik',
    'Hesapçı',
    '200 gram %30 şekerli su ile 300 gram %10 şekerli su karıştırılırsa yeni oran yüzde kaç olur?',
    '%18',
    (a) => /%18\b/.test(a),
  );
  checkEndToEnd(
    'MAT-21',
    'matematik',
    'Hesapçı',
    'Bir baba oğlundan 24 yaş büyüktür. 6 yıl sonra babanın yaşı oğlunun 3 katı olacağına göre bugünkü yaşları kaçtır?',
    'küçük 6, büyük 30',
    (a) => /küçük\s*=\s*6\b/i.test(a) && /büyük\s*=\s*30\b/i.test(a),
  );
  checkEndToEnd(
    'MAT-22',
    'matematik',
    'Hesapçı',
    '360 km yolu saatte 90 km hızla giden araç kaç saatte alır?',
    '4 saat',
    (a) => /\b4\s+saat/i.test(a),
  );

  // ── 2. REAL FORMAL LOGIC, TRUTH-TABLE & FALLACY TESTS (Kanıtçı) ──
  checkEndToEnd(
    'KAN-01',
    'mantik',
    'Kanıtçı',
    'P => Q, Q => R |- P => R geçerli mi?',
    'GEÇERLİ ÇIKARIM (8/8)',
    (a) => /GEÇERLİ ÇIKARIM/i.test(a),
  );
  checkEndToEnd(
    'KAN-02',
    'mantik',
    'Kanıtçı',
    'P => Q, Q |- P geçerli mi?',
    'GEÇERSİZ + Sonucu Onaylama Yanılgısı',
    (a) => /GEÇERSİZ ÇIKARIM/i.test(a) && /Sonucu Onaylama/i.test(a),
  );
  checkEndToEnd(
    'KAN-03',
    'mantik',
    'Kanıtçı',
    'P => Q, !P |- !Q geçerli mi?',
    'GEÇERSİZ + Öncülü Yadsıma Yanılgısı',
    (a) => /GEÇERSİZ ÇIKARIM/i.test(a) && /Öncülü Yadsıma/i.test(a),
  );
  checkEndToEnd(
    'KAN-04',
    'mantik',
    'Kanıtçı',
    '!(P & Q) ≡ !P | !Q',
    'MANTIKSAL EŞDEĞER (De Morgan)',
    (a) => /MANTIKSAL EŞDEĞER/i.test(a),
  );
  checkEndToEnd(
    'KAN-05',
    'mantik',
    'Kanıtçı',
    '((P => Q) & !Q) => !P totoloji midir?',
    'TOTOLOJİ',
    (a) => /TOTOLOJİ/i.test(a),
  );
  checkEndToEnd(
    'KAN-06',
    'mantik',
    'Kanıtçı',
    'Eğer yağmur yağarsa zemin ıslanır. Zemin ıslaktır, demek ki kesinlikle yağmur yağmıştır.',
    'Sonucu Onaylama Yanılgısı',
    (a) => /Sonucu Onaylama/i.test(a),
  );

  // ── 3. REAL CSP, SYLLOGISM & KNIGHTS/KNAVES PUZZLES (Sıralayıcı) ──
  checkEndToEnd(
    'SIR-01',
    'bulmaca',
    'Sıralayıcı',
    "Ali, Burak, Cem, Deniz yarışıyor. Deniz ilk sırada. Ali, Burak'tan önce bitirdi. Cem, Ali'den önce bitirdi.",
    'Deniz → Cem → Ali → Burak',
    (a) => /Deniz\s*→\s*Cem\s*→\s*Ali\s*→\s*Burak/.test(a),
  );
  checkEndToEnd(
    'SIR-02',
    'bulmaca',
    'Sıralayıcı',
    'A: "İkimiz de yalancıyız." B hiçbir şey söylemiyor. Kim doğrucu kim yalancı?',
    'A=Yalancı, B=Doğrucu',
    (a) => /A=Yalancı/i.test(a) && /B=Doğrucu/i.test(a),
  );
  checkEndToEnd(
    'SIR-03',
    'bulmaca',
    'Sıralayıcı',
    "Tüm insanlar ölümlüdür. Bazı canlılar insandır. O halde bazı canlılar ölümlüdür.",
    'GEÇERLİ KİYAS (AII)',
    (a) => /GEÇERLİ KİYAS/i.test(a),
  );
  checkEndToEnd(
    'SIR-04',
    'bulmaca',
    'Sıralayıcı',
    "Tüm kediler hayvandır. Tüm köpekler hayvandır. O halde tüm kediler köpektir.",
    'GEÇERSİZ KİYAS (AAA dağıtılmamış orta terim)',
    (a) => /GEÇERSİZ KİYAS/i.test(a),
  );

  // ── 4. MULTI-HOP CAUSAL CHAIN, COUNTERFACTUAL & PUSULA/KIRAÇ BUG CHECKS ──
  checkEndToEnd(
    'ZIN-01',
    'nedensellik',
    'Zincirci',
    'Şiddetli yağmur yağarsa nehir taşar. Nehir taşarsa köprü kapanır. Köprü kapanırsa trafik durur. Şiddetli yağmur yağdı.',
    '3 adımlı zincir + trafik durur',
    (a) => /trafik/i.test(foldTurkish(a)) && (/→/.test(a) || /zincir/i.test(foldTurkish(a))),
  );
  checkEndToEnd(
    'ZIN-02',
    'nedensellik',
    'Zincirci',
    'Yağmur yağarsa zemin ıslanır. Zemin ıslanırsa araç kayar. Yağmur olmasaydı ne olurdu?',
    'Karşı-olgusal: zemin ıslanmaz, araç kaymaz',
    (a) => /karşı-olgusal/i.test(a) && /zemin/i.test(foldTurkish(a)),
  );
  checkEndToEnd(
    'PUS-01',
    'mantik',
    'Pusula',
    'Sokrates bir insandır. Sokrates bir insan değildir.',
    'Tam 1 çelişki çifti (çift sayım yok!)',
    (_a, s) => {
      const pusula = s.specialistContributions.find((c) => c.agentId === 'acra-uzman-mantik');
      const line = pusula?.findings.find((f) => f.includes('doğrudan karşıt')) || '';
      return /\b1\s+doğrudan karşıt/.test(line) && !s.audit.passed;
    },
  );
  checkEndToEnd(
    'YAZ-01',
    'nedensellik',
    'Kıraç',
    'Ağaç kesilirse toprak aşınır. Toprak aşınırsa sel oluşur. Sel oluşursa yollar kapanır.',
    'Geçişli zincirde yanlış "Eksik Köprü" uyarısı yok',
    (_a, s) => {
      const kirac = s.specialistContributions.find((c) => c.agentId === 'acra-uzman-yuksek-mantik');
      return !kirac?.findings.some((f) => f.includes('Eksik Köprü'));
    },
  );

  // ── 5. LIVE END-TO-END RESEARCH TEST ("Ayva nedir?" & "Zeytinyağı nedir?") ──
  const liveSearchProbe = await runMultiSourceWebSearch('Ayva', ['wikipedia_tr', 'wikipedia_en']);
  const hasLiveNetwork = liveSearchProbe.sources.length > 0;
  console.log(
    `\n[Canlı Web Yoklaması] tr.wikipedia.org erişimi: ${
      hasLiveNetwork
        ? `AÇIK (${liveSearchProbe.sources.length} kaynak: ${liveSearchProbe.sources[0].title})`
        : `KAPALI/ENGEL (${liveSearchProbe.errors.join('; ') || 'kaynak dönmedi'})`
    }`,
  );

  if (hasLiveNetwork) {
    const t0 = Date.now();
    const ayvaTrace = await runAutonomousKnowledgePipeline('Ayva nedir?', createInitialAcraMemory());
    rows.push({
      id: 'WEB-01',
      category: 'arastirma_canli',
      agent: 'Sorgulayıcı+Depo+Doğrulama+Derinöz+Mizan-G',
      question: 'Ayva nedir?',
      expected: 'Bilinmiyor → Canlı web → Doğrula → Teslim → Tam Türkçe tanım',
      actual: `${ayvaTrace.phase} | Teslim: ${ayvaTrace.deliveredToAgentName} | Yanıt: ${ayvaTrace.synthesizedKnowledgeAnswer.replace(/\n+/g, ' ')}`.slice(0, 280),
      passed:
        ayvaTrace.phase === 'bilinmeyen_arastirildi' &&
        ayvaTrace.sourcesFound.length > 0 &&
        (ayvaTrace.depotManifest?.deliveredCount || 0) > 0 &&
        /ayva/i.test(foldTurkish(ayvaTrace.synthesizedKnowledgeAnswer)) &&
        !/province|alborz|cydonia oblonga\)\./i.test(ayvaTrace.synthesizedKnowledgeAnswer),
      liveNetwork: true,
      durationMs: Date.now() - t0,
    });

    const t1 = Date.now();
    const elmaDefTrace = await runAutonomousKnowledgePipeline('Elma nedir?', createInitialAcraMemory());
    rows.push({
      id: 'WEB-02',
      category: 'arastirma_canli',
      agent: 'Sorgulayıcı+Depo+Doğrulama+Derinöz+Mizan-G',
      question: 'Elma nedir?',
      expected: 'Bilinmiyor → Canlı web → Teslim → Tam Türkçe tanım',
      actual: `${elmaDefTrace.phase} | Teslim: ${elmaDefTrace.deliveredToAgentName} | Yanıt: ${elmaDefTrace.synthesizedKnowledgeAnswer.replace(/\n+/g, ' ')}`.slice(0, 280),
      passed:
        elmaDefTrace.phase === 'bilinmeyen_arastirildi' &&
        (elmaDefTrace.depotManifest?.deliveredCount || 0) > 0 &&
        /elma/i.test(foldTurkish(elmaDefTrace.synthesizedKnowledgeAnswer)),
      liveNetwork: true,
      durationMs: Date.now() - t1,
    });
  } else {
    // Realistic noisy Wikipedia TR excerpt test (clearly marked offline simulation!)
    const noisyExecutor: WebSearchExecutor = async (query) => {
      const fq = foldTurkish(query);
      if (fq.includes('ayva')) {
        const srcs: WebSourceRecord[] = [
          {
            id: 'sim-offtopic',
            title: 'Alborz Province',
            url: 'https://example.org/alborz',
            adapter: 'wikipedia_en',
            kind: 'ansiklopedi',
            excerpt: 'Alborz is a province of Iran.',
            credibilityScore: 90,
            credibilityNote: 'açık ansiklopedi · test kaynağı',
            outdated: false,
            retrievedAt: Date.now(),
            depth: 'genis_metin',
          },
          {
            id: 'sim-ayva',
            title: 'Ayva',
            url: 'https://tr.wikipedia.org/wiki/Ayva',
            adapter: 'wikipedia_tr',
            kind: 'ansiklopedi',
            excerpt:
              'Ayva (Cydonia oblonga). Ayva, gülgiller familyasından sarı renkli ve sert yapılı bir meyve türüdür. Bu meyve lif, C vitamini ve antioksidan açısından oldukça zengindir. Genellikle komposto, reçel ve marmelat yapımında tüketilir.',
            credibilityScore: 92,
            credibilityNote: 'açık ansiklopedi · test kaynağı',
            outdated: false,
            retrievedAt: Date.now(),
            depth: 'genis_metin',
          },
        ];
        return {sources: srcs, errors: []};
      }
      if (fq.includes('elma') && fq.includes('fayda')) {
        return {
          sources: [
            {
              id: 'sim-elma-benefit',
              title: 'Elma faydaları',
              url: 'https://tr.wikipedia.org/wiki/Elma',
              adapter: 'wikipedia_tr',
              kind: 'ansiklopedi',
              excerpt:
                'Elma, yüksek lif içeriği sayesinde sindirim sistemini destekler ve uzun süre tokluk sağlar. Ayrıca C vitamini ve antioksidanlar ile bağışıklık sistemini güçlendirir.',
              credibilityScore: 90,
              credibilityNote: 'açık ansiklopedi · test kaynağı',
              outdated: false,
              retrievedAt: Date.now(),
              depth: 'genis_metin',
            },
          ],
          errors: [],
        };
      }
      return {
        sources: [
          {
            id: 'sim-elma',
            title: 'Elma',
            url: 'https://tr.wikipedia.org/wiki/Elma',
            adapter: 'wikipedia_tr',
            kind: 'ansiklopedi',
            excerpt: 'Elma, gülgiller familyasından yenilebilir bir meyvedir.',
            credibilityScore: 90,
            credibilityNote: 'açık ansiklopedi · test kaynağı',
            outdated: false,
            retrievedAt: Date.now(),
            depth: 'genis_metin',
          },
        ],
        errors: [],
      };
    };

    const t0 = Date.now();
    const ayvaOff = await runAutonomousKnowledgePipeline('Ayva nedir?', createInitialAcraMemory(), {
      searchExecutor: noisyExecutor,
    });
    rows.push({
      id: 'WEB-01',
      category: 'arastirma_canli',
      agent: 'Sorgulayıcı+Depo+Doğrulama+Derinöz+Mizan-G',
      question: 'Ayva nedir? (çevrimdışı gürültülü kaynak testi)',
      expected: 'Alborz/fragment elenir → Ayva tanımı teslim edilir',
      actual: `${ayvaOff.phase} | ${ayvaOff.synthesizedKnowledgeAnswer.replace(/\n+/g, ' ')}`.slice(0, 280),
      passed:
        ayvaOff.phase === 'bilinmeyen_arastirildi' &&
        /ayva/i.test(foldTurkish(ayvaOff.synthesizedKnowledgeAnswer)) &&
        !/alborz|province|cydonia oblonga\)\./i.test(ayvaOff.synthesizedKnowledgeAnswer),
      liveNetwork: false,
      durationMs: Date.now() - t0,
    });
  }

  // ── 6. ASPECT SEPARATION TEST: Knowing "Elma nedir?" must NOT fake knowing "Elma ne işe yarar?" ──
  const memWithElmaDefOnly = createInitialAcraMemory();
  memWithElmaDefOnly.semantic.facts.push({
    id: 'seed-elma-def',
    subject: 'elma',
    relation: 'definition_fact',
    object: 'Elma, gülgiller familyasından bir meyvedir.',
    polarity: 1,
    quantifier: 'tekil',
    rawText: 'Elma, gülgiller familyasından bir meyvedir.',
    source: 'semantik_bellek',
    evidenceIds: ['src:wiki-elma', 'https://tr.wikipedia.org/wiki/Elma', 'topic:elma', 'aspect:tanim'],
    confidence: 0.92,
    auditStatus: 'onaylandi',
  });
  const tAsp = Date.now();
  const gapForBenefit = detectKnowledgeGap('Elma ne işe yarar?', memWithElmaDefOnly);
  const benefitExecutor: WebSearchExecutor = async (query) => {
    if (foldTurkish(query).includes('fayda')) {
      return {
        sources: [
          {
            id: 'src-elma-fayda',
            title: 'Elma faydaları',
            url: 'https://example.tr/elma-faydalari',
            adapter: 'wikipedia_tr',
            kind: 'ansiklopedi',
            excerpt:
              'Elma, lif içeriği sayesinde sindirim sistemini düzenler ve bağırsak sağlığını korur. Ayrıca C vitamini ve antioksidanları ile bağışıklık sistemini destekler.',
            credibilityScore: 91,
            credibilityNote: 'açık ansiklopedi · test kaynağı',
            outdated: false,
            retrievedAt: Date.now(),
            depth: 'genis_metin',
          },
        ],
        errors: [],
      };
    }
    return {
      sources: [
        {
          id: 'src-elma-base',
          title: 'Elma',
          url: 'https://tr.wikipedia.org/wiki/Elma',
          adapter: 'wikipedia_tr',
          kind: 'ansiklopedi',
          excerpt: 'Elma, gülgiller familyasından yenilebilir bir meyvedir.',
          credibilityScore: 92,
          credibilityNote: 'açık ansiklopedi · test kaynağı',
          outdated: false,
          retrievedAt: Date.now(),
          depth: 'genis_metin',
        },
      ],
      errors: [],
    };
  };
  const benefitTrace = await runAutonomousKnowledgePipeline('Elma ne işe yarar?', memWithElmaDefOnly, {
    searchExecutor: benefitExecutor,
  });
  rows.push({
    id: 'YON-01',
    category: 'arastirma_yon',
    agent: 'Sorgulayıcı+Depo+Derinöz+Mizan-G',
    question: 'Elma ne işe yarar? (bellekte yalnızca tanımı varken)',
    expected: 'Eksik yönü dürüstçe bildir → "Elma faydaları" araştır → fayda cümlesini öne çıkar',
    actual: `Gap: ${Boolean(gapForBenefit?.isUnknown)} | ${benefitTrace.ignoranceReport?.honestStatement || ''} | Yanıt: ${benefitTrace.synthesizedKnowledgeAnswer.replace(/\n+/g, ' ')}`.slice(0, 280),
    passed:
      Boolean(gapForBenefit?.isUnknown) &&
      benefitTrace.phase === 'bilinmeyen_arastirildi' &&
      /sindirim|lif|bagisiklik/i.test(foldTurkish(benefitTrace.synthesizedKnowledgeAnswer)),
    durationMs: Date.now() - tAsp,
  });

  const gapForBenefitsPlural = detectKnowledgeGap('Elmanın faydaları nelerdir?', memWithElmaDefOnly);
  rows.push({
    id: 'YON-02',
    category: 'arastirma_yon',
    agent: 'Sorgulayıcı',
    question: 'Elmanın faydaları nelerdir? (bellekte yalnızca tanımı varken)',
    expected: 'Tanımı biliyorum ama faydalarını bilmiyorum → araştırma tetiklenmeli',
    actual: gapForBenefitsPlural?.honestStatement || 'NULL (HATA: bildiğini sandı!)',
    passed:
      Boolean(gapForBenefitsPlural?.isUnknown) &&
      gapForBenefitsPlural?.targetConceptKey === 'elma' &&
      /faydaları|işlevi/i.test(gapForBenefitsPlural?.honestStatement || ''),
    durationMs: 1,
  });

  // ── Report ──
  const passedCount = rows.filter((r) => r.passed).length;
  const totalCount = rows.length;
  const rate = ((passedCount / totalCount) * 100).toFixed(1);

  console.log(`\n=== GERÇEK UÇTAN UCA TEST RAPORU: ${passedCount}/${totalCount} (%${rate}) ===\n`);
  for (const r of rows) {
    console.log(
      `${r.passed ? 'PASS' : 'FAIL'} [${r.id}] (${r.agent}) ${r.question}\n   Beklenen: ${r.expected}\n   Gerçek:   ${r.actual}\n`,
    );
  }

  const byCat = new Map<string, {pass: number; total: number}>();
  for (const r of rows) {
    const cur = byCat.get(r.category) || {pass: 0, total: 0};
    cur.total += 1;
    if (r.passed) cur.pass += 1;
    byCat.set(r.category, cur);
  }
  console.log('--- Kategori Özeti ---');
  for (const [cat, stat] of byCat.entries()) {
    console.log(`  ${cat}: ${stat.pass}/${stat.total}`);
  }

  mkdirSync(resolve('artifacts'), {recursive: true});
  writeFileSync(
    resolve('artifacts/real-reasoning-report.json'),
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        liveNetworkAvailable: hasLiveNetwork,
        passedCount,
        totalCount,
        passRatePercent: Number(rate),
        rows,
      },
      null,
      2,
    ),
    'utf-8',
  );

  if (passedCount !== totalCount) {
    process.exitCode = 1;
  }
}

runSuite().catch((err) => {
  console.error(err);
  process.exit(1);
});
