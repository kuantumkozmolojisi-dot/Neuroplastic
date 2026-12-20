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
import {checkCloudWorkerHealth, enqueueCloudTask, ensureCloudTasks, loadOrMigrateCloudState, persistCloudTask, refreshCloudAgentRuns, refreshCloudResearchTasks, saveCloudState} from './lib/kozaCloud';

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

  // Hydrate IndexedDB + authenticated Supabase state, then restore durable task/agent history.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [stored, snaps] = await Promise.all([loadStateFromIndexedDB(), listMemorySnapshots()]);
      if (cancelled) return;
      const localState = normalizeLoadedState(stored ?? stateRef.current);
      if (!stored) await saveStateToIndexedDB(localState);
      try {
        const cloud = await loadOrMigrateCloudState(localState,
          () => createMemorySnapshot(localState, 'Supabase aktarım öncesi yedek'));
        if (cancelled) return;
        let normalized = normalizeLoadedState(cloud.state);
        await ensureCloudTasks(normalized.researchTasks ?? []);
        const [tasks, runs] = await Promise.all([refreshCloudResearchTasks(), refreshCloudAgentRuns()]);
        if (cancelled) return;
        const taskMap = new Map((normalized.researchTasks ?? []).map(task=>[task.id,task]));
        for (const task of tasks) taskMap.set(task.id,task);
        const runMap = new Map((normalized.agentRunHistory ?? []).map(run=>[run.id,run]));
        for (const run of runs) runMap.set(run.id,run);
        normalized = {
          ...normalized,
          researchTasks:[...taskMap.values()].sort((a,b)=>b.priority-a.priority || b.updatedAt-a.updatedAt),
          agentRunHistory:[...runMap.values()].sort((a,b)=>a.timestamp-b.timestamp).slice(-500),
        };
        stateRef.current = normalized;
        setState(normalized);
        void saveStateToIndexedDB(normalized);
      } catch (cloudError) {
        console.error('Koza cloud hydration failed; local IndexedDB remains available.', cloudError);
        stateRef.current = localState;
        setState(localState);
      }
      setSnapshots(snaps);
      hydratedRef.current = true;
    })();
    const refreshStatus = async () => {
      const [base, worker] = await Promise.all([checkBackendStatus(), checkCloudWorkerHealth()]);
      if (!cancelled) setBackendHealth({
        ...base, connected:worker.configured, backgroundWorkerActive:worker.configured, modelAvailable:false,
        modelLabel:worker.configured ? 'Anahtarsız kaynak taraması (OpenAlex, Crossref, arXiv, Wikipedia)' : 'Ücretli model etkin değil · bulut işçisi bağlantısı bekleniyor',
      });
    };
    void refreshStatus();
    return () => { cancelled = true; };
  }, []);

  // Refresh task and agent state from Supabase while open; the database scheduler runs independently.
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      if (!hydratedRef.current) return;
      try {
        const [tasks, runs, worker] = await Promise.all([refreshCloudResearchTasks(), refreshCloudAgentRuns(), checkCloudWorkerHealth()]);
        if (cancelled) return;
        setState(previous => {
          const taskMap = new Map((previous.researchTasks ?? []).map(task=>[task.id,task]));
          for (const task of tasks) taskMap.set(task.id,task);
          const runMap = new Map((previous.agentRunHistory ?? []).map(run=>[run.id,run]));
          for (const run of runs) runMap.set(run.id,run);
          const next = {
            ...previous,
            researchTasks:[...taskMap.values()].sort((a,b)=>b.priority-a.priority || b.updatedAt-a.updatedAt),
            agentRunHistory:[...runMap.values()].sort((a,b)=>a.timestamp-b.timestamp).slice(-500),
          };
          stateRef.current = next;
          return next;
        });
        setBackendHealth(previous=>({
          ...previous, connected:worker.configured, backgroundWorkerActive:worker.configured,
          modelAvailable:false,
          modelLabel:worker.configured ? 'Anahtarsız kaynak taraması (OpenAlex, Crossref, arXiv, Wikipedia)' : 'Ücretli model etkin değil · bulut işçisi bağlantısı bekleniyor',
        }));
      } catch (error) {
        console.error('Koza cloud task refresh failed.',error);
      }
    };
    const timer = window.setInterval(()=>void refresh(),12000);
    void refresh();
    return ()=>{cancelled=true;window.clearInterval(timer);};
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

  // Durable cloud task queue. User actions update per-user Supabase rows; the scheduled
  // Edge Function continues source research even after the browser closes.
  const handleCreateResearchTask = useCallback((topic: string, adapters: WebAdapterId[]) => {
    lastActivityRef.current = Date.now();
    const task = createResearchTask(topic,'kullanici',4,adapters);
    task.domain = inferDomainForTopic(topic);
    task.pipelineSteps = buildInitialPipeline(topic);
    task.attempts = 0;
    task.maxRetries = stateRef.current.modelConfig?.maxRetriesPerTask ?? 3;
    task.comprehensionDepth = 'yok';
    const next = {...stateRef.current,researchTasks:[task,...(stateRef.current.researchTasks ?? [])],updatedAt:Date.now()};
    appendEventLog(next,'info','AnaAjan',`"${topic}" kalıcı Supabase araştırma kuyruğuna ekleniyor.`);
    stateRef.current = next;
    setState(next);
    void enqueueCloudTask(task).catch(error=>{
      console.error('Koza task enqueue failed.',error);
      const failed = {...task,status:'hata' as const,errorMessage:error instanceof Error?error.message:'Supabase kuyruğuna yazılamadı.',updatedAt:Date.now()};
      const fallback = {...stateRef.current,researchTasks:(stateRef.current.researchTasks ?? []).map(item=>item.id===task.id?failed:item)};
      stateRef.current = fallback;
      setState(fallback);
    });
  }, []);

  const handlePlanAutonomous10 = useCallback(() => {
    lastActivityRef.current = Date.now();
    const existing = new Set((stateRef.current.researchTasks ?? []).map(task=>task.id));
    const planned = planMultiDomainGoals(stateRef.current,10);
    const additions = (planned.state.researchTasks ?? []).filter(task=>!existing.has(task.id));
    stateRef.current = planned.state;
    setState(planned.state);
    void ensureCloudTasks(additions).catch(error=>console.error('Koza autonomous plan cloud sync failed.',error));
  }, []);

  const handleRunResearchStep = useCallback(async (taskId: string) => {
    const current = (stateRef.current.researchTasks ?? []).find(task=>task.id===taskId);
    if (!current) return;
    const queued = {...current,status:'planlandi' as const,pausedByUser:false,errorMessage:undefined,nextRetryAt:undefined,updatedAt:Date.now()};
    const next = {...stateRef.current,researchTasks:(stateRef.current.researchTasks ?? []).map(task=>task.id===taskId?queued:task)};
    stateRef.current = next;
    setState(next);
    try {
      await persistCloudTask(queued);
    } catch (error) {
      const failed = {...queued,status:'hata' as const,errorMessage:error instanceof Error?error.message:'Bulut kuyruğu güncellenemedi.',updatedAt:Date.now()};
      const fallback = {...stateRef.current,researchTasks:(stateRef.current.researchTasks ?? []).map(task=>task.id===taskId?failed:task)};
      stateRef.current = fallback;
      setState(fallback);
    }
  }, []);

  const handleRunNextRunnable = useCallback(() => {
    const task = getNextRunnableTask(stateRef.current);
    if (task) void handleRunResearchStep(task.id);
  }, [handleRunResearchStep]);

  const updateCloudTask = useCallback((taskId: string, transform: (task: NonNullable<KozaMemoryState['researchTasks']>[number]) => NonNullable<KozaMemoryState['researchTasks']>[number]) => {
    const current = (stateRef.current.researchTasks ?? []).find(task=>task.id===taskId);
    if (!current) return;
    const updated = transform(current);
    const next = {...stateRef.current,researchTasks:(stateRef.current.researchTasks ?? []).map(task=>task.id===taskId?updated:task),updatedAt:Date.now()};
    stateRef.current = next;
    setState(next);
    void persistCloudTask(updated).catch(error=>console.error('Koza task state sync failed.',error));
  }, []);

  const handleRetryResearchTask = useCallback((taskId: string) => {
    updateCloudTask(taskId,task=>({...task,status:'planlandi',pausedByUser:false,errorMessage:undefined,nextRetryAt:undefined,updatedAt:Date.now()}));
  },[updateCloudTask]);

  const handlePauseResearchTask = useCallback((taskId: string) => {
    updateCloudTask(taskId,task=>({...task,status:'duraklatildi',pausedByUser:true,updatedAt:Date.now()}));
  },[updateCloudTask]);

  const handleBoostResearchPriority = useCallback((taskId: string) => {
    updateCloudTask(taskId,task=>({...task,priority:Math.min(5,task.priority+1),updatedAt:Date.now()}));
  },[updateCloudTask]);

  const handleDeleteResearchTask = useCallback((taskId: string) => {
    updateCloudTask(taskId,task=>({...task,status:'iptal',pausedByUser:true,cancelledAt:Date.now(),updatedAt:Date.now()}));
  },[updateCloudTask]);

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
            requestedMode={tasksMode}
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
