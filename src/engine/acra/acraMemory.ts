import {
  AcraAuditReport,
  AcraEpisode,
  AcraMemoryState,
  AcraProceduralStrategy,
  AcraProposition,
  AcraRule,
} from './types';

const ACRA_DB_NAME = 'baslider_acra_memory_v1';
const ACRA_DB_VERSION = 1;
const ACRA_STORE = 'acra_memory';
const ACRA_KEY = 'primary';
const ACRA_LS_KEY = 'baslider_acra_memory_ls_v1';

const DEFAULT_PROCEDURAL_STRATEGIES: AcraProceduralStrategy[] = [
  {
    id: 'strat-deduction-chain',
    name: 'Çok Adımlı Tümdengelim + Denetim',
    triggerIntent: 'cikarim_sorgusu',
    description: 'Verilen kural ve önermeleri semantik bellekle birleştirip ileri zincirleme çıkarım yapar, ardından çelişki denetler.',
    weight: 0.78,
    usageCount: 0,
    successCount: 0,
    failureCount: 0,
    lastUpdatedAt: 1,
  },
  {
    id: 'strat-abduction-hypothesis',
    name: 'Abdüktif Kök Neden & Hipotez Elemesi',
    triggerIntent: 'neden_aciklama',
    description: 'Gözlemlenen etkilerden birden çok rakip neden hipotezi üretir ve kanıtlarla eleyerek en tutarlı açıklamayı seçer.',
    weight: 0.75,
    usageCount: 0,
    successCount: 0,
    failureCount: 0,
    lastUpdatedAt: 1,
  },
  {
    id: 'strat-grammar-syntax',
    name: 'A–Z Türkçe Morfoloji & Anlam Köprüsü',
    triggerIntent: 'dilbilgisi',
    description: 'Dil bilgisi çözümlemesini önerme ve cümle ögesi çıkarımıyla birleştirip imla ve yapısal boşlukları sınar.',
    weight: 0.82,
    usageCount: 0,
    successCount: 0,
    failureCount: 0,
    lastUpdatedAt: 1,
  },
  {
    id: 'strat-python-audit',
    name: '5’li Python Sentezi & Güvenlik Denetimi',
    triggerIntent: 'kod_muhendisligi',
    description: 'Python uzman zincirinin çıktısını bağımsız güvenlik ve mantık denetçisinden geçirerek doğrular.',
    weight: 0.8,
    usageCount: 0,
    successCount: 0,
    failureCount: 0,
    lastUpdatedAt: 1,
  },
  {
    id: 'strat-high-logic',
    name: 'Yüksek Mantık, Karşıt Olumlu & Eksik Öncül Köprüsü',
    triggerIntent: 'dogrulama',
    description: 'Tümel kuralların karşıt olumlu eşdeğerliğini kurar, zincirleme kural boşluklarını tespit eder ve karşı-örnek sınaması yapar.',
    weight: 0.84,
    usageCount: 0,
    successCount: 0,
    failureCount: 0,
    lastUpdatedAt: 1,
  },
  {
    id: 'strat-sentence-builder',
    name: 'Sözcük Özdeşliği & Türkçe Cümle İnşası',
    triggerIntent: 'dilbilgisi',
    description: 'Sözcüklerin biçim/kök/anlam eşdeğerliğini doğrular ve Özne–Tümleç–Yüklem uyumuyla Türkçe cümle kalıpları öğrenir.',
    weight: 0.83,
    usageCount: 0,
    successCount: 0,
    failureCount: 0,
    lastUpdatedAt: 1,
  },
  {
    id: 'strat-general-synthesis',
    name: 'Dengeli Çoklu Uzman + Tümevarım Stratejisi',
    triggerIntent: 'genel',
    description: 'Tüm uzmanları ortak çalışma alanına çağırır, hem tümdengelim hem tümevarım çalıştırır ve denetçi süzgecinden geçirir.',
    weight: 0.72,
    usageCount: 0,
    successCount: 0,
    failureCount: 0,
    lastUpdatedAt: 1,
  },
];

