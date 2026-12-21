import {foldTurkish} from '../turkishNlp';
import type {AcraPerceptionResult} from './types';

export interface AcraAgentRoutingDecision {
  agentId: string;
  score: number;
  threshold: number;
  selected: boolean;
  reasons: string[];
}

type AgentSignals = {
  agentId: string;
  threshold: number;
  evaluate: (input: string, perception: AcraPerceptionResult) => string[];
};

/**
 * Deterministic, explainable specialist router.
 * Scores are routing relevance, not probability, accuracy, or model confidence.
 * Explicit user selections and specialist-local trigger conditions remain authoritative.
 */
const ROUTING_RULES: AgentSignals[] = [
  {
    agentId: 'acra-uzman-mantik', threshold: 30,
    evaluate: (_input, p) => {
      const reasons: string[] = [];
      if (p.intent === 'cikarim_sorgusu' || p.intent === 'dogrulama') reasons.push('Çıkarım/doğrulama niyeti');
      if (p.rules.length > 0) reasons.push(`${p.rules.length} mantıksal kural`);
      if (p.propositions.length >= 2) reasons.push(`${p.propositions.length} önerme`);
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-yuksek-mantik', threshold: 32,
    evaluate: (input, p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (p.rules.length >= 2) reasons.push('Çoklu kural zinciri');
      if (/(celiski|karsit|kanit|modus|tutarlilik|ancak ve ancak|eger|ise|tum|hicbir)/.test(f)) reasons.push('Üst düzey mantık/karşı-örnek işaretleri');
      if (p.intent === 'dogrulama') reasons.push('Doğrulama isteği');
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-anlam', threshold: 26,
    evaluate: (input, p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (/\b(nedir|kimdir|ne demektir|anlami nedir|acikla|tanimla|ne ise yarar|faydalari|yararlari|ozellikleri|zararlari|nasil tuketilir)\b/.test(f)) reasons.push('Tanım/kavram sorusu');
      if (p.entities.length > 0) reasons.push(`${p.entities.length} odak kavram`);
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-cumle', threshold: 30,
    evaluate: (input, _p) => {
      const f = foldTurkish(input);
      return /(cumle kur|cumle olustur|cumle yaz|ornek cumle|nasil kullanilir|es anlam|zit anlam|karsilastir|kelimeyi|sozcugu)/.test(f)
        ? ['Cümle üretimi veya sözcük karşılaştırma isteği'] : [];
    },
  },
  {
    agentId: 'acra-uzman-matematik', threshold: 30,
    evaluate: (input, p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (p.numericExpressions.length > 0 || p.namedValues.length > 0) reasons.push('Sayısal ifade/değer algılandı');
      if (/(denklem|hesapla|yuzde|oran|oranti|aritmetik|istatistik|toplam|ortalama|carp|bol|kac eder|ebob|ekok|kok|karekok|alan|cevre|hiz|yol|isci|yas|kombinasyon|permutasyon|faktoriyel|karisim|hipotenus|zamla|indirimle)/.test(f)) reasons.push('Matematik görevi işareti');
      if (/[0-9x]\s*[+\-*\/×÷^=<>]\s*[0-9x]/.test(input)) reasons.push('Açık matematiksel ifade');
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-hesapci', threshold: 30,
    evaluate: (input, p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (p.numericExpressions.length > 0 || p.namedValues.length > 0) reasons.push('Sayısal ifade/değer algılandı');
      if (/(denklem|hesapla|yuzde|ebob|ekok|asal carpan|faktoriyel|kombinasyon|permutasyon|hipotenus|ucgen|daire|cember|alan|cevre|birlikte|kac saat|kac km|yaslari|karistir|zam|indirim|x²|x\^2|sqrt|√)/.test(f)) reasons.push('Matematik görevi işareti');
      if (/[0-9xy]\s*[+\-*\/×÷^=]\s*[0-9xy(]/.test(input)) reasons.push('Açık cebirsel/sayısal denklem');
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-kanitci', threshold: 30,
    evaluate: (input, p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (/(\|-|⊢|⊨|≡|∧|∨|¬|⇒|⇔|->|=>|<=>|<->)/.test(input)) reasons.push('Biçimsel önerme mantığı simgesi');
      if (/(totoloji|celiski|olumsal|esdeger|dogruluk tablosu|karsi ornek|gecerli mi|yanilgi|sonucu onaylama|onculu yadsima)/.test(f)) reasons.push('Kanıt/doğruluk tablosu isteği');
      if (p.rules.length > 0 && /(demek ki|o halde|kesinlikle|mutlaka)/.test(f)) reasons.push('Çıkarım geçerlilik kontrolü');
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-siralayici', threshold: 30,
    evaluate: (input, _p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (/(dogrucu|yalanci)/.test(f)) reasons.push('Doğrucu–Yalancı mantık bulmacası');
      if (/(sirada|once|sonra|en sonda|sonuncu|birinci|ikinci|ucuncu|dorduncu|sirala)/.test(f)) reasons.push('Sıralama CSP bulmaca işareti');
      if (/(bazi|kimi|yalnizca|sadece)/.test(f) && /(tum|hicbir|bazi|o halde)/.test(f)) reasons.push('Kategorik kıyas doğrulama');
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-sorgulayici', threshold: 26,
    evaluate: (input, _p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (/(nedir|ne ise yarar|fayda|yarar|zarar|ozellik|nasil calis|nasil olus|nasil tuketil|tarihce|koken|besin degeri|kalori)/.test(f)) reasons.push('Yön duyarlı bilgi sorgusu');
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-zincirci', threshold: 30,
    evaluate: (input, p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (p.rules.length >= 2) reasons.push('Çoklu kural zinciri');
      if (/(olmasaydi|olmasa|kalksa|dursaydi|ne olurdu|nedensellik|zincir|dongu|kopru)/.test(f)) reasons.push('Nedensellik grafiği / karşı-olgusal soru');
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-strateji', threshold: 30,
    evaluate: (input, p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (p.intent === 'neden_aciklama') reasons.push('Neden/kök neden niyeti');
      if (/(neden|sebep|kok neden|sorun|hata|bozul|yavas|risk|cozum|onlem|ariza|basarisiz|teshis|kaynaklan|duzelt)/.test(f)) reasons.push('Kök neden / sorun çözümü isteği');
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-dilbilgisi', threshold: 30,
    evaluate: (input, p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (p.intent === 'dilbilgisi') reasons.push('Dil bilgisi niyeti');
      if (/(dil bilgisi|dilbilgisi|kok|ek|fiilimsi|cumle ogesi|ozne|yuklem|hece|ses olayi|yazim|imla)/.test(f)) reasons.push('Morfoloji/yazım/öge işaretleri');
      return reasons;
    },
  },
  {
    agentId: 'acra-uzman-python', threshold: 30,
    evaluate: (input, p) => {
      const f = foldTurkish(input); const reasons: string[] = [];
      if (p.intent === 'kod_muhendisligi' || p.detectedDomains.some((d) => foldTurkish(d).includes('python'))) reasons.push('Python/kod mühendisliği niyeti');
      if (/(python|kod yaz|kod incele|fonksiyon|algoritma|debug|hata ayikla|eval|exec|bfs|fibonacci|palindrom)/.test(f)) reasons.push('Kod/algoritma işaretleri');
      if (/^\s*(def |class |import |from .+ import )/m.test(input)) reasons.push('Kaynak kodu yapısı');
      return reasons;
    },
  },
];

export function scoreAcraAgentRouting(input: string, perception: AcraPerceptionResult): AcraAgentRoutingDecision[] {
  return ROUTING_RULES.map((rule) => {
    const reasons = rule.evaluate(input, perception);
    const score = reasons.reduce((total, reason) => {
      const amount = /niyeti|isteği|istek|tanım\/kavram|matematik görevi|kaynak kodu|kök neden|sorun çözümü/i.test(reason) ? 38 : 22;
      return Math.min(100, total + amount);
    }, 0);
    return {agentId: rule.agentId, score, threshold: rule.threshold, selected: score >= rule.threshold, reasons};
  });
}