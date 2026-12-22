import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Brain,
  FileCheck2,
  ListChecks,
  LogIn,
  LogOut,
  Moon,
  Sun,
} from 'lucide-react';
import {onAuthStateChanged, type User} from 'firebase/auth';
import {
  addBenchmarkItem,
  addManualRelation,
  addResponseRule,
  applyFeedback,
  bulkTeachText,
  computeEvolution,
  createBlankState,
  createInitialState,
  deleteBenchmarkItem,
  deleteConcept,
  deleteEdge,
  deleteResponseRule,
  fireConceptWave,
  generateAutonomousThought,
  importStateJSON,
  installKnowledgePack,
  loadState,
  normalizeLoadedState,
  processUserInput,
  runSelfTrainingEpochs,
} from './engine/kozaEngine';
import {
  analyzeResearchSource,
  detectContradictions,
  mergeDuplicateConcepts,
  recordEdgeReview,
  resolveContradiction,
  runBenchmarkEvaluation,
} from './engine/labEngine';
import {applySynapticPruning} from './engine/mindEngine';
import {createResearchTask} from './engine/researchAgent';
import {
  buildInitialPipeline,
  getNextRunnableTask,
  inferDomainForTopic,
  orchestrateTaskStep,
  planMultiDomainGoals,
} from './engine/agentOrchestrator';
import {WebAdapterId} from './engine/webSearchAdapters';
import {
  createVocabularyEntry,
  evaluateGrammarQuiz,
  evaluateVocabularyQuiz,
} from './engine/languageEngine';
import {
  BackendHealthStatus,
  checkBackendStatus,
  createDefaultModelConfig,
} from './engine/modelAdapter';
import {appendEventLog} from './engine/securityManager';
import {
  createMemorySnapshot,
  deleteMemorySnapshot,
  listMemorySnapshots,
  loadStateFromIndexedDB,
  restoreMemorySnapshot,
  saveStateToIndexedDB,
} from './engine/memoryDb';
import {
  AgentRunRecord,
  CuriosityItem,
  ExtractedClaim,
  KnowledgeDomainId,
  KozaMemoryState,
  MemorySnapshotMeta,
  ModelAdapterConfig,
  PersonalMemoryItem,
  RelationType,
  SupportedLang,
  VocabularyEntry,
  WebSourceRecord,
} from './engine/types';
import {
  auth,
  signInWithGooglePopup,
  signOutCurrentUser,
} from './services/firebase';
import {
  AutomationRule,
  deleteCloudAutomationRule,
  loadCloudAutomationRules,
  logCloudAgentRun,
  saveCloudAutomationRule,
  syncClaimsToCloud,
  syncTaskToCloud,
  upsertUserProfile,
} from './services/repository';
import {TasksDashboard} from './components/TasksDashboard';
import {ResultsCenter, ResultsCenterTab} from './components/ResultsCenter';
import {MindHub} from './components/MindHub';
import {PWAInstallButton} from './components/PWAInstallButton';
import {OfflineIndicator} from './components/OfflineIndicator';
import {
  HierarchyExecutionReport,
  HierarchyTaskMode,
  MicroBrainAgent,
  MicroSkillId,
  runPresidentForemanWorkers,
  spawnCustomMicroAgent,
} from './engine/microBrainHierarchy';
import {
  AcraLiveProgress,
  AcraMemoryState,
  AcraSessionResult,
  AutonomousKnowledgeTrace,
} from './engine/acra/types';
import {
  createInitialAcraMemory,
  loadAcraMemoryFromIndexedDB,
  saveAcraMemoryToIndexedDB,
} from './engine/acra/acraMemory';
import {runBasliderAcra} from './engine/acra/basliderCore';
import {runAutonomousKnowledgePipeline} from './engine/acra/acraKnowledgePipeline';

const DEFAULT_AUTOMATION_RULES: AutomationRule[] = [
  {
    id: 'rule-conflict-audit',
    name: 'Çelişki doğrulama taraması',
    triggerType: 'conflict_detected',
    intervalMinutes: 30,
    targetDomain: 'tum_alanlar',
    engine: 'yerel_hibrit',
    agentPipeline: ['ana_ajan', 'dogrulama', 'test', 'merak'],
    enabled: true,
    maxDailyRuns: 6,
    runsToday: 0,
    lastOutcome: 'Hazır',
    updatedAt: Date.now(),
  },
  {
    id: 'rule-deep-research',
    name: 'Periyodik derin araştırma',
    triggerType: 'interval',
    intervalMinutes: 60,
    targetDomain: 'bilgisayar',
    engine: 'gemini',
    agentPipeline: ['ana_ajan', 'arastirma', 'ogrenme', 'dogrulama', 'hafiza'],
    enabled: false,
    maxDailyRuns: 8,
    runsToday: 0,
    lastOutcome: 'Etkinleştirildiğinde çalışır',
    updatedAt: Date.now(),
  },
];

type TabId = 'tasks' | 'results' | 'mind';

const NAV_ITEMS: Array<{id: TabId; label: string; icon: typeof Brain}> = [
  {id: 'tasks', label: 'Görevler', icon: ListChecks},
  {id: 'results', label: 'Sonuçlar', icon: FileCheck2},
  {id: 'mind', label: 'Zihin', icon: Brain},
];

function speakTurkish(text: string) {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'tr-TR';
    utter.rate = 0.96;
    utter.pitch = 1.02;
    const voices = window.speechSynthesis.getVoices();
    const trVoice = voices.find((v) => v.lang.toLowerCase().startsWith('tr'));
    if (trVoice) utter.voice = trVoice;
    window.speechSynthesis.speak(utter);
  } catch {
    // Gracefully ignore speech errors on unsupported browsers
  }
}

