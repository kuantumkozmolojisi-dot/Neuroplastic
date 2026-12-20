import {FormEvent, KeyboardEvent, useEffect, useState} from 'react';
import {
  Activity,
  AlertCircle,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  ExternalLink,
  GitBranch,
  History,
  Layers,
  Loader2,
  PackageCheck,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import {
  AcraLiveProgress,
  AcraMemoryState,
  AcraSessionResult,
  AutonomousKnowledgeTrace,
  KnowledgeCategory,
} from '../engine/acra/types';
import {
  ACRA_AGENT_PROFILES,
  SPECIALIST_CATALOG_ORDERED,
} from '../engine/acra/acraAgentRegistry';

interface AcraBasliderConsoleProps {
  memory: AcraMemoryState;
  sessions: AcraSessionResult[];
  knowledgeTraces: AutonomousKnowledgeTrace[];
  running: boolean;
  liveProgress?: AcraLiveProgress | null;
  onRunAcra: (input: string, selectedAgentIds?: string[]) => void;
  onRunAutonomousAcra: (
    input: string,
    options?: {selectedAgentIds?: string[]; forceResearch?: boolean},
  ) => Promise<void>;
  onResetAcraMemory: () => void;
}

const QUICK_SCENARIOS: Array<{label: string; prompt: string}> = [
  {
    label: 'Ayva nedir?',
    prompt: 'Ayva nedir?',
  },
  {
    label: 'Elma nedir?',
    prompt: 'Elma nedir?',
  },
  {
    label: 'Sözcük & Cümle',
    prompt: '"sözcük" ve "kelime" aynı mı? Ayrıca "akıl" için cümle kur.',
  },
  {
    label: 'Yüksek Mantık',
    prompt:
      'Tüm kuşlar tüylüdür. Penguen bir kuştur. O halde penguen nasıldır?',
  },
  {
    label: 'Tersleme & Seçenek',
    prompt:
      'Tüm balıklar solungaçla nefes alır. Balina solungaçla nefes almıyor.',
  },
  {
    label: 'Denklem & Orantı',
    prompt:
      '2x + 4 = 14 denkleminde x nedir? Ayrıca 3 sunucu 120 GB bellek kullanıyorsa 5 sunucu kaç GB kullanır?',
  },
  {
    label: 'Kök Neden Analizi',
    prompt: 'Zemin ıslak, elektrik kesildi ve sunucu yavaşladı. Ne olmuş olabilir?',
  },
];

const CATEGORY_LABEL: Record<KnowledgeCategory, string> = {
  tanim_kavram: 'Kavram & Tanım',
  nicel_veri: 'Nicel / Ölçüm',
  dil_yapi: 'Dil Bilgisi',
  kod_algoritma: 'Kod & Algoritma',
  sistem_strateji: 'Sistem & Risk',
  mantik_kural: 'Mantık & Kural',
};

const SUBMODE_TR: Record<string, string> = {
  kategorik_kiyas: 'Kategorik Kıyas',
  gecisli_taksonomi: 'Geçişli Sınıflama',
  modus_ponens: 'Koşullu Çıkarım',
  modus_tollens: 'Tersinden Eleme (Modus Tollens)',
  kosul_zinciri: 'Kural Zincirleme (A → C)',
  secenek_eleme: 'Seçenek Eleme',
  esik_karari: 'Sayısal Eşik Kararı',
  tumevarim: 'Tümevarım Genellemesi',
  abduksiyon: 'Abdüktif Kök Neden',
};

export function AcraBasliderConsole({
  memory,
  sessions,
  knowledgeTraces,
  running,
  liveProgress,
  onRunAcra,
  onRunAutonomousAcra,
  onResetAcraMemory,
}: AcraBasliderConsoleProps) {
  const [input, setInput] = useState('');
  const [teachInput, setTeachInput] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<
    'reasoning' | 'depot' | 'blackboard' | 'memory' | 'scope'
  >('reasoning');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [showAgentPicker, setShowAgentPicker] = useState(false);
  const [showPipelineDetail, setShowPipelineDetail] = useState(false);
  const [showGatekeeperDetail, setShowGatekeeperDetail] = useState(false);
  const [showRapidWordMap, setShowRapidWordMap] = useState(true);
  const [pickedAgentIds, setPickedAgentIds] = useState<string[]>([]);
  const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null);
  const [copiedAnswer, setCopiedAnswer] = useState(false);

  const activeSession =
    (selectedSessionId ? sessions.find((s) => s.sessionId === selectedSessionId) : null) ||
    sessions[0] ||
    null;

  const activeTrace =
    (activeSession
      ? knowledgeTraces.find((t) => t.finalSession.sessionId === activeSession.sessionId)
      : null) ||
    knowledgeTraces.find((t) => t.depotManifest !== null) ||
    knowledgeTraces[0] ||
    null;

  // Auto-open the top prioritized specialist finding for quick readability
  useEffect(() => {
    if (!activeSession || activeSession.specialistContributions.length === 0) {
      setExpandedAgentId(null);
      return;
    }
    const preferred =
      activeSession.specialistContributions.find((c) => c.agentId === 'acra-uzman-sentez') ||
      activeSession.specialistContributions.find((c) => c.agentId === 'acra-uzman-cumle') ||
      activeSession.specialistContributions.find((c) => c.agentId === 'acra-uzman-yuksek-mantik') ||
      activeSession.specialistContributions[0];
    setExpandedAgentId(preferred?.agentId || null);
  }, [activeSession?.sessionId]);

  const executePrompt = async (promptText: string, forceResearch = false) => {
    const cleaned = promptText.trim();
    if (!cleaned || running) return;
    setSelectedSessionId(null);
    setActiveSubTab('reasoning');
    await onRunAutonomousAcra(cleaned, {
      selectedAgentIds: pickedAgentIds.length > 0 ? pickedAgentIds : undefined,
      forceResearch,
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = input.trim();
    if (!cleaned || running) return;
    setInput('');
    await executePrompt(cleaned, false);
  };

  const handleForceResearch = async () => {
    const cleaned = input.trim();
    if (!cleaned || running) return;
    setInput('');
    await executePrompt(cleaned, true);
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !running) {
        const cleaned = input.trim();
        setInput('');
        void executePrompt(cleaned, false);
      }
    }
  };

  const handleTeachRule = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = teachInput.trim();
    if (!cleaned) return;
    onRunAcra(cleaned);
    setTeachInput('');
  };

  const togglePickedAgent = (id: string) => {
    setPickedAgentIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCopyAnswer = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAnswer(true);
      setTimeout(() => setCopiedAnswer(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      {/* Unified Single-Elevation Command Workspace */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
        <div className="px-5 py-4 md:px-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800/80">
          <div>
            <h1 className="font-display text-xl md:text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
              Başlider Bilişsel Çekirdek
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Bilinmeyen konularda anında &ldquo;Ben bunu bilmiyorum, bunu öğrenmeliyim&rdquo; deyip otonom araştırır;{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">Taramacı v5.5</span> kelimeleri dağıtır,{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">Mizan-G v6.0</span> kapıdan geçirir.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200/80 dark:border-slate-800 overflow-x-auto">
            {[
              {id: 'reasoning' as const, label: 'Yanıt & Kanıt', icon: Brain},
              {id: 'depot' as const, label: 'Depo & Doğrulama', icon: PackageCheck},
              {id: 'blackboard' as const, label: 'Ortak Alan', icon: Activity},
              {id: 'memory' as const, label: 'Bellek', icon: Database},
              {id: 'scope' as const, label: `Uzmanlar (${SPECIALIST_CATALOG_ORDERED.length})`, icon: Layers},
            ].map((t) => {
              const Icon = t.icon;
              const active = activeSubTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveSubTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#161D2A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Input Form + 1-Click Scenario Bar */}
        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 md:px-6 space-y-3">
          <div className="flex flex-col md:flex-row gap-3">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder='Soru sorun, sözcük karşılaştırın veya mantık kurun (Enter ile hemen gönderir — ör. "Elma nedir?")'
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849]"
            />
            <div className="flex flex-wrap md:flex-col gap-2 shrink-0">
              <button
                type="submit"
                disabled={!input.trim() || running}
                className="flex-1 md:w-44 px-4 py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
              >
                {running ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>{running ? 'Araştırılıyor...' : 'Sor & Akıl Yürüt'}</span>
              </button>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={!input.trim() || running}
                  onClick={() => void handleForceResearch()}
                  title="Doğrudan web araştırması yap, Depo Ajanı ile ayır ve doğrulat"
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] disabled:opacity-40 inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Search className="w-3 h-3 text-[#38BDF8]" />
                  <span>Araştır & Dağıt</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAgentPicker((v) => !v)}
                  title="Uzman filtresi"
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                    pickedAgentIds.length > 0
                      ? 'border-[#38BDF8] text-[#0284C7] dark:text-[#7DD3FC]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{pickedAgentIds.length > 0 ? pickedAgentIds.length : 'Oto'}</span>
                </button>
              </div>
            </div>
          </div>

          {showAgentPicker && (
            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400 mr-1">Odak uzmanlar:</span>
              {SPECIALIST_CATALOG_ORDERED.filter((sp) => sp.id !== 'acra-ajan-kapici').map((sp) => {
                const picked = pickedAgentIds.includes(sp.id);
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => togglePickedAgent(sp.id)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                      picked
                        ? 'border-[#38BDF8] bg-[#38BDF8]/10 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-400'
                    }`}
                  >
                    {sp.codename} · {sp.version}
                  </button>
                );
              })}
              {pickedAgentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPickedAgentIds([])}
                  className="text-[11px] text-[#D9822B] dark:text-[#E8A849] hover:underline ml-1 cursor-pointer"
                >
                  Otomatik Yap
                </button>
              )}
            </div>
          )}

          {/* 1-Click Direct Execution Buttons */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Hızlı Dene:</span>
            {QUICK_SCENARIOS.map((ex) => (
              <button
                key={ex.label}
                type="button"
                disabled={running}
                onClick={() => void executePrompt(ex.prompt, false)}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#E8A849] hover:text-[#D9822B] dark:hover:text-[#E8A849] disabled:opacity-40 cursor-pointer whitespace-nowrap transition-colors"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </form>

        {/* Live Named Agent Strip (Clean Typographic Roster) */}
        <div className="px-5 py-2.5 md:px-6 border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/40 dark:bg-[#0D121A] flex flex-wrap items-center justify-between gap-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              {running ? (
                <Loader2 className="w-3 h-3 animate-spin text-[#E8A849]" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              )}
              <span>{running ? 'Ajanlar canlı çalışıyor' : 'Canlı Kadro'}</span>
            </span>
            {SPECIALIST_CATALOG_ORDERED.slice(0, 6).map((sp) => {
              const engaged =
                sp.id === 'acra-ajan-kapici' ||
                activeSession?.specialistContributions.some((c) => c.agentId === sp.id);
              return (
                <span
                  key={sp.id}
                  className={`font-mono tabular-nums ${
                    engaged
                      ? 'text-slate-900 dark:text-white font-medium'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {sp.codename} {sp.version}
                </span>
              );
            })}
            <button
              type="button"
              onClick={() => setActiveSubTab('scope')}
              className="text-[#0284C7] dark:text-[#7DD3FC] hover:underline cursor-pointer"
            >
              +{SPECIALIST_CATALOG_ORDERED.length - 6} ajan tümünü gör
            </button>
          </div>
          {activeSession?.gatekeeper && (
            <div className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {activeSession.gatekeeper.codename} {activeSession.gatekeeper.version} · Kalite %{activeSession.gatekeeper.qualityScore}
            </div>
          )}
        </div>

        {/* Clean 4-Layer Telemetry Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80 border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/60 dark:bg-[#0B0F17] text-xs">
          <div className="px-5 py-3">
            <div className="text-slate-500 dark:text-slate-400">Çalışma Belleği</div>
            <div className="mt-0.5 font-semibold text-slate-900 dark:text-white tabular-nums truncate">
              {memory.working.focusEntities.length} odak · {memory.working.lastCycleCount} döngü
            </div>
          </div>
          <div className="px-5 py-3">
            <div className="text-slate-500 dark:text-slate-400">Episodik Deneyim</div>
            <div className="mt-0.5 font-semibold text-slate-900 dark:text-white tabular-nums">
              {memory.episodic.length} oturum kaydedildi
            </div>
          </div>
          <div className="px-5 py-3">
            <div className="text-slate-500 dark:text-slate-400">Doğrulanmış Semantik</div>
            <div className="mt-0.5 font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {memory.semantic.facts.length} olgu · {memory.semantic.rules.length} kural
            </div>
          </div>
          <div className="px-5 py-3">
            <div className="text-slate-500 dark:text-slate-400">Prosedürel Strateji</div>
            <div className="mt-0.5 font-semibold text-slate-900 dark:text-white tabular-nums">
              {memory.procedural.length} uyarlanabilir yöntem
            </div>
          </div>
        </div>
      </section>

      {activeSubTab === 'reasoning' && (
        <>
          {running && liveProgress && (
            <section className="rounded-xl border border-[#E8A849]/60 bg-white dark:bg-[#10151E] overflow-hidden">
              <div className="px-5 py-3.5 md:px-6 border-b border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 bg-amber-50/50 dark:bg-amber-950/20">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Loader2 className="w-4 h-4 animate-spin text-[#D9822B] dark:text-[#E8A849] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-mono uppercase tracking-wider text-[#D9822B] dark:text-[#E8A849]">
                      Canlı Otonom Döngü · Yenileme Gerektirmez
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {liveProgress.honestStatement}
                    </div>
                  </div>
                </div>
                {liveProgress.missingForAgentName && (
                  <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    Hedef: {liveProgress.missingForAgentName}
                  </span>
                )}
              </div>

              <div className="px-5 py-3.5 md:px-6 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                {liveProgress.steps.map((st, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                      {st.status === 'tamamlandi' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : st.status === 'uyari' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      ) : (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38BDF8] shrink-0" />
                      )}
                      <span>{st.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed pl-5">
                      {st.detail}
                    </div>
                  </div>
                ))}
              </div>

              {liveProgress.rapidWordMap && (
                <div className="px-5 py-3 md:px-6 border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/50 dark:bg-[#0D121A] text-xs space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Taramacı v5.5 Canlı Sözcük Dağıtımı ({liveProgress.rapidWordMap.uniqueWordsListed} kelime · {liveProgress.rapidWordMap.elapsedMs} ms)
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    Kavramlar: {liveProgress.rapidWordMap.buckets.kavramlar.slice(0, 6).join(', ')} · Özellikler:{' '}
                    {liveProgress.rapidWordMap.buckets.ozellikler.slice(0, 5).join(', ') || '—'}
                  </div>
                </div>
              )}
            </section>
          )}

          {activeSession ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Primary 8-Column Direct Answer + Collapsible Trace & Proof */}
            <section className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
              <div className="p-5 md:p-6 flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800/80">
                <div className="space-y-1 max-w-2xl">
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {activeSession.plan.cyclesRun} döngü · {activeSession.durationMs} ms ·{' '}
                    {activeTrace?.triggeredResearch
                      ? `Otonom Web + Taramacı + Depo (${activeTrace.sourcesFound.length} kaynak)`
                      : 'Yerel & Semantik Bellek'}
                  </div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {activeSession.input}
                  </h2>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyAnswer(activeSession.finalAnswer)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:border-[#E8A849] cursor-pointer"
                  >
                    {copiedAnswer ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedAnswer ? 'Kopyalandı' : 'Kopyala'}</span>
                  </button>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Güven</div>
                    <div
                      className={`text-lg font-semibold ${
                        activeSession.audit.passed
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      %{activeSession.overallConfidence}
                    </div>
                  </div>
                </div>
              </div>

              {/* Explicit "Ben bunu bilmiyorum → Öğrendim" Banner When Auto-Researched */}
              {activeTrace &&
                activeTrace.finalSession.sessionId === activeSession.sessionId &&
                activeTrace.ignoranceReport && (
                  <div className="px-5 py-3 md:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-amber-50/40 dark:bg-amber-950/15 text-xs space-y-0.5">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      1. İlk Durum: {activeTrace.ignoranceReport.honestStatement}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      2. Otomasyon Tamamlandı: {activeTrace.sourcesFound.length} kaynak hızlıca tarandı → Taramacı{' '}
                      {activeTrace.rapidWordMap?.uniqueWordsListed ?? 0} kelimeyi listeledi ve dağıttı → Doğrulandı ve aşağıda yanıtlandı.
                    </div>
                  </div>
                )}

              {/* Direct Synthesized Answer First (Zero Buried Text) */}
              <div className="p-5 md:p-6 bg-slate-50/70 dark:bg-[#0D121A] border-b border-slate-200/80 dark:border-slate-800/80 text-sm leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-line">
                {activeSession.finalAnswer}
              </div>

              {/* Taramacı v5.5 — Rapid Word Listing & Specialist Dispatch Matrix */}
              {activeTrace?.rapidWordMap &&
                activeTrace.finalSession.sessionId === activeSession.sessionId && (
                  <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#10151E]">
                    <div className="px-5 py-3 md:px-6 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {activeTrace.rapidWordMap.codename} ({activeTrace.rapidWordMap.version}) · Hızlı Kelime Listeleme & Dağıtım
                        <span className="ml-2 font-mono font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                          {activeTrace.rapidWordMap.uniqueWordsListed} sözcük · {activeTrace.rapidWordMap.elapsedMs} ms
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowRapidWordMap((v) => !v)}
                        className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <span>{showRapidWordMap ? 'Kelimeleri Gizle' : 'Kelimeleri Göster'}</span>
                        {showRapidWordMap ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    {showRapidWordMap && (
                      <div className="border-t border-slate-200/70 dark:border-slate-800/70 px-5 py-3 md:px-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                        <div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            Kavramlar → Özlem
                          </div>
                          <div className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">
                            {activeTrace.rapidWordMap.buckets.kavramlar.join(', ') || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            Özellikler → Sözüm
                          </div>
                          <div className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">
                            {activeTrace.rapidWordMap.buckets.ozellikler.join(', ') || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            Eylemler → Harf
                          </div>
                          <div className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">
                            {activeTrace.rapidWordMap.buckets.eylemler.join(', ') || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            Mantık & Nicel → Pusula / Sayman
                          </div>
                          <div className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">
                            {activeTrace.rapidWordMap.buckets.mantikVeNicel.join(', ') || '—'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

              {/* Mandatory Gatekeeper Mizan-G v6.0 Inspection Band */}
              {activeSession.gatekeeper && (
                <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#10151E]">
                  <div className="px-5 py-3 md:px-6 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <ShieldCheck
                        className={`w-4 h-4 shrink-0 ${
                          activeSession.gatekeeper.verdict === 'reddedildi'
                            ? 'text-rose-500'
                            : 'text-emerald-500'
                        }`}
                      />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {activeSession.gatekeeper.codename} ({activeSession.gatekeeper.version}) Zorunlu Kapısı:
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {activeSession.gatekeeper.summary}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        Kalite %{activeSession.gatekeeper.qualityScore}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowGatekeeperDetail((v) => !v)}
                        className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <span>
                          {showGatekeeperDetail ? 'Kapıyı Gizle' : '4 Kapı Denetimi'}
                        </span>
                        {showGatekeeperDetail ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {showGatekeeperDetail && (
                    <div className="border-t border-slate-200/70 dark:border-slate-800/70 px-5 py-3 md:px-6 space-y-2.5 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {activeSession.gatekeeper.checks.map((chk, idx) => (
                          <div key={idx} className="space-y-0.5">
                            <div className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                              {chk.passed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              )}
                              <span>{chk.checkName}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 pl-5">
                              {chk.detail}
                            </div>
                          </div>
                        ))}
                      </div>
                      {activeSession.gatekeeper.rejectedFragments.length > 0 && (
                        <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 space-y-1 text-[11px] text-amber-700 dark:text-amber-300">
                          <div className="font-semibold">Elenen Bozuk/Konu Dışı Parçalar:</div>
                          {activeSession.gatekeeper.rejectedFragments.map((rf, i) => (
                            <div key={i}>• {rf}</div>
                          ))}
                        </div>
                      )}
                      {activeSession.gatekeeper.repairedSentences.length > 0 && (
                        <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 space-y-1 text-[11px] text-sky-700 dark:text-sky-300">
                          <div className="font-semibold">Onarılan Cümleler:</div>
                          {activeSession.gatekeeper.repairedSentences.map((rs, i) => (
                            <div key={i}>• {rs}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Compact Collapsible Autonomous Gap & 5-Step Pipeline Summary */}
              {activeTrace &&
                activeTrace.finalSession.sessionId === activeSession.sessionId &&
                (activeTrace.ignoranceReport || activeTrace.triggeredResearch) && (
                  <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#10151E]">
                    <div className="px-5 py-3 md:px-6 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {activeTrace.ignoranceReport
                            ? activeTrace.ignoranceReport.honestStatement
                            : `${activeTrace.sourcesFound.length} kaynak araştırılıp Depo ile dağıtıldı`}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {activeTrace.depotManifest && (
                          <button
                            type="button"
                            onClick={() => setActiveSubTab('depot')}
                            className="font-medium text-[#0284C7] dark:text-[#7DD3FC] hover:underline cursor-pointer"
                          >
                            Depo Defteri ({activeTrace.depotManifest.deliveredCount} teslim)
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowPipelineDetail((v) => !v)}
                          className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <span>{showPipelineDetail ? 'Adımları Gizle' : '5 Adımlı Süreç'}</span>
                          {showPipelineDetail ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {showPipelineDetail && (
                      <div className="border-t border-slate-200/70 dark:border-slate-800/70">
                        {activeTrace.ignoranceReport && (
                          <ul className="px-5 py-3 md:px-6 border-b border-slate-200/70 dark:border-slate-800/70 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                            {activeTrace.ignoranceReport.whyUnknown.map((why, idx) => (
                              <li key={idx}>• {why}</li>
                            ))}
                          </ul>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/70 dark:divide-slate-800/70 text-xs">
                          {activeTrace.pipelineSteps.map((ps) => (
                            <div key={ps.step} className="px-4 py-3 space-y-1">
                              <div className="flex items-center justify-between gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                <span>Adım {ps.step}</span>
                                <span
                                  className={
                                    ps.status === 'tamamlandi'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : ps.status === 'uyari'
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : 'text-rose-500'
                                  }
                                >
                                  {ps.actor}
                                </span>
                              </div>
                              <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                                {ps.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                {ps.detail}
                              </div>
                            </div>
                          ))}
                        </div>
                        {activeTrace.sourcesFound.length > 0 && (
                          <div className="px-5 py-2.5 md:px-6 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              Kaynaklar:
                            </span>
                            {activeTrace.sourcesFound.map((src, i) => (
                              <a
                                key={i}
                                href={src.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#7DD3FC] hover:underline"
                              >
                                <span>
                                  {src.title} ({src.adapter} · {src.credibilityScore}/100)
                                </span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

              {/* Derived Inferences & Proof Chain */}
              {activeSession.inferences.length > 0 && (
                <div className="border-b border-slate-200/80 dark:border-slate-800/80">
                  <div className="px-5 py-3 md:px-6 flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white bg-white dark:bg-[#10151E]">
                    <span className="inline-flex items-center gap-2">
                      <GitBranch className="w-3.5 h-3.5 text-[#E8A849]" />
                      <span>Çıkarım & Kanıt Zinciri ({activeSession.inferences.length})</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {activeSession.novelConclusions.length} yeni bulgu
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                    {activeSession.inferences.map((inf) => (
                      <div key={inf.id} className="px-5 py-3.5 md:px-6 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {SUBMODE_TR[inf.subMode || inf.mode] || inf.mode}
                            {inf.usedSemanticMemory ? ' · Semantik Bellekten' : ''}
                          </span>
                          <span
                            className={`font-mono tabular-nums ${
                              inf.auditStatus === 'onaylandi'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : inf.auditStatus === 'reddedildi'
                                  ? 'text-rose-500'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {inf.auditStatus === 'onaylandi'
                              ? 'Onaylandı'
                              : inf.auditStatus === 'reddedildi'
                                ? 'Engellendi'
                                : 'İhtiyatlı'}{' '}
                            · %{Math.round(inf.confidence * 100)}
                          </span>
                        </div>
                        <div className="text-slate-800 dark:text-slate-200">{inf.conclusionText}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {inf.evidenceTrail.join('  +  ')}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Hypotheses Strip */}
              {activeSession.hypotheses.length > 0 && (
                <div className="border-b border-slate-200/80 dark:border-slate-800/80">
                  <div className="px-5 py-3 md:px-6 text-xs font-semibold text-slate-900 dark:text-white">
                    Sınanan Hipotezler ({activeSession.hypotheses.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-slate-800/80 border-t border-slate-200/80 dark:border-slate-800/80 text-xs">
                    {activeSession.hypotheses.map((h) => (
                      <div key={h.id} className="p-4 md:px-6 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {h.status === 'desteklendi'
                              ? 'Desteklendi'
                              : h.status === 'elenmis'
                                ? 'Elendi'
                                : 'Belirsiz'}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            %{h.plausibilityScore}
                          </span>
                        </div>
                        <div className="text-slate-800 dark:text-slate-200">{h.statement}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{h.testSummary}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Auditor & Metacognition Clean 2-Column Footer */}
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-slate-800/80 text-xs">
                <div className="p-5 md:px-6 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    {activeSession.audit.passed ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-500" />
                    )}
                    <span>Bağımsız Denetçi</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeSession.audit.summary}
                  </p>
                  {activeSession.audit.contradictionsDetected.length > 0 && (
                    <ul className="text-rose-600 dark:text-rose-400 space-y-0.5 pt-1">
                      {activeSession.audit.contradictionsDetected.map((c, i) => (
                        <li key={i}>• {c}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-5 md:px-6 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">Düşünme & Metabiliş Zinciri</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      Kalibrasyon %{activeSession.metacognition.calibrationScore}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeSession.metacognition.selfCritique}
                  </p>
                  {activeSession.metacognition.thoughtSteps &&
                    activeSession.metacognition.thoughtSteps.length > 0 && (
                      <ul className="pt-1 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {activeSession.metacognition.thoughtSteps.map((ts, idx) => (
                          <li key={idx}>• {ts}</li>
                        ))}
                      </ul>
                    )}
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                    {activeSession.learningDelta.note}
                  </div>
                </div>
              </div>
            </section>

            {/* Right 4-Column Specialist Breakdown (Primary Expert Auto-Expanded) & Session History */}
            <aside className="xl:col-span-4 space-y-6">
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Katkı Veren Uzmanlar ({activeSession.specialistContributions.length})
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Detay için aç/kapat</span>
                </div>
                <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 text-xs">
                  {activeSession.specialistContributions.map((sp) => {
                    const isOpen = expandedAgentId === sp.agentId;
                    const prof = ACRA_AGENT_PROFILES[sp.agentId];
                    const versionTag = sp.version || prof?.version || 'v5.0';
                    const roleTag = prof?.roleTitle || sp.domain;
                    return (
                      <div key={sp.agentId} className="p-4 space-y-1.5">
                        <button
                          type="button"
                          onClick={() => setExpandedAgentId(isOpen ? null : sp.agentId)}
                          className="w-full flex items-start justify-between gap-2 text-left cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-baseline gap-x-2">
                              <span>{sp.agentName}</span>
                              <span className="font-mono text-[11px] font-normal text-[#0284C7] dark:text-[#7DD3FC]">
                                {versionTag}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {roleTag} · Ajan öz-değerlendirmesi %{Math.round(sp.confidence * 100)}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                              {sp.summary}
                            </div>
                          </div>
                          <span className="shrink-0 text-slate-400 mt-0.5">
                            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
                            {typeof sp.routingScore === 'number' && (
                              <div className="rounded-lg bg-slate-50 dark:bg-[#161D2A] p-2 space-y-1">
                                <div className="font-semibold text-slate-700 dark:text-slate-200">
                                  Görev eşleşmesi: %{sp.routingScore}
                                </div>
                                {sp.routingReasons?.map((reason, idx) => (
                                  <div key={idx}>• {reason}</div>
                                ))}
                                <div className="pt-1 text-slate-500 dark:text-slate-400">
                                  Kanıt seviyesi: {sp.evidenceGrade === 'heuristic'
                                    ? 'Sezgisel bulgu; tek başına doğrulanmış bilgi değildir.'
                                    : 'Önerme/kural içeren çıktı; bağımsız denetim sonucuna tabidir.'}
                                </div>
                              </div>
                            )}
                            {sp.findings.map((f, idx) => (
                              <div key={idx} className="whitespace-pre-wrap font-sans">
                                • {f}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {sessions.length > 0 && (
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center gap-2">
                    <History className="w-4 h-4 text-[#E8A849]" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Oturum Geçmişi ({sessions.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 max-h-[260px] overflow-y-auto text-xs">
                    {sessions.map((s) => {
                      const isCurrent = s.sessionId === activeSession.sessionId;
                      return (
                        <button
                          key={s.sessionId}
                          type="button"
                          onClick={() => setSelectedSessionId(s.sessionId)}
                          className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-slate-50 dark:bg-[#161D2A]'
                              : 'hover:bg-slate-50/60 dark:hover:bg-[#0D121A]'
                          }`}
                        >
                          <div className="font-medium text-slate-900 dark:text-white truncate">
                            {s.input}
                          </div>
                          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {s.novelConclusions.length} bulgu · %{s.overallConfidence} ·{' '}
                            {s.audit.passed ? 'Onaylı' : `${s.audit.blockedFromSemanticCount} engellendi`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </aside>
          </div>
        ) : (
          <section className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
            <p className="text-slate-700 dark:text-slate-200 font-medium">
              Başlamak için yukarıdan bir soru yazın veya &ldquo;Hızlı Dene&rdquo; düğmelerinden birine tıklayın.
            </p>
            <p>
              Örneğin <strong>&ldquo;Elma nedir?&rdquo;</strong> yazdığınızda Başlider anında &ldquo;Ben bunu bilmiyorum, bunu öğrenmeliyim&rdquo; der; yenilemeye gerek kalmadan araştırır, Taramacı kelimeleri listeler/dağıtır ve Mizan-G onaylı yanıtı sunar.
            </p>
          </section>
          )}
        </>
      )}

      {activeSubTab === 'depot' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
          {activeTrace && activeTrace.depotManifest ? (
            <>
              <div className="p-5 md:px-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800/80">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Depo Ajanı Dağıtımı & Çift Doğrulama Teslimat Defteri
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {activeTrace.depotManifest.depotAgentName} her bilgiyi yetkili birime ayırır;{' '}
                    {activeTrace.depotManifest.verifierAgentName} doğruluğu ve hedef ajanı onaylar.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                  <span className="text-slate-700 dark:text-slate-200">
                    {activeTrace.depotManifest.totalPacketsExtracted} paket
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {activeTrace.depotManifest.deliveredCount} teslim edildi
                  </span>
                  <span className="text-[#0284C7] dark:text-[#7DD3FC]">
                    {activeTrace.depotManifest.reroutedCount} rota düzeltildi
                  </span>
                  <span className="text-rose-500">
                    {activeTrace.depotManifest.rejectedCount} reddedildi
                  </span>
                </div>
              </div>

              {activeTrace.depotManifest.crossSourceWarnings.length > 0 && (
                <div className="px-5 py-3 md:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-amber-50/50 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                  {activeTrace.depotManifest.crossSourceWarnings.map((w, idx) => (
                    <div key={idx}>• Çapraz kaynak uyarısı: {w}</div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200/80 dark:border-slate-800/80 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-4 font-medium whitespace-nowrap">Alan</th>
                      <th className="py-2.5 px-4 font-medium">Ayrıştırılan Bilgi & Kaynak</th>
                      <th className="py-2.5 px-4 font-medium whitespace-nowrap">Yetkili Ajan</th>
                      <th className="py-2.5 px-4 font-medium whitespace-nowrap">Doğrulama & Rota</th>
                      <th className="py-2.5 px-4 font-medium whitespace-nowrap">Teslimat Fişi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                    {activeTrace.depotManifest.verifications.map((v) => (
                      <tr key={v.packetId} className="align-top">
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {CATEGORY_LABEL[v.category]}
                        </td>
                        <td className="py-3 px-4 space-y-1 max-w-md">
                          <div className="text-slate-900 dark:text-slate-100 leading-relaxed">
                            {v.summaryText}
                          </div>
                          <a
                            href={v.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[#0284C7] dark:text-[#7DD3FC] hover:underline"
                          >
                            <span>{v.sourceTitle}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                          {v.agentName}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] space-y-0.5">
                          <div
                            className={
                              v.contentStatus === 'dogrulandi'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-500'
                            }
                          >
                            {v.contentStatus === 'dogrulandi' ? 'İçerik Doğrulandı' : 'Reddedildi'}
                          </div>
                          <div
                            className={
                              v.routingStatus === 'yeniden_yonlendirildi'
                                ? 'text-[#D9822B] dark:text-[#E8A849]'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {v.routingStatus === 'yeniden_yonlendirildi'
                              ? 'Rota Onarıldı'
                              : 'Doğru Rota'}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-xs space-y-0.5">
                          <div
                            className={`font-semibold ${
                              v.deliveryReceipt === 'teslim_alindi'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-500'
                            }`}
                          >
                            {v.deliveryReceipt === 'teslim_alindi'
                              ? 'Teslim Alındı'
                              : 'İade Edildi'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {v.verificationNote}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-3">
              <p>
                Henüz bir araştırma veya Depo dağıtımı çalışmadı. Tek tıkla örnek araştırmayı başlatabilirsiniz:
              </p>
              <button
                type="button"
                disabled={running}
                onClick={() => void executePrompt('Elma nedir?', false)}
                className="px-4 py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 cursor-pointer"
              >
                Elma nedir? — Otonom Araştır & Dağıt
              </button>
            </div>
          )}
        </section>
      )}

      {activeSubTab === 'blackboard' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
          {activeSession ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80">
              <div className="p-5 md:p-6 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Ortak Çalışma Alanı ({activeSession.blackboard.propositions.length} önerme ·{' '}
                  {activeSession.blackboard.rules.length} kural)
                </h2>
                <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 max-h-[360px] overflow-y-auto text-xs">
                  {activeSession.blackboard.rules.map((r) => (
                    <div key={r.id} className="py-2.5 flex items-baseline justify-between gap-3">
                      <span className="text-slate-800 dark:text-slate-200">{r.rawText}</span>
                      <span className="font-mono text-[11px] text-[#D9822B] dark:text-[#E8A849] shrink-0">
                        {r.kind} · {r.auditStatus}
                      </span>
                    </div>
                  ))}
                  {activeSession.blackboard.propositions.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-baseline justify-between gap-3">
                      <span className="text-slate-800 dark:text-slate-200">{p.rawText}</span>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {p.source} · {p.auditStatus}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-5 md:p-6 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Event Bus İletişim Akışı ({activeSession.events.length} olay)
                </h2>
                <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 max-h-[360px] overflow-y-auto text-xs">
                  {activeSession.events.map((ev) => (
                    <div key={ev.id} className="py-2.5 space-y-0.5">
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Döngü {ev.cycle} · {ev.emitter} · {ev.type}
                      </div>
                      <div className="text-slate-800 dark:text-slate-200">{ev.summary}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
              İlk oturumu çalıştırdığınızda Blackboard verileri ve Event Bus akışı burada görünür.
            </p>
          )}
        </section>
      )}

      {activeSubTab === 'memory' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
          <div className="p-5 md:p-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                4 Katmanlı Kalıcı Bellek & Kural Öğretimi (IndexedDB)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Semantik belleğe öğrettiğiniz her kural Denetçi süzgecinden geçer ve sonraki oturumlarda otomatik kullanılır.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetAcraMemory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:border-rose-500 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Belleği Sıfırla</span>
            </button>
          </div>

          <form
            onSubmit={handleTeachRule}
            className="px-5 py-3.5 md:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/50 dark:bg-[#0B0F17] flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={teachInput}
              onChange={(e) => setTeachInput(e.target.value)}
              placeholder='Semantik belleğe kural veya olgu öğretin (ör. "Tüm asal sayılar yalnızca 1 ve kendisine bölünür.")'
              className="flex-1 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849]"
            />
            <button
              type="submit"
              disabled={!teachInput.trim()}
              className="h-9 px-3.5 rounded-lg bg-[#38BDF8] text-[#070A0F] text-xs font-semibold hover:bg-[#7DD3FC] disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Doğrulayıp Öğret</span>
            </button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80 text-xs">
            <div className="p-5 md:p-6 space-y-2.5">
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Semantik Bellek ({memory.semantic.rules.length} kural · {memory.semantic.facts.length} olgu)
              </h3>
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 max-h-[280px] overflow-y-auto">
                {memory.semantic.rules.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-baseline justify-between gap-2">
                    <span className="text-slate-800 dark:text-slate-200">{r.rawText}</span>
                    <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0">
                      {r.kind}
                    </span>
                  </div>
                ))}
                {memory.semantic.facts.map((f) => (
                  <div key={f.id} className="py-2.5 flex items-baseline justify-between gap-2">
                    <span className="text-slate-800 dark:text-slate-200">{f.rawText}</span>
                    <span className="font-mono text-[11px] text-sky-600 dark:text-sky-400 shrink-0">
                      olgu ({f.evidenceIds.length} kanıt)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 md:p-6 space-y-2.5">
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Prosedürel Stratejiler & Episodik Dersler
              </h3>
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {memory.procedural.map((st) => (
                  <div key={st.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-white truncate">{st.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {st.successCount}/{st.usageCount} başarılı oturum
                      </div>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                      {st.weight.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
              {memory.episodic.length > 0 && (
                <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2 max-h-[160px] overflow-y-auto">
                  {memory.episodic.slice(0, 6).map((ep) => (
                    <div key={ep.id} className="text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{ep.goal}: </span>
                      <span>{ep.lessonLearned}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {activeSubTab === 'scope' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
          <div className="p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5 pb-3 border-b border-slate-200/80 dark:border-slate-800/80">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Adlandırılmış Yeni Nesil Ajan Kadrosu ({SPECIALIST_CATALOG_ORDERED.length} Aktif Birim)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Her yanıt Mizan-G (v6.0) zorunlu kapısından geçer; her uzmanın kendi çalışma alanı ve sürümü vardır.
                </p>
              </div>
              <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                Depo + Çift Doğrulama Aktif
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5 text-xs">
              {SPECIALIST_CATALOG_ORDERED.map((sp) => {
                const contributedCount = sessions.reduce(
                  (acc, s) =>
                    acc +
                    (sp.id === 'acra-ajan-kapici'
                      ? s.gatekeeper
                        ? 1
                        : 0
                      : s.specialistContributions.some((c) => c.agentId === sp.id)
                        ? 1
                        : 0),
                  0,
                );
                return (
                  <div key={sp.id} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        sp.id === 'acra-ajan-kapici'
                          ? 'text-[#E8A849]'
                          : contributedCount > 0
                            ? 'text-emerald-500'
                            : 'text-slate-400'
                      }`}
                    />
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {sp.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#0284C7] dark:text-[#7DD3FC] tabular-nums">
                          {sp.version}
                        </span>
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        {sp.roleTitle} · {contributedCount} oturumda görev aldı
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {sp.scope}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
