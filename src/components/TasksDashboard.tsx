import {FormEvent, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  Brain,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Crown,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Server,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AgentPipelineStep,
  EvolutionSnapshot,
  KozaMemoryState,
  ResearchTask,
  WebAdapterId,
} from '../engine/types';
import {
  AGENT_LABEL,
  AGENT_ROSTER,
  DOMAIN_LABELS,
  getNextRunnableTask,
} from '../engine/agentOrchestrator';
import {BackendHealthStatus} from '../engine/modelAdapter';
import {canPerformWebQuery} from '../engine/securityManager';
import type {AutomationRule} from '../services/repository';
import type {
  HierarchyExecutionReport,
  HierarchyTaskMode,
  MicroBrainAgent,
  MicroSkillId,
} from '../engine/microBrainHierarchy';
import {AutomationPanel} from './AutomationPanel';
import {MicroBrainCommandConsole} from './MicroBrainCommandConsole';
import {AcraBasliderConsole} from './AcraBasliderConsole';
import {ChatView} from './ChatView';
import {MiniCodeTerminal} from './MiniCodeTerminal';
import type {
  AcraLiveProgress,
  AcraMemoryState,
  AcraSessionResult,
  AutonomousKnowledgeTrace,
} from '../engine/acra/types';

interface TasksDashboardProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  isDark: boolean;
  backendHealth: BackendHealthStatus;
  runningTaskId: string | null;
  autoRunEnabled: boolean;
  requestedMode?: 'acra' | 'overview' | 'hierarchy' | 'chat' | 'code';
  onToggleAutoRun: () => void;
  onCreateTask: (topic: string, adapters: WebAdapterId[]) => void;
  onPlanAutonomous10: () => void;
  onRunTaskStep: (taskId: string) => void;
  onRunNextRunnable: () => void;
  onPauseTask: (taskId: string) => void;
  onBoostPriority: (taskId: string) => void;
  onRetryTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onRunGeminiTask: (taskId: string) => void;
  onPlanGeminiGoals: () => void;
  agentErrorNote?: string | null;
  automationRules: AutomationRule[];
  runningRuleId: string | null;
  onCreateAutomationRule: (rule: Omit<AutomationRule, 'id' | 'runsToday' | 'lastOutcome' | 'updatedAt'>) => void;
  onToggleAutomationRule: (ruleId: string) => void;
  onRunAutomationRule: (rule: AutomationRule) => void;
  onDeleteAutomationRule: (ruleId: string) => void;
  customMicroAgents: MicroBrainAgent[];
  hierarchyReports: HierarchyExecutionReport[];
  onRunHierarchy: (
    input: string,
    selectedWorkerIds?: string[],
    mode?: HierarchyTaskMode,
  ) => void;
  onSpawnMicroAgent: (params: {
    name: string;
    specialty: string;
    mission: string;
    skills: MicroSkillId[];
  }) => void;
  onDeleteMicroAgent: (agentId: string) => void;
  onUpdateQuota?: (nextLimit: number) => void;
  onOpenResults: () => void;
  onOpenMind: () => void;
  // ChatView props
  onSendMessage: (text: string) => void;
  onFeedback: (msgId: string, rating: 'good' | 'bad') => void;
  onTriggerThought: () => void;
  onRunQuickTrain: () => void;
  onToggleAutonomous: () => void;
  onToggleVoice: () => void;
  acraMemory: AcraMemoryState;
  acraSessions: AcraSessionResult[];
  knowledgeTraces: AutonomousKnowledgeTrace[];
  acraRunning: boolean;
  acraLiveProgress?: AcraLiveProgress | null;
  onRunAcra: (input: string, selectedAgentIds?: string[]) => void;
  onRunAutonomousAcra: (
    input: string,
    options?: {selectedAgentIds?: string[]; forceResearch?: boolean},
  ) => Promise<void>;
  onResetAcraMemory: () => void;
}

const ADAPTER_OPTIONS: Array<{id: WebAdapterId; label: string; note: string}> = [
  {id: 'wikipedia_tr', label: 'Vikipedi TR', note: 'Türkçe'},
  {id: 'wikipedia_en', label: 'Wikipedia EN', note: 'İngilizce'},
  {id: 'openalex', label: 'OpenAlex', note: 'Makale'},
  {id: 'crossref', label: 'Crossref', note: 'DOI'},
  {id: 'arxiv', label: 'arXiv', note: 'Ön baskı'},
];