export default function App() {
  const [state, setState] = useState<KozaMemoryState>(() => loadState());
  const [snapshots, setSnapshots] = useState<MemorySnapshotMeta[]>([]);
  const [activeTab, setActiveTab] = useState<TabId>('tasks');
  const [tasksMode, setTasksMode] = useState<'acra' | 'overview' | 'hierarchy' | 'chat'>('acra');
  const [resultsSubTab, setResultsSubTab] = useState<ResultsCenterTab>('reports');
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [runningRuleId, setRunningRuleId] = useState<string | null>(null);
  const [autoRunEnabled, setAutoRunEnabled] = useState<boolean>(false);
  const [agentErrorNote, setAgentErrorNote] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(() => {
    try {
      const raw = localStorage.getItem('koza_automation_rules');
      if (raw) {
        const parsed = JSON.parse(raw) as AutomationRule[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_AUTOMATION_RULES;
  });
  const [customMicroAgents, setCustomMicroAgents] = useState<MicroBrainAgent[]>(() => {
    try {
      const raw = localStorage.getItem('koza_custom_micro_agents');
      if (raw) {
        const parsed = JSON.parse(raw) as MicroBrainAgent[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [hierarchyReports, setHierarchyReports] = useState<HierarchyExecutionReport[]>([]);
  const [acraMemory, setAcraMemory] = useState<AcraMemoryState>(() => createInitialAcraMemory());
  const [acraSessions, setAcraSessions] = useState<AcraSessionResult[]>([]);
  const [knowledgeTraces, setKnowledgeTraces] = useState<AutonomousKnowledgeTrace[]>([]);
  const [acraRunning, setAcraRunning] = useState<boolean>(false);
  const [acraLiveProgress, setAcraLiveProgress] = useState<AcraLiveProgress | null>(null);
  const acraHydratedRef = useRef<boolean>(false);
  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus>({
    connected: false,
    backgroundWorkerActive: false,
    modelAvailable: false,
    geminiConfigured: false,
    modelLabel: 'Harici model bağlı değil (Statik/Tarayıcı modu)',
    dailyQueriesUsed: 0,
    dailyQueryLimit: 5000,
    serverTaskCount: 0,
  });
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('koza_theme');
      if (saved) return saved === 'dark';
    } catch {
      // ignore
    }
    return true;
  });

  const lastActivityRef = useRef<number>(Date.now());
  const stateRef = useRef<KozaMemoryState>(state);
  const acraMemoryRef = useRef<AcraMemoryState>(acraMemory);
  const hydratedRef = useRef<boolean>(false);

  stateRef.current = state;
  acraMemoryRef.current = acraMemory;

  const evolution = useMemo(() => computeEvolution(state), [state]);

  // Hydrate persistent state & versioned snapshots from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [stored, snaps, storedAcra] = await Promise.all([
        loadStateFromIndexedDB(),
        listMemorySnapshots(),
        loadAcraMemoryFromIndexedDB(),
      ]);
      if (cancelled) return;
      if (stored) {
        const normalized = normalizeLoadedState(stored);
        stateRef.current = normalized;
        setState(normalized);
      } else {
        await saveStateToIndexedDB(stateRef.current);
      }
      if (storedAcra) {
        acraMemoryRef.current = storedAcra;
        setAcraMemory(storedAcra);
      } else {
        await saveAcraMemoryToIndexedDB(acraMemoryRef.current);
      }
      setSnapshots(snaps);
      hydratedRef.current = true;
      acraHydratedRef.current = true;
    })();
    void checkBackendStatus().then((status) => {
      if (!cancelled) setBackendHealth(status);
    });
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (user && user.emailVerified) {
        void upsertUserProfile(user).catch(() => {});
        void loadCloudAutomationRules(user.uid)
          .then((cloudRules) => {
            if (!cancelled && cloudRules.length > 0) {
              setAutomationRules(cloudRules);
            }
          })
          .catch(() => {});
      }
    });
    return () => {
      cancelled = true;
      unsubscribeAuth();
    };
  }, []);

  // Keep automation rules persisted locally when signed out
  useEffect(() => {
    try {
      localStorage.setItem('koza_automation_rules', JSON.stringify(automationRules));
    } catch {
      // ignore
    }
  }, [automationRules]);

  // Persist custom API-free micro-brain agents locally
  useEffect(() => {
    try {
      localStorage.setItem('koza_custom_micro_agents', JSON.stringify(customMicroAgents));
    } catch {
      // ignore
    }
  }, [customMicroAgents]);

  // Theme sync
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('koza_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isDark ? '#090C11' : '#F6F8FB');
  }, [isDark]);

  // Debounced persistence to IndexedDB
  useEffect(() => {
    if (!hydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveStateToIndexedDB(state);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [state]);

  // Persist Başlider ACRA 4-layer memory to IndexedDB
  useEffect(() => {
    if (!acraHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveAcraMemoryToIndexedDB(acraMemory);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [acraMemory]);

  // Autonomous analytical reflection when idle
  useEffect(() => {
    if (!state.autonomousMode) return;
    const timer = window.setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs >= 65_000) {
        lastActivityRef.current = Date.now();
        setState((prev) => generateAutonomousThought(prev));
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [state.autonomousMode]);

  const handleSendMessage = useCallback((text: string) => {
    lastActivityRef.current = Date.now();
    setState((prev) => {
      const next = processUserInput(prev, text);
      const lastMsg = next.messages[next.messages.length - 1];
      if (next.voiceEnabled && lastMsg && lastMsg.role === 'koza') {
        speakTurkish(lastMsg.text);
      }
      return next;
    });
  }, []);

  const handleFireWave = useCallback((conceptId: string) => {
    lastActivityRef.current = Date.now();
    setState((prev) => fireConceptWave(prev, conceptId));
  }, []);

  const handleFeedback = useCallback((msgId: string, rating: 'good' | 'bad') => {
    lastActivityRef.current = Date.now();
    setState((prev) => applyFeedback(prev, msgId, rating));
  }, []);

  const handleTriggerThought = useCallback(() => {
    lastActivityRef.current = Date.now();
    setState((prev) => {
      const next = generateAutonomousThought(prev);
      const lastMsg = next.messages[next.messages.length - 1];
      if (next.voiceEnabled && lastMsg && lastMsg.role === 'thought') {
        speakTurkish(lastMsg.text);
      }
      return next;
    });
  }, []);

  const handleQuickTrain = useCallback(() => {
    lastActivityRef.current = Date.now();
    setState((prev) => runSelfTrainingEpochs(prev, 5).state);
  }, []);

  const handleRunPruning = useCallback(() => {
    lastActivityRef.current = Date.now();
    const res = applySynapticPruning(stateRef.current, {forceDecayAllUnverified: true});
    stateRef.current = res.state;
    setState(res.state);
    return {decayedCount: res.decayedCount, prunedCount: res.prunedCount};
  }, []);

  const handleNavigateCuriosity = useCallback(
    (item: CuriosityItem) => {
      if (item.actionType === 'lab') {
        setResultsSubTab('lab');
        setActiveTab('results');
      } else if (item.actionType === 'research') {
        setTasksMode('overview');
        setActiveTab('tasks');
      } else {
        setTasksMode('chat');
        setActiveTab('tasks');
        if (item.suggestedPrompt) {
          handleSendMessage(item.suggestedPrompt);
        }
      }
    },
    [handleSendMessage],
  );

  // Lab & Benchmark handlers
  const handleRunBenchmark = useCallback(() => {
    lastActivityRef.current = Date.now();
    setState((prev) => runBenchmarkEvaluation(prev).state);
  }, []);

  const handleScanContradictions = useCallback((): number => {
    lastActivityRef.current = Date.now();
    const res = detectContradictions(stateRef.current);
    stateRef.current = res.state;
    setState(res.state);
    return res.conflictsFound;
  }, []);

  const handleResolveContradiction = useCallback(
    (edgeId: string, action: 'keep' | 'reject') => {
      lastActivityRef.current = Date.now();
      setState((prev) => resolveContradiction(prev, edgeId, action));
    },
    [],
  );

  const handleRecordReview = useCallback((edgeId: string, remembered: boolean) => {
    lastActivityRef.current = Date.now();
    setState((prev) => recordEdgeReview(prev, edgeId, remembered));
  }, []);

  const handleAddBenchmark = useCallback(
    (
      question: string,
      subjectLabel: string,
      expectedKeywords: string,
      relation?: RelationType,
    ) => {
      lastActivityRef.current = Date.now();
      setState((prev) => addBenchmarkItem(prev, question, subjectLabel, expectedKeywords, relation));
    },
    [],
  );

  const handleDeleteBenchmark = useCallback((itemId: string) => {
    lastActivityRef.current = Date.now();
    setState((prev) => deleteBenchmarkItem(prev, itemId));
  }, []);

  // Koza 4.5 Autonomous Multi-Agent Research Orchestrator handlers
  const handleCreateResearchTask = useCallback((topic: string, adapters: WebAdapterId[]) => {
    lastActivityRef.current = Date.now();
    setState((prev) => {
      const task = createResearchTask(topic, 'kullanici', 4, adapters);
      task.domain = inferDomainForTopic(topic);
      task.pipelineSteps = buildInitialPipeline(topic);
      task.attempts = 0;
      task.maxRetries = prev.modelConfig?.maxRetriesPerTask ?? 3;
      task.comprehensionDepth = 'yok';
      const next: KozaMemoryState = {
        ...prev,
        researchTasks: [task, ...(prev.researchTasks || [])],
        eventLog: [...(prev.eventLog || [])],
        updatedAt: Date.now(),
      };
      appendEventLog(next, 'info', 'AnaAjan', `"${topic}" araştırma görevi kuyruğa eklendi.`);
      return next;
    });
  }, []);

  const handlePlanAutonomous10 = useCallback(() => {
    lastActivityRef.current = Date.now();
    setState((prev) => planMultiDomainGoals(prev, 10).state);
  }, []);

  const handleRunResearchStep = useCallback(
    async (taskId: string) => {
      if (runningTaskId) return;
      lastActivityRef.current = Date.now();
      setRunningTaskId(taskId);
      setState((prev) => ({...prev, activeAgent: 'arastirma'}));
      try {
        const res = await orchestrateTaskStep(stateRef.current, taskId);
        stateRef.current = res.state;
        setState(res.state);
        if (authUser?.emailVerified) {
          const updated = (res.state.researchTasks || []).find((t) => t.id === taskId);
          if (updated) {
            void syncTaskToCloud(authUser.uid, updated).catch(() => {});
            if (updated.extractedClaims && updated.extractedClaims.length > 0) {
              void syncClaimsToCloud(authUser.uid, updated.id, updated.extractedClaims).catch(() => {});
            }
          }
        }
      } finally {
        setRunningTaskId(null);
      }
    },
    [authUser, runningTaskId],
  );

  // Real server-side Gemini Agent execution (Google Search grounding + function calling)
  const handleRunGeminiTask = useCallback(
    async (taskId: string) => {
      if (runningTaskId) return;
      const target = (stateRef.current.researchTasks || []).find((t) => t.id === taskId);
      if (!target) return;
      setAgentErrorNote(null);
      setRunningTaskId(taskId);
      setState((prev) => ({...prev, activeAgent: 'ana_ajan'}));
      try {
        const response = await fetch('/api/agent/execute', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            topic: target.topic,
            domain: target.domain || inferDomainForTopic(target.topic),
            existingConcepts: Object.keys(stateRef.current.concepts).slice(0, 12),
            existingConflicts: target.contradictions.slice(0, 5),
          }),
        });
        const data = (await response.json()) as {
          error?: string;
          summary?: string;
          sources?: WebSourceRecord[];
          claims?: ExtractedClaim[];
          contradictions?: string[];
          followUpGoals?: Array<{topic: string; domain: KnowledgeDomainId; priority: number; reason: string}>;
          steps?: Array<{agent: AgentRunRecord['agent']; action: string; outcome: string; ok: boolean; durationMs: number}>;
          durationMs?: number;
        };
        if (!response.ok) {
          setAgentErrorNote(data.error || 'Gemini ajan çalıştırması başarısız oldu.');
          setState((prev) => ({...prev, activeAgent: null}));
          return;
        }

        const now = Date.now();
        const newSources = data.sources || [];
        const newClaims = data.claims || [];
        const newConflicts = data.contradictions || [];
        const newGoals = data.followUpGoals || [];
        const newRuns: AgentRunRecord[] = (data.steps || []).map((st, i) => ({
          id: `gemrun-${now.toString(36)}-${i}`,
          agent: st.agent,
          taskId: target.id,
          topic: target.topic,
          action: st.action,
          outcome: st.outcome,
          ok: st.ok,
          durationMs: st.durationMs,
          timestamp: now,
        }));

        const updatedTask = {
          ...target,
          status: 'tamamlandi' as const,
          activeAgent: 'ana_ajan' as const,
          completedSubtopics: [...target.subtopics],
          sources: [...target.sources, ...newSources.filter((s) => !target.sources.some((e) => e.url === s.url))],
          extractedClaims: [...(target.extractedClaims || []), ...newClaims].slice(-36),
          contradictions: Array.from(new Set([...target.contradictions, ...newConflicts])),
          followUpQuestions: Array.from(
            new Set([...target.followUpQuestions, ...newGoals.map((g) => `${g.topic} — ${g.reason}`)]),
          ).slice(0, 6),
          synthesizedSummary: data.summary || target.synthesizedSummary,
          comprehensionDepth: (newSources.length > 0 ? 'derin_metin' : target.comprehensionDepth || 'yuzeysel') as
            | 'yok'
            | 'yuzeysel'
            | 'derin_metin',
          lastDurationMs: data.durationMs || 0,
          errorMessage: undefined,
          updatedAt: now,
          lastStepAt: now,
        };

        const queuedFollowUps = newGoals
          .filter(
            (g) =>
              !(stateRef.current.researchTasks || []).some(
                (t) => t.topic.toLocaleLowerCase('tr-TR') === g.topic.toLocaleLowerCase('tr-TR'),
              ),
          )
          .map((g) => {
            const nt = createResearchTask(g.topic, 'koza_merak', g.priority, [
              'wikipedia_tr',
              'openalex',
              'arxiv',
              'crossref',
              'wikipedia_en',
            ]);
            nt.domain = g.domain;
            nt.pipelineSteps = buildInitialPipeline(g.topic);
            nt.comprehensionDepth = 'yok';
            return nt;
          });

        setState((prev) => {
          const next: KozaMemoryState = {
            ...prev,
            researchTasks: [
              ...queuedFollowUps,
              ...(prev.researchTasks || []).map((t) => (t.id === taskId ? updatedTask : t)),
            ],
            agentRunHistory: [...(prev.agentRunHistory || []), ...newRuns].slice(-80),
            activeAgent: null,
            eventLog: [...(prev.eventLog || [])],
            updatedAt: now,
          };
          appendEventLog(
            next,
            'info',
            'GeminiAjan',
            `"${target.topic}" gerçek Gemini ajan döngüsüyle tamamlandı (${newSources.length} kaynak, ${newClaims.length} iddia).`,
          );
          return next;
        });

        if (authUser?.emailVerified) {
          void syncTaskToCloud(authUser.uid, updatedTask).catch(() => {});
          if (newClaims.length > 0) {
            void syncClaimsToCloud(authUser.uid, updatedTask.id, newClaims).catch(() => {});
          }
          void logCloudAgentRun(authUser.uid, {
            id: `ar-${now.toString(36)}`,
            taskId: updatedTask.id,
            agent: 'ana_ajan',
            mode: 'gemini',
            topic: updatedTask.topic,
            action: 'Gerçek Gemini ajan çalıştırması',
            outcome: `${newSources.length} kaynak, ${newClaims.length} iddia, ${queuedFollowUps.length} yeni hedef`,
            ok: true,
            durationMs: data.durationMs || 0,
            citationCount: newSources.length,
          }).catch(() => {});
        }
      } catch (err) {
        setAgentErrorNote(err instanceof Error ? err.message : 'Sunucu ajan bağlantısı başarısız.');
        setState((prev) => ({...prev, activeAgent: null}));
      } finally {
        setRunningTaskId(null);
      }
    },
    [authUser, runningTaskId],
  );

  const handlePlanGeminiGoals = useCallback(async () => {
    setAgentErrorNote(null);
    try {
      const response = await fetch('/api/agent/plan', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          count: 5,
          useGemini: true,
          existingTopics: (stateRef.current.researchTasks || []).map((t) => t.topic).slice(0, 20),
          weakConcepts: Object.values(stateRef.current.concepts)
            .sort((a, b) => a.confidence - b.confidence)
            .slice(0, 10)
            .map((c) => c.label),
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        goals?: Array<{topic: string; domain: KnowledgeDomainId; priority: number; reason: string}>;
      };
      if (!response.ok || !data.goals) {
        setAgentErrorNote(data.error || 'Gemini planlama hatası.');
        return;
      }
      const created = data.goals.map((g) => {
        const nt = createResearchTask(g.topic, 'koza_merak', g.priority, [
          'wikipedia_tr',
          'openalex',
          'arxiv',
          'crossref',
          'wikipedia_en',
        ]);
        nt.domain = g.domain;
        nt.pipelineSteps = buildInitialPipeline(g.topic);
        nt.comprehensionDepth = 'yok';
        return nt;
      });
      setState((prev) => ({
        ...prev,
        researchTasks: [...created, ...(prev.researchTasks || [])],
        updatedAt: Date.now(),
      }));
      if (authUser?.emailVerified) {
        for (const nt of created) {
          void syncTaskToCloud(authUser.uid, nt).catch(() => {});
        }
      }
    } catch (err) {
      setAgentErrorNote(err instanceof Error ? err.message : 'Planlama servisine ulaşılamadı.');
    }
  }, [authUser]);

  // Automation rules CRUD + real execution
  const handleCreateAutomationRule = useCallback(
    (input: Omit<AutomationRule, 'id' | 'runsToday' | 'lastOutcome' | 'updatedAt'>) => {
      const rule: AutomationRule = {
        ...input,
        id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        runsToday: 0,
        lastOutcome: 'Hazır',
        updatedAt: Date.now(),
      };
      setAutomationRules((prev) => [rule, ...prev]);
      if (authUser?.emailVerified) {
        void saveCloudAutomationRule(authUser.uid, rule, true).catch(() => {});
      }
    },
    [authUser],
  );

  const handleToggleAutomationRule = useCallback(
    (ruleId: string) => {
      setAutomationRules((prev) =>
        prev.map((r) => {
          if (r.id !== ruleId) return r;
          const updated = {...r, enabled: !r.enabled, updatedAt: Date.now()};
          if (authUser?.emailVerified) {
            void saveCloudAutomationRule(authUser.uid, updated, false).catch(() => {});
          }
          return updated;
        }),
      );
    },
    [authUser],
  );

  const handleDeleteAutomationRule = useCallback(
    (ruleId: string) => {
      setAutomationRules((prev) => prev.filter((r) => r.id !== ruleId));
      if (authUser?.emailVerified) {
        void deleteCloudAutomationRule(authUser.uid, ruleId).catch(() => {});
      }
    },
    [authUser],
  );

  const handleRunAutomationRule = useCallback(
    async (rule: AutomationRule) => {
      if (runningRuleId) return;
      setAgentErrorNote(null);
      setRunningRuleId(rule.id);
      try {
        if (rule.engine === 'yerel_hibrit') {
          const nextTask = getNextRunnableTask(stateRef.current);
          if (!nextTask) {
            const note = 'Kuyrukta bekleyen görev bulunamadı.';
            setAutomationRules((prev) =>
              prev.map((r) => (r.id === rule.id ? {...r, lastOutcome: note, updatedAt: Date.now()} : r)),
            );
            return;
          }
          await handleRunResearchStep(nextTask.id);
          const updated: AutomationRule = {
            ...rule,
            runsToday: Math.min(rule.maxDailyRuns, rule.runsToday + 1),
            lastOutcome: `Yerel hibrit yürütüldü: ${nextTask.topic}`,
            updatedAt: Date.now(),
          };
          setAutomationRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
          if (authUser?.emailVerified) {
            void saveCloudAutomationRule(authUser.uid, updated, false).catch(() => {});
          }
          return;
        }

        const response = await fetch('/api/agent/automate', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            engine: 'gemini',
            ruleName: rule.name,
            domain: rule.targetDomain === 'tum_alanlar' ? 'biyoloji' : rule.targetDomain,
            agentPipeline: rule.agentPipeline,
          }),
        });
        const data = (await response.json()) as {error?: string; result?: {topic: string; sources: WebSourceRecord[]; claims: ExtractedClaim[]; durationMs: number}};
        if (!response.ok || !data.result) {
          setAgentErrorNote(data.error || 'Otomasyon çalıştırması başarısız oldu.');
          return;
        }
        const updated: AutomationRule = {
          ...rule,
          runsToday: Math.min(rule.maxDailyRuns, rule.runsToday + 1),
          lastOutcome: `${data.result.topic} · ${data.result.sources.length} kaynak, ${data.result.claims.length} iddia`,
          updatedAt: Date.now(),
        };
        setAutomationRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
        if (authUser?.emailVerified) {
          void saveCloudAutomationRule(authUser.uid, updated, false).catch(() => {});
          void logCloudAgentRun(authUser.uid, {
            id: `auto-${Date.now().toString(36)}`,
            ruleId: rule.id,
            agent: 'ana_ajan',
            mode: 'gemini',
            topic: data.result.topic,
            action: rule.name,
            outcome: updated.lastOutcome,
            ok: true,
            durationMs: data.result.durationMs,
            citationCount: data.result.sources.length,
          }).catch(() => {});
        }
      } catch (err) {
        setAgentErrorNote(err instanceof Error ? err.message : 'Otomasyon çağrısı başarısız.');
      } finally {
        setRunningRuleId(null);
      }
    },
    [authUser, handleRunResearchStep, runningRuleId],
  );

  const handleAuthToggle = useCallback(async () => {
    try {
      if (authUser) {
        await signOutCurrentUser();
      } else {
        await signInWithGooglePopup();
      }
    } catch (err) {
      setAgentErrorNote(err instanceof Error ? err.message : 'Giriş işlemi tamamlanamadı.');
    }
  }, [authUser]);

  const handleRunHierarchy = useCallback(
    (input: string, selectedWorkerIds?: string[], mode: HierarchyTaskMode = 'auto') => {
      const res = runPresidentForemanWorkers(
        stateRef.current,
        input,
        customMicroAgents,
        selectedWorkerIds,
        mode,
      );
      stateRef.current = res.state;
      setState(res.state);
      setCustomMicroAgents(res.updatedCustomAgents);
      setHierarchyReports((prev) => [res.report, ...prev].slice(0, 20));
    },
    [customMicroAgents],
  );

  const handleSpawnMicroAgent = useCallback(
    (params: {
      name: string;
      specialty: string;
      mission: string;
      skills: MicroSkillId[];
    }) => {
      const agent = spawnCustomMicroAgent(params);
      setCustomMicroAgents((prev) => [agent, ...prev]);
    },
    [],
  );

  const handleDeleteMicroAgent = useCallback((agentId: string) => {
    setCustomMicroAgents((prev) => prev.filter((a) => a.id !== agentId));
  }, []);

  const handleRunAcra = useCallback((input: string, selectedAgentIds?: string[]) => {
    lastActivityRef.current = Date.now();
    const result = runBasliderAcra(input, acraMemoryRef.current, {selectedAgentIds});
    acraMemoryRef.current = result.memoryAfter;
    setAcraMemory(result.memoryAfter);
    setAcraSessions((prevSessions) => [result, ...prevSessions].slice(0, 20));
  }, []);

  const handleRunAutonomousAcra = useCallback(
    async (
      input: string,
      options?: {selectedAgentIds?: string[]; forceResearch?: boolean},
    ) => {
      if (acraRunning) return;
      lastActivityRef.current = Date.now();
      setAcraRunning(true);
      setAcraLiveProgress({
        input,
        stage: 'algilaniyor',
        honestStatement: 'Bellek ve uzman alanları taranıyor...',
        whyUnknown: [],
        steps: [
          {
            title: 'Algılama & Semantik Bellek Kontrolü',
            detail: `"${input}" sorusu için mevcut doğrulanmış bilgiler kontrol ediliyor.`,
            status: 'calisiyor',
          },
        ],
      });
      try {
        const trace = await runAutonomousKnowledgePipeline(input, acraMemoryRef.current, {
          selectedAgentIds: options?.selectedAgentIds,
          forceResearch: options?.forceResearch,
          onProgress: (prog) => {
            setAcraLiveProgress(prog);
          },
        });
        acraMemoryRef.current = trace.finalSession.memoryAfter;
        setAcraMemory(trace.finalSession.memoryAfter);
        setAcraSessions((prev) => [trace.finalSession, ...prev].slice(0, 20));
        setKnowledgeTraces((prev) => [trace, ...prev].slice(0, 20));
      } finally {
        setAcraRunning(false);
        setAcraLiveProgress(null);
      }
    },
    [acraRunning],
  );

  const handleResetAcraMemory = useCallback(() => {
    const fresh = createInitialAcraMemory();
    acraMemoryRef.current = fresh;
    setAcraMemory(fresh);
    setAcraSessions([]);
    setKnowledgeTraces([]);
    void saveAcraMemoryToIndexedDB(fresh);
  }, []);

  const handleRunNextRunnable = useCallback(() => {
    if (runningTaskId) return;
    const nextTask = getNextRunnableTask(stateRef.current);
    if (nextTask) {
      void handleRunResearchStep(nextTask.id);
    }
  }, [handleRunResearchStep, runningTaskId]);

  const handleRetryResearchTask = useCallback((taskId: string) => {
    setState((prev) => ({
      ...prev,
      researchTasks: (prev.researchTasks || []).map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'planlandi',
              errorMessage: undefined,
              nextRetryAt: undefined,
              updatedAt: Date.now(),
            }
          : t,
      ),
    }));
  }, []);

  const handlePauseResearchTask = useCallback((taskId: string) => {
    setState((prev) => ({
      ...prev,
      researchTasks: (prev.researchTasks || []).map((t) =>
        t.id === taskId ? {...t, status: 'duraklatildi', updatedAt: Date.now()} : t,
      ),
    }));
  }, []);

  const handleBoostResearchPriority = useCallback((taskId: string) => {
    setState((prev) => ({
      ...prev,
      researchTasks: (prev.researchTasks || []).map((t) =>
        t.id === taskId ? {...t, priority: Math.min(5, t.priority + 1), updatedAt: Date.now()} : t,
      ),
    }));
  }, []);

  const handleDeleteResearchTask = useCallback((taskId: string) => {
    setState((prev) => ({
      ...prev,
      researchTasks: (prev.researchTasks || []).filter((t) => t.id !== taskId),
    }));
  }, []);

  // Opt-in browser-open scheduler (honestly runs only while tab is open)
  useEffect(() => {
    if (!autoRunEnabled || runningTaskId) return;
    const timer = window.setTimeout(() => {
      const nextTask = getNextRunnableTask(stateRef.current);
      if (nextTask) {
        void handleRunResearchStep(nextTask.id);
      }
    }, 8_000);
    return () => window.clearTimeout(timer);
  }, [autoRunEnabled, runningTaskId, handleRunResearchStep, state.researchTasks]);

  // Koza 4.0 TR/EN Language handlers
  const handleAddVocabulary = useCallback(
    (entry: {
      word: string;
      lang: SupportedLang;
      partOfSpeech: VocabularyEntry['partOfSpeech'];
      meaning: string;
      root?: string;
      affixes?: string;
      synonyms?: string;
      antonyms?: string;
      exampleSentence?: string;
    }) => {
      lastActivityRef.current = Date.now();
      const created = createVocabularyEntry(entry);
      setState((prev) => ({
        ...prev,
        vocabularyEntries: [created, ...(prev.vocabularyEntries || [])],
        updatedAt: Date.now(),
      }));
    },
    [],
  );

  const handleQuizVocabulary = useCallback((vocabId: string, answer: string) => {
    const cur = stateRef.current.vocabularyEntries || [];
    const target = cur.find((v) => v.id === vocabId);
    if (!target) return {passed: false, expected: ''};
    const res = evaluateVocabularyQuiz(target, answer);
    const nextState: KozaMemoryState = {
      ...stateRef.current,
      vocabularyEntries: cur.map((v) => (v.id === vocabId ? res.updated : v)),
      updatedAt: Date.now(),
    };
    stateRef.current = nextState;
    setState(nextState);
    return {passed: res.passed, expected: target.meaning};
  }, []);

  const handleQuizGrammar = useCallback((ruleId: string, answer: string) => {
    const cur = stateRef.current.grammarRules || [];
    const target = cur.find((g) => g.id === ruleId);
    if (!target) return {passed: false, expected: ''};
    const res = evaluateGrammarQuiz(target, answer);
    const nextState: KozaMemoryState = {
      ...stateRef.current,
      grammarRules: cur.map((g) => (g.id === ruleId ? res.updated : g)),
      updatedAt: Date.now(),
    };
    stateRef.current = nextState;
    setState(nextState);
    return {passed: res.passed, expected: target.expectedKeywords.join(', ')};
  }, []);

  // Koza 4.0 Personal Memory & Model Adapter handlers
  const handleAddPersonalMemory = useCallback(
    (kind: PersonalMemoryItem['kind'], title: string, content: string) => {
      const now = Date.now();
      const item: PersonalMemoryItem = {
        id: `pm-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind,
        title,
        content,
        createdAt: now,
        updatedAt: now,
      };
      setState((prev) => ({
        ...prev,
        personalMemory: [item, ...(prev.personalMemory || [])],
        updatedAt: now,
      }));
    },
    [],
  );

  const handleDeletePersonalMemory = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      personalMemory: (prev.personalMemory || []).filter((p) => p.id !== id),
      updatedAt: Date.now(),
    }));
  }, []);

  const handleUpdateModelConfig = useCallback((patch: Partial<ModelAdapterConfig>) => {
    setState((prev) => ({
      ...prev,
      modelConfig: {...(prev.modelConfig || createDefaultModelConfig()), ...patch},
      updatedAt: Date.now(),
    }));
  }, []);

  // Memory & Graph handlers
  const handleBulkTeach = useCallback((text: string) => {
    lastActivityRef.current = Date.now();
    const res = bulkTeachText(stateRef.current, text);
    stateRef.current = res.state;
    setState(res.state);
    return {
      addedConcepts: res.addedConcepts,
      addedEdges: res.addedEdges,
      sentences: res.sentences,
    };
  }, []);

  const handleAddRelation = useCallback(
    (source: string, relation: RelationType, target: string, note?: string) => {
      lastActivityRef.current = Date.now();
      setState((prev) => addManualRelation(prev, source, relation, target, note));
    },
    [],
  );

  const handleInstallPack = useCallback((packId: string) => {
    lastActivityRef.current = Date.now();
    const res = installKnowledgePack(stateRef.current, packId);
    stateRef.current = res.state;
    setState(res.state);
    return {addedConcepts: res.addedConcepts, addedEdges: res.addedEdges};
  }, []);

  const handleAddRule = useCallback((trigger: string, response: string) => {
    lastActivityRef.current = Date.now();
    setState((prev) => addResponseRule(prev, trigger, response));
  }, []);

  const handleDeleteRule = useCallback((ruleId: string) => {
    lastActivityRef.current = Date.now();
    setState((prev) => deleteResponseRule(prev, ruleId));
  }, []);

  const handleDeleteConcept = useCallback((id: string) => {
    lastActivityRef.current = Date.now();
    setState((prev) => deleteConcept(prev, id));
  }, []);

  const handleDeleteEdge = useCallback((id: string) => {
    lastActivityRef.current = Date.now();
    setState((prev) => deleteEdge(prev, id));
  }, []);

  const handleMergeDuplicates = useCallback((): number => {
    lastActivityRef.current = Date.now();
    const res = mergeDuplicateConcepts(stateRef.current);
    stateRef.current = res.state;
    setState(res.state);
    return res.mergedCount;
  }, []);

  const handleRunResearch = useCallback((topic: string, text: string) => {
    lastActivityRef.current = Date.now();
    setState((prev) => analyzeResearchSource(prev, topic, text).state);
  }, []);

  const handleCreateSnapshot = useCallback(async (label?: string) => {
    const meta = await createMemorySnapshot(stateRef.current, label);
    if (meta) {
      const updated = await listMemorySnapshots();
      setSnapshots(updated);
    }
  }, []);

  const handleRestoreSnapshot = useCallback(async (id: string) => {
    const payload = await restoreMemorySnapshot(id);
    if (!payload) return;
    const normalized = normalizeLoadedState(payload);
    stateRef.current = normalized;
    setState(normalized);
    await saveStateToIndexedDB(normalized);
  }, []);

  const handleDeleteSnapshot = useCallback(async (id: string) => {
    await deleteMemorySnapshot(id);
    const updated = await listMemorySnapshots();
    setSnapshots(updated);
  }, []);

  const handleImportState = useCallback((json: string) => {
    const imported = importStateJSON(json);
    if (!imported) return false;
    stateRef.current = imported;
    setState(imported);
    return true;
  }, []);

  const handleResetState = useCallback(() => {
    lastActivityRef.current = Date.now();
    const fresh = createInitialState();
    stateRef.current = fresh;
    setState(fresh);
  }, []);

  const handleStartBlank = useCallback(() => {
    lastActivityRef.current = Date.now();
    const blank = createBlankState();
    stateRef.current = blank;
    setState(blank);
  }, []);

  const handleToggleAutonomous = useCallback(() => {
    setState((prev) => ({...prev, autonomousMode: !prev.autonomousMode}));
  }, []);

  const handleToggleVoice = useCallback(() => {
    setState((prev) => {
      const nextVoice = !prev.voiceEnabled;
      if (!nextVoice && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return {...prev, voiceEnabled: nextVoice};
    });
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[radial-gradient(ellipse_at_top,_#eaf4ff_0%,_#f6f8fb_48%,_#f6f8fb_100%)] text-[#0F172A] dark:bg-[radial-gradient(ellipse_at_top,_#101a2c_0%,_#090c11_48%,_#090c11_100%)] dark:text-[#E6ECF5] transition-colors">
      {/* Clean 3-zone Top Bar: Wordmark · 4 Concise Hubs · 1 Action */}
      <header className="sticky top-0 z-30 h-16 border-b border-slate-200/70 dark:border-white/10 bg-white/75 dark:bg-[#090C11]/75 backdrop-blur-2xl shadow-sm shadow-slate-900/5">
        <div className="max-w-[1600px] mx-auto h-full px-4 md:px-8 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => {
              setTasksMode('acra');
              setActiveTab('tasks');
            }}
            className="font-display text-xl md:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-2"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-violet-500 text-sm font-black text-[#07101e] shadow-lg shadow-cyan-500/20">K</span>
            <span>KOZA</span>
          </button>

          <nav className="hidden md:flex items-center gap-1 rounded-2xl border border-slate-200/70 bg-slate-100/70 p-1 text-sm font-medium dark:border-white/10 dark:bg-white/[0.035]">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                  }}
                  className={`relative rounded-xl px-4 py-2 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-white/10 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-cyan-400" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0 flex items-center gap-2">
            {authReady && (
              <button
                type="button"
                onClick={handleAuthToggle}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
                title={authUser ? `${authUser.displayName || 'Google hesabı'} bağlı (çıkış yap)` : 'Bulut senkronizasyonu için Google ile giriş yap'}
              >
                {authUser ? <LogOut className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{authUser ? 'Çıkış' : 'Giriş'}</span>
              </button>
            )}
            <PWAInstallButton
              compact
              onFallbackAction={handleQuickTrain}
              fallbackLabel="Eğit"
            />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 md:px-8 py-6 md:py-8 pb-24 md:pb-8 flex flex-col">
        {activeTab === 'tasks' && (
          <TasksDashboard
            state={state}
            evolution={evolution}
            isDark={isDark}
            backendHealth={backendHealth}
            runningTaskId={runningTaskId}
            autoRunEnabled={autoRunEnabled}
            requestedMode={tasksMode}
            onToggleAutoRun={() => setAutoRunEnabled((v) => !v)}
            onCreateTask={handleCreateResearchTask}
            onPlanAutonomous10={handlePlanAutonomous10}
            onRunTaskStep={handleRunResearchStep}
            onRunNextRunnable={handleRunNextRunnable}
            onPauseTask={handlePauseResearchTask}
            onBoostPriority={handleBoostResearchPriority}
            onRetryTask={handleRetryResearchTask}
            onDeleteTask={handleDeleteResearchTask}
            onRunGeminiTask={handleRunGeminiTask}
            onPlanGeminiGoals={handlePlanGeminiGoals}
            agentErrorNote={agentErrorNote}
            automationRules={automationRules}
            runningRuleId={runningRuleId}
            onCreateAutomationRule={handleCreateAutomationRule}
            onToggleAutomationRule={handleToggleAutomationRule}
            onRunAutomationRule={handleRunAutomationRule}
            onDeleteAutomationRule={handleDeleteAutomationRule}
            customMicroAgents={customMicroAgents}
            hierarchyReports={hierarchyReports}
            onRunHierarchy={handleRunHierarchy}
            onSpawnMicroAgent={handleSpawnMicroAgent}
            onDeleteMicroAgent={handleDeleteMicroAgent}
            onUpdateQuota={(nextLimit) =>
              handleUpdateModelConfig({
                maxDailyWebQueries: Math.max(100, Math.min(20000, nextLimit)),
              })
            }
            onOpenResults={() => {
              setResultsSubTab('reports');
              setActiveTab('results');
            }}
            onOpenMind={() => setActiveTab('mind')}
            onSendMessage={handleSendMessage}
            onFeedback={handleFeedback}
            onTriggerThought={handleTriggerThought}
            onRunQuickTrain={handleQuickTrain}
            onToggleAutonomous={handleToggleAutonomous}
            onToggleVoice={handleToggleVoice}
            acraMemory={acraMemory}
            acraSessions={acraSessions}
            knowledgeTraces={knowledgeTraces}
            acraRunning={acraRunning}
            acraLiveProgress={acraLiveProgress}
            onRunAcra={handleRunAcra}
            onRunAutonomousAcra={handleRunAutonomousAcra}
            onResetAcraMemory={handleResetAcraMemory}
          />
        )}

        {activeTab === 'results' && (
          <ResultsCenter
            state={state}
            evolution={evolution}
            requestedSubTab={resultsSubTab}
            onOfflineAnalyze={handleRunResearch}
            onRunBenchmark={handleRunBenchmark}
            onScanContradictions={handleScanContradictions}
            onResolveContradiction={handleResolveContradiction}
            onRecordReview={handleRecordReview}
            onAddBenchmark={handleAddBenchmark}
            onDeleteBenchmark={handleDeleteBenchmark}
            onRunSelfTrain={handleQuickTrain}
            onAddVocabulary={handleAddVocabulary}
            onQuizVocabulary={handleQuizVocabulary}
            onQuizGrammar={handleQuizGrammar}
            onTriggerThought={handleTriggerThought}
          />
        )}

        {activeTab === 'mind' && (
          <MindHub
            state={state}
            evolution={evolution}
            snapshots={snapshots}
            isDark={isDark}
            onAskOrTeach={handleSendMessage}
            onAddRelation={handleAddRelation}
            onFireWave={handleFireWave}
            onDeleteConcept={handleDeleteConcept}
            onDeleteEdge={handleDeleteEdge}
            onRunQuickTrain={handleQuickTrain}
            onRunPruning={handleRunPruning}
            onNavigateCuriosity={handleNavigateCuriosity}
            onBulkTeach={handleBulkTeach}
            onInstallPack={handleInstallPack}
            onAddRule={handleAddRule}
            onDeleteRule={handleDeleteRule}
            onMergeDuplicates={handleMergeDuplicates}
            onRunResearch={handleRunResearch}
            onImportState={handleImportState}
            onResetState={handleResetState}
            onStartBlank={handleStartBlank}
            onCreateSnapshot={handleCreateSnapshot}
            onRestoreSnapshot={handleRestoreSnapshot}
            onDeleteSnapshot={handleDeleteSnapshot}
            onAddPersonalMemory={handleAddPersonalMemory}
            onDeletePersonalMemory={handleDeletePersonalMemory}
            onUpdateModelConfig={handleUpdateModelConfig}
          />
        )}
      </main>

      <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800/80">
        <div className="max-w-[1400px] mx-auto px-6 py-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Koza 5.0 · Gerçek ajan orkestrasyonu · Otomasyon · Supabase-paralel bulut şeması</span>
          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Açık Tema' : 'Koyu Tema'}</span>
          </button>
        </div>
      </footer>

      <nav
        aria-label="Ana gezinme"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe border-t border-slate-200 dark:border-slate-800 bg-[#F6F8FB]/95 dark:bg-[#090C11]/95 grid grid-cols-3 items-center"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
              }}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'text-[#D9822B] dark:text-[#E8A849]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}