// Core verified baseline semantic axioms for autonomous deduction & contradiction checks
const SEED_SEMANTIC_RULES: AcraRule[] = [
  {
    id: 'seed-rule-memeli',
    kind: 'taksonomi',
    antecedent: {relation: 'is_a', object: 'memeli', polarity: 1},
    consequent: {relation: 'has_property', object: 'sicakkanlidir', polarity: 1},
    rawText: 'Tüm memeliler sıcakkanlıdır.',
    source: 'semantik_bellek',
    supportCount: 3,
    confidence: 0.96,
    auditStatus: 'onaylandi',
  },
  {
    id: 'seed-rule-canli',
    kind: 'taksonomi',
    antecedent: {relation: 'is_a', object: 'canli', polarity: 1},
    consequent: {relation: 'requires', object: 'enerji kullanir', polarity: 1},
    rawText: 'Tüm canlılar enerji kullanır.',
    source: 'semantik_bellek',
    supportCount: 3,
    confidence: 0.96,
    auditStatus: 'onaylandi',
  },
  {
    id: 'seed-rule-yagmur-toprak',
    kind: 'nedensellik',
    antecedent: {relation: 'occurs', object: 'yagmur yagar', polarity: 1},
    consequent: {relation: 'has_state', object: 'zemin islanir', polarity: 1},
    rawText: 'Yağmur yağarsa zemin ıslanır.',
    source: 'semantik_bellek',
    supportCount: 3,
    confidence: 0.92,
    auditStatus: 'onaylandi',
  },
  {
    id: 'seed-rule-firtina-elektrik',
    kind: 'nedensellik',
    antecedent: {relation: 'occurs', object: 'siddetli firtina cikar', polarity: 1},
    consequent: {relation: 'has_state', object: 'elektrik kesilir', polarity: 1},
    rawText: 'Şiddetli fırtına çıkarsa elektrik kesilebilir.',
    source: 'semantik_bellek',
    supportCount: 2,
    confidence: 0.85,
    auditStatus: 'onaylandi',
  },
  {
    id: 'seed-rule-sunucu-ram',
    kind: 'nedensellik',
    antecedent: {relation: 'occurs', object: 'bellek sizintisi olusur', polarity: 1},
    consequent: {relation: 'has_state', object: 'sunucu yavaslar', polarity: 1},
    rawText: 'Bellek sızıntısı oluşursa sunucu yavaşlar.',
    source: 'semantik_bellek',
    supportCount: 3,
    confidence: 0.9,
    auditStatus: 'onaylandi',
  },
  {
    id: 'seed-rule-disk-hata',
    kind: 'nedensellik',
    antecedent: {relation: 'occurs', object: 'disk dolar', polarity: 1},
    consequent: {relation: 'has_state', object: 'servis hata verir', polarity: 1},
    rawText: 'Disk dolarsa servis hata verir.',
    source: 'semantik_bellek',
    supportCount: 3,
    confidence: 0.91,
    auditStatus: 'onaylandi',
  },
  {
    id: 'seed-rule-su-kaynama',
    kind: 'esik',
    antecedent: {subject: 'sicaklik', relation: '>', object: '100', polarity: 1},
    consequent: {relation: 'has_state', object: 'su kaynar', polarity: 1},
    threshold: {variable: 'sicaklik', op: '>=', limit: 100},
    rawText: 'Sıcaklık 100 derece ve üzerindeyse su kaynar.',
    source: 'semantik_bellek',
    supportCount: 4,
    confidence: 0.98,
    auditStatus: 'onaylandi',
  },
];

export function createInitialAcraMemory(): AcraMemoryState {
  return {
    version: 1,
    working: {
      lastSessionId: null,
      activeGoal: null,
      focusEntities: [],
      pendingGapCount: 0,
      lastCycleCount: 0,
    },
    episodic: [],
    semantic: {
      facts: [],
      rules: SEED_SEMANTIC_RULES.map((r) => ({...r})),
    },
    procedural: DEFAULT_PROCEDURAL_STRATEGIES.map((s) => ({...s})),
    updatedAt: Date.now(),
  };
}