const STATUS_LABELS: Record<ResearchTask['status'], string> = {
  planlandi: 'Planlandı',
  calisiyor: 'Araştırılıyor',
  duraklatildi: 'Duraklatıldı',
  tamamlandi: 'Tamamlandı',
  hata: 'Hata',
};

const DEPTH_LABELS: Record<NonNullable<ResearchTask['comprehensionDepth']>, string> = {
  yok: 'Henüz incelenmedi',
  yuzeysel: 'Yüzeysel özet',
  derin_metin: 'Derin metin',
};

const STEP_STATUS_DOT: Record<AgentPipelineStep['status'], string> = {
  bekliyor: 'bg-slate-400',
  calisiyor: 'bg-sky-400 animate-pulse',
  tamamlandi: 'bg-emerald-500',
  atlandi: 'bg-slate-500',
  hata: 'bg-rose-500',
};

function formatRelativeTime(ts?: number): string {
  if (!ts) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec} sn önce`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} sa önce`;
  return `${Math.floor(diffHr / 24)} gün önce`;
}

export function TasksDashboard(props: TasksDashboardProps) {
  const {
    state,
    evolution,
    isDark,
    backendHealth,
    runningTaskId,
    autoRunEnabled,
    requestedMode = 'acra',
  } = props;

  const [mode, setMode] = useState<'acra' | 'overview' | 'hierarchy' | 'chat' | 'code'>(requestedMode);
  useEffect(() => {
    setMode(requestedMode);
  }, [requestedMode]);
  const [topicInput, setTopicInput] = useState('');
  const [selectedAdapters, setSelectedAdapters] = useState<WebAdapterId[]>([
    'wikipedia_tr',
    'openalex',
    'arxiv',
    'crossref',
    'wikipedia_en',
  ]);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [showAutomation, setShowAutomation] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'active' | 'all' | 'done' | 'error'>('all');

  const tasks = state.researchTasks || [];
  const nextTask = useMemo(() => getNextRunnableTask(state), [state]);
  const runningTask = runningTaskId ? tasks.find((t) => t.id === runningTaskId) || null : null;
  const completedTasks = tasks.filter((t) => t.status === 'tamamlandi');
  const failedTasks = tasks.filter((t) => t.status === 'hata');
  const quota = canPerformWebQuery(state);
  const currentLimit = state.modelConfig?.maxDailyWebQueries ?? 5000;

  const dailyGoal = state.modelConfig?.dailyResearchGoal ?? 3;
  const weeklyGoal = state.modelConfig?.weeklyResearchGoal ?? 12;
  const dayAgo = Date.now() - 24 * 3_600_000;
  const weekAgo = Date.now() - 7 * 24 * 3_600_000;
  const doneToday = completedTasks.filter((t) => t.updatedAt >= dayAgo).length;
  const doneWeek = completedTasks.filter((t) => t.updatedAt >= weekAgo).length;

  const latestReport = state.labReports[state.labReports.length - 1] || null;
  const runHistory = state.agentRunHistory || [];
  const latestRun = runHistory.length > 0 ? runHistory[runHistory.length - 1] : null;
  const activeAgentLabel = state.activeAgent
    ? AGENT_LABEL[state.activeAgent]
    : latestRun
      ? `Son: ${AGENT_LABEL[latestRun.agent]}`
      : 'Beklemede';

  const lastRunByAgent = useMemo(() => {
    const map = new Map<string, (typeof runHistory)[number]>();
    for (const r of runHistory) {
      map.set(r.agent, r);
    }
    return map;
  }, [runHistory]);

  const filteredTasks = useMemo(() => {
    const sorted = [...tasks].sort((a, b) => b.priority - a.priority || b.updatedAt - a.updatedAt);
    if (taskFilter === 'active') {
      return sorted.filter((t) => t.status === 'planlandi' || t.status === 'calisiyor' || t.status === 'duraklatildi');
    }
    if (taskFilter === 'done') return sorted.filter((t) => t.status === 'tamamlandi');
    if (taskFilter === 'error') return sorted.filter((t) => t.status === 'hata');
    return sorted;
  }, [tasks, taskFilter]);

  const toggleAdapter = (id: WebAdapterId) => {
    setSelectedAdapters((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((a) => a !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = topicInput.trim();
    if (!cleaned) return;
    props.onCreateTask(cleaned, selectedAdapters);
    setTopicInput('');
  };

  return (
    <div className="space-y-6">
      {/* Top Mode Switcher: Görev Kuyruğu vs Sohbet & Öğretme */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-6 text-sm overflow-x-auto">
          <button
            type="button"
            onClick={() => setMode('acra')}
            className={`relative pb-1 inline-flex items-center gap-1.5 font-medium whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'acra'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Brain className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Başlider Akıl</span>
            {mode === 'acra' && (
              <span className="absolute left-0 right-0 -bottom-[13px] h-[2px] bg-[#E8A849]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMode('overview')}
            className={`relative pb-1 font-medium whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'overview'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Görev Kuyruğu
            {mode === 'overview' && (
              <span className="absolute left-0 right-0 -bottom-[13px] h-[2px] bg-[#E8A849]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMode('hierarchy')}
            className={`relative pb-1 inline-flex items-center gap-1.5 font-medium whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'hierarchy'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Crown className="w-3.5 h-3.5 text-[#E8A849]" />
            <span>Ajan Piramidi</span>
            {mode === 'hierarchy' && (
              <span className="absolute left-0 right-0 -bottom-[13px] h-[2px] bg-[#E8A849]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMode('chat')}
            className={`relative pb-1 inline-flex items-center gap-1.5 font-medium whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'chat'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Sohbet</span>
            {mode === 'chat' && (
              <span className="absolute left-0 right-0 -bottom-[13px] h-[2px] bg-[#E8A849]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMode('code')}
            className={`relative pb-1 inline-flex items-center gap-1.5 font-medium whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'code'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span className="font-mono text-xs text-[#E8A849]">Py</span>
            <span>Kod Terminali</span>
            {mode === 'code' && (
              <span className="absolute left-0 right-0 -bottom-[13px] h-[2px] bg-[#E8A849]" />
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span>
            Kota {state.modelConfig?.usedWebQueriesToday ?? 0}/{currentLimit}
          </span>
          {props.onUpdateQuota && currentLimit < 20000 && (
            <button
              type="button"
              onClick={() => props.onUpdateQuota?.(Math.min(20000, currentLimit + 1000))}
              className="text-[#0284C7] dark:text-[#7DD3FC] hover:underline cursor-pointer"
              title="Günlük web kotasını +1000 artır"
            >
              +1000
            </button>
          )}
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={props.onOpenResults}
            className="text-[#D9822B] dark:text-[#E8A849] hover:underline cursor-pointer"
          >
            Sonuçlar
          </button>
        </div>
      </div>

      {mode === 'acra' ? (
        <AcraBasliderConsole
          memory={props.acraMemory}
          sessions={props.acraSessions}
          knowledgeTraces={props.knowledgeTraces}
          running={props.acraRunning}
          liveProgress={props.acraLiveProgress}
          onRunAcra={props.onRunAcra}
          onRunAutonomousAcra={props.onRunAutonomousAcra}
          onResetAcraMemory={props.onResetAcraMemory}
        />
      ) : mode === 'hierarchy' ? (
        <MicroBrainCommandConsole
          customAgents={props.customMicroAgents}
          reports={props.hierarchyReports}
          onRunHierarchy={props.onRunHierarchy}
          onSpawnMicroAgent={props.onSpawnMicroAgent}
          onDeleteMicroAgent={props.onDeleteMicroAgent}
        />
      ) : mode === 'chat' ? (
        <ChatView
          state={state}
          evolution={evolution}
          isDark={isDark}
          onSendMessage={props.onSendMessage}
          onFeedback={props.onFeedback}
          onTriggerThought={props.onTriggerThought}
          onRunQuickTrain={props.onRunQuickTrain}
          onToggleAutonomous={props.onToggleAutonomous}
          onToggleVoice={props.onToggleVoice}
        />
      ) : mode === 'code' ? (
        <MiniCodeTerminal />
      ) : (
        <>
          {/* Clean Unified 4-Column Executive Telemetry Bar */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80">
              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Aktif Araştırma</div>
                <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {runningTask
                    ? runningTask.topic
                    : nextTask
                      ? `Hazır: ${nextTask.topic}`
                      : 'Aktif görev yok'}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {runningTask
                    ? '10 adımlı araştırma yürütülüyor'
                    : nextTask
                      ? `${nextTask.completedSubtopics.length}/${nextTask.subtopics.length} alt başlık tamamlandı`
                      : 'Yeni konu ekleyin veya 10 hedef planlayın'}
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Etkin Ajan</div>
                <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  {state.activeAgent ? (
                    <Loader2 className="w-4 h-4 text-[#38BDF8] animate-spin shrink-0" />
                  ) : (
                    <Cpu className="w-4 h-4 text-[#E8A849] shrink-0" />
                  )}
                  <span className="truncate">{activeAgentLabel}</span>
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {latestRun ? `${latestRun.outcome} · ${formatRelativeTime(latestRun.timestamp)}` : 'Beklemede'}
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Hedefler & Başarı</div>
                <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-white">
                  {doneToday}/{dailyGoal} bugün · {doneWeek}/{weeklyGoal} hafta
                </div>
                <div className="mt-1 text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {evolution.verifiedFactsCount} bağ · %{evolution.verifiedAccuracy} doğruluk
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Kalite & Hata Durumu</div>
                <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-white">
                  <span className={failedTasks.length > 0 ? 'text-rose-500' : ''}>{failedTasks.length} hata</span>
                  <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                  <span className={evolution.unresolvedConflicts > 0 ? 'text-amber-500' : ''}>
                    {evolution.unresolvedConflicts} çelişki
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {latestReport
                    ? `Son Brier hatası: ${latestReport.measuredErrorRate}`
                    : `${completedTasks.length}/${tasks.length} görev tamamlandı`}
                </div>
              </div>
            </div>

            <div className="px-4 py-2.5 border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0B0F17] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0 text-slate-600 dark:text-slate-400">
                <Server
                  className={`w-3.5 h-3.5 shrink-0 ${
                    backendHealth.connected ? 'text-emerald-500' : 'text-amber-500'
                  }`}
                />
                <span className="truncate">{backendHealth.modelLabel}</span>
              </div>

              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={autoRunEnabled}
                    onChange={props.onToggleAutoRun}
                    className="accent-[#E8A849]"
                  />
                  <span>Sıradakini otomatik yürüt</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowAutomation((v) => !v)}
                  className="text-slate-700 dark:text-slate-300 hover:text-[#D9822B] dark:hover:text-[#E8A849] font-medium cursor-pointer"
                >
                  {showAutomation
                    ? 'Otomasyonu Gizle'
                    : `Otomasyon Kuralları (${props.automationRules.length})`}
                </button>
              </div>
            </div>
          </section>

          {/* Goal Creator & Quick Orchestrator Controls */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                  Ana Ajan Görev Yönetimi
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Yeni araştırma hedefi verin, gerçek Gemini ajan döngüsünü veya 9 bilgi alanından çoklu planlamayı başlatın.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={props.onPlanGeminiGoals}
                  disabled={Boolean(runningTaskId) || !backendHealth.geminiConfigured}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-500/50 bg-sky-500/10 text-xs font-medium text-sky-700 dark:text-sky-300 hover:border-sky-400 disabled:opacity-40 transition-colors cursor-pointer"
                  title={backendHealth.geminiConfigured ? 'Gemini ile akıllı hedefler üret' : 'GEMINI_API_KEY yapılandırılmadı'}
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>Gemini ile Planla</span>
                </button>
                <button
                  type="button"
                  onClick={props.onPlanAutonomous10}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#E8A849] transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#E8A849]" />
                  <span>Çok Alanlı 10 Hedef</span>
                </button>
                <button
                  type="button"
                  onClick={props.onRunNextRunnable}
                  disabled={!nextTask || Boolean(runningTaskId) || !quota.allowed}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  {runningTaskId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>Sıradakini Yürüt</span>
                </button>
              </div>
            </div>
            {props.agentErrorNote && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{props.agentErrorNote}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  placeholder="Araştırılacak konu (ör. CRISPR gen düzenleme, Bayes teoremi, termodinamik...)"
                  className="flex-1 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849]"
                />
                <button
                  type="submit"
                  disabled={!topicInput.trim()}
                  className="h-10 px-4 rounded-lg bg-[#38BDF8] text-[#070A0F] text-xs font-semibold hover:bg-[#7DD3FC] disabled:opacity-40 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Görev Ekle</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-300">Kaynaklar:</span>
                {ADAPTER_OPTIONS.map((ad) => (
                  <label key={ad.id} className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={selectedAdapters.includes(ad.id)}
                      onChange={() => toggleAdapter(ad.id)}
                      className="accent-[#38BDF8]"
                    />
                    <span className="text-slate-800 dark:text-slate-200">{ad.label}</span>
                    <span className="text-[11px] text-slate-400">({ad.note})</span>
                  </label>
                ))}
              </div>
            </form>
          </section>

          {showAutomation && (
            <AutomationPanel
              rules={props.automationRules}
              runningRuleId={props.runningRuleId}
              geminiConfigured={Boolean(backendHealth.geminiConfigured)}
              onCreateRule={props.onCreateAutomationRule}
              onToggleRule={props.onToggleAutomationRule}
              onRunRule={props.onRunAutomationRule}
              onDeleteRule={props.onDeleteAutomationRule}
            />
          )}

          {/* Task Queue & 10-Step Agent Pipeline Inspector */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <section className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-lg font-semibold text-slate-900 dark:text-white">
                  Görev Kuyruğu ({filteredTasks.length})
                </h2>
                <div className="flex items-center gap-3 text-xs">
                  {(
                    [
                      ['all', 'Tümü'],
                      ['active', 'Aktif'],
                      ['done', 'Tamamlanan'],
                      ['error', 'Hatalı'],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTaskFilter(id)}
                      className={`pb-0.5 cursor-pointer transition-colors ${
                        taskFilter === id
                          ? 'text-slate-900 dark:text-white border-b-2 border-[#E8A849] font-medium'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {filteredTasks.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                  Bu görünümde görev yok. Yukarıdan yeni bir konu ekleyin veya 10 çok alanlı hedef planlayın.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredTasks.map((task) => {
                    const isRunning = runningTaskId === task.id;
                    const isExpanded = expandedTaskId === task.id;
                    const pct =
                      task.subtopics.length > 0
                        ? Math.round((task.completedSubtopics.length / task.subtopics.length) * 100)
                        : 0;
                    const depth = task.comprehensionDepth || 'yok';

                    return (
                      <div key={task.id} className="py-4 space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              <span
                                className={
                                  task.status === 'tamamlandi'
                                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                    : task.status === 'hata'
                                      ? 'text-rose-500 font-semibold'
                                      : isRunning
                                        ? 'text-sky-500 font-semibold'
                                        : 'text-amber-600 dark:text-amber-400'
                                }
                              >
                                {isRunning ? 'Yürütülüyor...' : STATUS_LABELS[task.status]}
                              </span>
                              <span>·</span>
                              <span>{DOMAIN_LABELS[task.domain || 'biyoloji']}</span>
                              <span>·</span>
                              <span>Öncelik {task.priority}/5</span>
                              <span>·</span>
                              <span>{DEPTH_LABELS[depth]}</span>
                              {(task.attempts || 0) > 0 && (
                                <>
                                  <span>·</span>
                                  <span>
                                    Deneme {task.attempts}/{task.maxRetries ?? 3}
                                  </span>
                                </>
                              )}
                            </div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                              {task.topic}
                            </h3>
                            <div className="mt-1.5 flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              <div className="w-28 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full transition-all ${
                                    task.status === 'tamamlandi' ? 'bg-emerald-500' : 'bg-[#E8A849]'
                                  }`}
                                  style={{width: `${pct}%`}}
                                />
                              </div>
                              <span>
                                {task.completedSubtopics.length}/{task.subtopics.length} alt başlık
                              </span>
                              <span>{task.sources.length} kaynak</span>
                              {task.lastDurationMs !== undefined && <span>{task.lastDurationMs} ms</span>}
                            </div>
                            {task.errorMessage && (
                              <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>{task.errorMessage}</span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {task.status === 'hata' ? (
                              <button
                                type="button"
                                onClick={() => props.onRetryTask(task.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Yeniden Dene</span>
                              </button>
                            ) : (
                              task.status !== 'tamamlandi' && (
                                <>
                                  {backendHealth.geminiConfigured && (
                                    <button
                                      type="button"
                                      disabled={Boolean(runningTaskId)}
                                      onClick={() => props.onRunGeminiTask(task.id)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#38BDF8] text-[#070A0F] text-xs font-semibold hover:bg-[#7DD3FC] disabled:opacity-40 cursor-pointer"
                                      title="Gerçek Gemini Ajan + Google Search + Araçlar ile çalıştır"
                                    >
                                      {isRunning ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Bot className="w-3.5 h-3.5" />
                                      )}
                                      <span>Ajanla Çalıştır</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={Boolean(runningTaskId) || !quota.allowed}
                                    onClick={() => props.onRunTaskStep(task.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 cursor-pointer"
                                  >
                                    {isRunning ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Play className="w-3.5 h-3.5" />
                                    )}
                                    <span>{task.completedSubtopics.length > 0 ? 'Devam Et' : 'Başlat'}</span>
                                  </button>
                                </>
                              )
                            )}
                            {task.status !== 'tamamlandi' && task.status !== 'duraklatildi' && (
                              <button
                                type="button"
                                onClick={() => props.onPauseTask(task.id)}
                                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                title="Duraklat"
                                aria-label="Duraklat"
                              >
                                <Pause className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => props.onBoostPriority(task.id)}
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#E8A849] cursor-pointer"
                              title="Önceliği artır"
                              aria-label="Önceliği artır"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              title="10 adımlı ajan akışını göster"
                              aria-label="Ajan adımlarını aç/kapat"
                            >
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => props.onDeleteTask(task.id)}
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 cursor-pointer"
                              title="Görevi sil"
                              aria-label="Görevi sil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-2 rounded-lg bg-slate-50 dark:bg-[#0D121A] border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              10 Adımlı Ajan İş Akışı
                            </div>
                            {task.pipelineSteps && task.pipelineSteps.length > 0 ? (
                              <ol className="space-y-1.5 text-xs">
                                {task.pipelineSteps.map((step) => (
                                  <li key={step.stepNumber} className="flex items-start justify-between gap-2">
                                    <div className="flex items-start gap-2 min-w-0">
                                      <span
                                        className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${STEP_STATUS_DOT[step.status]}`}
                                      />
                                      <div className="min-w-0">
                                        <span className="font-medium text-slate-800 dark:text-slate-100">
                                          {step.stepNumber}. {step.label}
                                        </span>
                                        <span className="text-slate-400"> · {AGENT_LABEL[step.agent]}</span>
                                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                          {step.detail}
                                        </div>
                                      </div>
                                    </div>
                                    {step.durationMs !== undefined && step.durationMs > 0 && (
                                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                        {step.durationMs} ms
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ol>
                            ) : (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Görev henüz başlatılmadı; ilk çalıştırmada 10 adım kayıt altına alınır.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right Column: 8-Agent Roster + Real Execution History */}
            <aside className="xl:col-span-4 space-y-6">
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-base font-semibold text-slate-900 dark:text-white">
                    Ajan Kadrosu (Ana + 8 Uzman)
                  </h2>
                  <button
                    type="button"
                    onClick={props.onOpenMind}
                    className="text-[11px] font-mono text-[#0284C7] dark:text-[#7DD3FC] hover:underline cursor-pointer"
                  >
                    Bilgi Ağı
                  </button>
                </div>
                <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {AGENT_ROSTER.map((agent) => {
                    const last = lastRunByAgent.get(agent.id);
                    const isWorking = state.activeAgent === agent.id;
                    return (
                      <div key={agent.id} className="py-2 flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isWorking
                                  ? 'bg-sky-400 animate-pulse'
                                  : last
                                    ? last.ok
                                      ? 'bg-emerald-500'
                                      : 'bg-rose-500'
                                    : 'bg-slate-400'
                              }`}
                            />
                            <span>{agent.name}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                            {last ? last.outcome : agent.responsibility}
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 shrink-0 whitespace-nowrap">
                          {last ? formatRelativeTime(last.timestamp) : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#E8A849]" />
                  <h2 className="font-serif text-base font-semibold text-slate-900 dark:text-white">
                    Son Ajan Çalışmaları ({runHistory.length})
                  </h2>
                </div>
                {runHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bir görev çalıştırıldığında gerçek süreler ve sonuçlar burada listelenir.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200/80 dark:divide-slate-800 max-h-[260px] overflow-y-auto text-xs">
                    {runHistory
                      .slice(-12)
                      .reverse()
                      .map((rec) => (
                        <div key={rec.id} className="py-2 space-y-0.5">
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            <span className={rec.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                              {AGENT_LABEL[rec.agent]}
                            </span>
                            <span>
                              {rec.durationMs} ms · {formatRelativeTime(rec.timestamp)}
                            </span>
                          </div>
                          <div className="text-slate-800 dark:text-slate-200 font-medium truncate">
                            {rec.topic}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {rec.outcome}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
