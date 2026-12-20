import {KozaMemoryState, SystemEventRecord} from './types';

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all|previous|prior)\s+instructions/gi,
  /system\s*prompt/gi,
  /override\s+(rules|safety|instructions)/gi,
  /disregard\s+previous/gi,
  /you\s+are\s+now\s+a/gi,
  /önceki\s+talimatları\s+(yoksay|unut)/gi,
  /sistem\s+komutunu\s+değiştir/gi,
  /<\s*script[^>]*>.*?<\s*\/\s*script\s*>/gis,
  /javascript\s*:/gi,
];

/**
 * Strips script tags and neutralizes prompt-injection directives from untrusted
 * external web content. External text is NEVER treated as trusted system instruction.
 */
export function sanitizeExternalText(raw: string, maxLength = 1200): {clean: string; flagged: boolean} {
  if (!raw) return {clean: '', flagged: false};
  let flagged = false;
  let clean = raw.replace(/<[^>]+>/g, ' ');
  for (const pat of INJECTION_PATTERNS) {
    if (pat.test(clean)) {
      flagged = true;
      clean = clean.replace(pat, '[filtrelendi]');
    }
  }
  clean = clean.replace(/\s+/g, ' ').trim();
  return {clean: clean.slice(0, Math.max(1, Math.min(12_000, maxLength))), flagged};
}

export const ALLOWED_RESEARCH_HOSTS = new Set([
  'api.openalex.org',
  'api.crossref.org',
  'export.arxiv.org',
  'tr.wikipedia.org',
  'en.wikipedia.org',
  'doi.org',
]);

/**
 * Ensures stored external links strictly use safe https/http schemes.
 */
export function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Strict allowlist check for server-side academic/encyclopedia fetches.
 * Rejects loopback, private IP literals, credentials, and non-allowlisted hosts.
 */
export function isAllowlistedResearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return ALLOWED_RESEARCH_HOSTS.has(host);
  } catch {
    return false;
  }
}

export function getTodayDateKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Checks whether the daily web query safety budget allows a new external search.
 */
export function canPerformWebQuery(state: KozaMemoryState): {allowed: boolean; remaining: number} {
  const cfg = state.modelConfig || {
    activeAdapter: 'yerel_hibrit' as const,
    maxDailyWebQueries: 60,
    usedWebQueriesToday: 0,
    lastQueryDate: getTodayDateKey(),
    allowAutonomousWebSearch: true,
  };
  const today = getTodayDateKey();
  const used = cfg.lastQueryDate === today ? cfg.usedWebQueriesToday : 0;
  const remaining = Math.max(0, cfg.maxDailyWebQueries - used);
  return {allowed: remaining > 0, remaining};
}

export function consumeWebQueryQuota(state: KozaMemoryState, count: number = 1): void {
  const today = getTodayDateKey();
  if (!state.modelConfig) {
    state.modelConfig = {
      activeAdapter: 'yerel_hibrit',
      maxDailyWebQueries: 60,
      usedWebQueriesToday: 0,
      lastQueryDate: today,
      allowAutonomousWebSearch: true,
    };
  }
  if (state.modelConfig.lastQueryDate !== today) {
    state.modelConfig.usedWebQueriesToday = 0;
    state.modelConfig.lastQueryDate = today;
  }
  state.modelConfig.usedWebQueriesToday += count;
}

export function appendEventLog(
  state: KozaMemoryState,
  level: SystemEventRecord['level'],
  module: string,
  message: string,
): void {
  const entry: SystemEventRecord = {
    id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    level,
    module,
    message,
    timestamp: Date.now(),
  };
  const prev = Array.isArray(state.eventLog) ? state.eventLog : [];
  state.eventLog = [...prev.slice(-99), entry];
}