/**
 * Hard Integrity Guard (Rule #6):
 * NEVER writes unverified or rejected facts/rules into Semantic Memory.
 * Only items explicitly approved inside the Independent Auditor report can enter semantic memory.
 */
export function commitVerifiedToSemanticMemory(
  prevMemory: AcraMemoryState,
  candidateFacts: AcraProposition[],
  candidateRules: AcraRule[],
  audit: AcraAuditReport,
): {nextSemantic: AcraMemoryState['semantic']; promotedFacts: number; promotedRules: number} {
  const approvedSet = new Set(audit.approvedIds);
  const nextFacts = [...prevMemory.semantic.facts];
  const nextRules = [...prevMemory.semantic.rules];
  let promotedFacts = 0;
  let promotedRules = 0;

  for (const f of candidateFacts) {
    if (f.auditStatus !== 'onaylandi' && !approvedSet.has(f.id)) continue;
    if (f.evidenceIds.length === 0) continue; // Rule #5: every fact must keep evidence

    const contradiction = nextFacts.some(
      (sf) =>
        sf.subject === f.subject &&
        sf.relation === f.relation &&
        sf.object === f.object &&
        sf.polarity !== f.polarity,
    );
    if (contradiction) continue;

    const already = nextFacts.some(
      (sf) =>
        sf.subject === f.subject &&
        sf.relation === f.relation &&
        sf.object === f.object &&
        sf.polarity === f.polarity,
    );
    if (!already) {
      nextFacts.push({...f, auditStatus: 'onaylandi', source: 'semantik_bellek'});
      promotedFacts += 1;
    }
  }

  for (const r of candidateRules) {
    if (r.auditStatus !== 'onaylandi' && !approvedSet.has(r.id)) continue;
    const dup = nextRules.some(
      (sr) =>
        sr.antecedent.object === r.antecedent.object &&
        sr.consequent.object === r.consequent.object &&
        sr.consequent.polarity === r.consequent.polarity,
    );
    if (!dup) {
      nextRules.push({...r, auditStatus: 'onaylandi', source: 'semantik_bellek'});
      promotedRules += 1;
    }
  }

  return {
    nextSemantic: {
      facts: nextFacts.slice(-300),
      rules: nextRules.slice(-150),
    },
    promotedFacts,
    promotedRules,
  };
}

export function appendEpisodeToMemory(
  memory: AcraMemoryState,
  episode: AcraEpisode,
): AcraEpisode[] {
  return [episode, ...memory.episodic].slice(0, 80);
}

function openAcraDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(ACRA_DB_NAME, ACRA_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(ACRA_STORE)) {
          db.createObjectStore(ACRA_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadAcraMemoryFromIndexedDB(): Promise<AcraMemoryState> {
  const fallback = (): AcraMemoryState => {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(ACRA_LS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as AcraMemoryState;
          if (parsed && parsed.version === 1 && parsed.semantic && parsed.procedural) {
            return parsed;
          }
        }
      }
    } catch {
      // ignore
    }
    return createInitialAcraMemory();
  };

  const db = await openAcraDb();
  if (!db) return fallback();

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ACRA_STORE, 'readonly');
      const req = tx.objectStore(ACRA_STORE).get(ACRA_KEY);
      req.onsuccess = () => {
        const res = req.result as AcraMemoryState | undefined;
        if (res && res.version === 1 && res.semantic && res.procedural) {
          resolve(res);
        } else {
          resolve(fallback());
        }
      };
      req.onerror = () => resolve(fallback());
    } catch {
      resolve(fallback());
    }
  });
}

export async function saveAcraMemoryToIndexedDB(state: AcraMemoryState): Promise<boolean> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ACRA_LS_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore storage limits
  }
  const db = await openAcraDb();
  if (!db) return true;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ACRA_STORE, 'readwrite');
      tx.objectStore(ACRA_STORE).put(state, ACRA_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
