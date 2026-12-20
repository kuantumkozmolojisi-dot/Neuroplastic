import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Brain,
  FileCheck2,
  ListChecks,
  Moon,
  Sun,
} from 'lucide-react';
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
  CuriosityItem,
  KozaMemoryState,
  MemorySnapshotMeta,
  ModelAdapterConfig,
  PersonalMemoryItem,
  RelationType,
  SupportedLang,
  VocabularyEntry,
} from './engine/types';
import {TasksDashboard} from './components/TasksDashboard';
import {ResultsCenter, ResultsCenterTab} from './components/ResultsCenter';
import {MindHub} from './components/MindHub';
import {PWAInstallButton} from './components/PWAInstallButton';
import {OfflineIndicator} from './components/OfflineIndicator';
import {loadOrMigrateCloudState, saveCloudState} from './lib/kozaCloud';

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
  const [tasksMode, setTasksMode] = useState<'overview' | 'chat'>('overview');
  const [resultsSubTab, setResultsSubTab] = useState<ResultsCenterTab>('reports');
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [autoRunEnabled, setAutoRunEnabled] = useState<boolean>(false);
  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus>({
    connected: false,
    backgroundWorkerActive: false,
    modelAvailable: false,
    modelLabel: 'Harici model bağlı değil (Statik/Tarayıcı modu)',
    dailyQueriesUsed: 0,
    dailyQueryLimit: 60,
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
  const hydratedRef = useRef<boolean>(false);

  stateRef.current = state;

  const evolution = useMemo(() => computeEvolution(state), [state]);

  // Hydrate persistent state & versioned snapshots from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [stored, snaps] = await Promise.all([
        loadStateFromIndexedDB(),
        listMemorySnapshots(),
      ]);
      if (cancelled) return;
      const localState = normalizeLoadedState(stored ?? stateRef.current);
      if (!stored) await saveStateToIndexedDB(localState);
      try {
        const cloud = await loadOrMigrateCloudState(
          localState,
          () => createMemorySnapshot(localState, 'Supabase aktarım öncesi yedek'),
        );
        if (cancelled) return;
        const normalized = normalizeLoadedState(cloud.state);
        stateRef.current = normalized;
        setState(normalized);
      } catch (cloudError) {
        console.error('Koza cloud hydration failed; local IndexedDB remains available.', cloudError);
        stateRef.current = localState;
        setState(localState);
      }
      setSnapshots(snaps);
      hydratedRef.current = true;
    })();
    void checkBackendStatus().then((status) => {
      if (!cancelled) setBackendHealth(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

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

  // Persist locally and to the authenticated user's Supabase checkpoint.
  useEffect(() => {
    if (!hydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveStateToIndexedDB(state);
      void saveCloudState(state).catch((error) => {
        console.error('Koza Supabase state sync failed; local IndexedDB copy is retained.', error);
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [state]);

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
      } finally {
        setRunningTaskId(null);
      }
    },
    [runningTaskId],
  );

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
              pausedByUser: false,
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
        t.id === taskId ? {...t, status: 'duraklatildi', pausedByUser: true, updatedAt: Date.now()} : t,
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
    <div className="min-h-screen flex flex-col bg-[#F6F8FB] text-[#0F172A] dark:bg-[#090C11] dark:text-[#E6ECF5] transition-colors">
      {/* Clean 3-zone Top Bar: Wordmark · 4 Concise Hubs · 1 Action */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-slate-800/90 bg-[#F6F8FB]/95 dark:bg-[#090C11]/95">
        <div className="max-w-[1400px] mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => {
              setTasksMode('overview');
              setActiveTab('tasks');
            }}
            className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Koza
          </button>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'tasks') setTasksMode('overview');
                    setActiveTab(item.id);
                  }}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-[#E8A849]" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <PWAInstallButton
              compact
              onFallbackAction={handleQuickTrain}
              fallbackLabel="Eğit"
            />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 md:px-6 py-5 md:py-6 pb-24 md:pb-8 flex flex-col">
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
          <span>Koza 4.6 · Çok ajanlı orkestrasyon · Yerel 5 katmanlı hafıza · Anahtarsız açık araştırma</span>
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
                if (item.id === 'tasks') setTasksMode('overview');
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
