import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Brain,
  FlaskConical,
  MessageSquare,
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
import {
  createMemorySnapshot,
  deleteMemorySnapshot,
  listMemorySnapshots,
  loadStateFromIndexedDB,
  restoreMemorySnapshot,
  saveStateToIndexedDB,
} from './engine/memoryDb';
import {CuriosityItem, KozaMemoryState, MemorySnapshotMeta, RelationType} from './engine/types';
import {MindHub} from './components/MindHub';
import {ChatView} from './components/ChatView';
import {LearningHub, LearningSubTab} from './components/LearningHub';
import {PWAInstallButton} from './components/PWAInstallButton';
import {OfflineIndicator} from './components/OfflineIndicator';

type TabId = 'zihin' | 'sohbet' | 'ogrenme';

const NAV_ITEMS: Array<{id: TabId; label: string; icon: typeof Brain}> = [
  {id: 'zihin', label: 'Zihin', icon: Brain},
  {id: 'sohbet', label: 'Sohbet', icon: MessageSquare},
  {id: 'ogrenme', label: 'Öğrenme', icon: FlaskConical},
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
  const [activeTab, setActiveTab] = useState<TabId>('zihin');
  const [learningSubTab, setLearningSubTab] = useState<LearningSubTab>('lab');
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
      if (stored) {
        const normalized = normalizeLoadedState(stored);
        stateRef.current = normalized;
        setState(normalized);
      } else {
        await saveStateToIndexedDB(stateRef.current);
      }
      setSnapshots(snaps);
      hydratedRef.current = true;
    })();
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

  // Debounced persistence to IndexedDB (+ compact localStorage mirror)
  useEffect(() => {
    if (!hydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveStateToIndexedDB(state);
    }, 300);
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
        setLearningSubTab('lab');
        setActiveTab('ogrenme');
      } else if (item.actionType === 'research') {
        setLearningSubTab('hafiza');
        setActiveTab('ogrenme');
      } else {
        setActiveTab('sohbet');
        if (item.suggestedPrompt) {
          handleSendMessage(item.suggestedPrompt);
        }
      }
    },
    [handleSendMessage],
  );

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
      {/* Clean 3-zone Top Bar: Wordmark · 3 Streamlined Hubs · 1 Action */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-slate-800/90 bg-[#F6F8FB]/95 dark:bg-[#090C11]/95">
        <div className="max-w-[1400px] mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('zihin')}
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
                  onClick={() => setActiveTab(item.id)}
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
        {activeTab === 'zihin' && (
          <MindHub
            state={state}
            evolution={evolution}
            isDark={isDark}
            onAskOrTeach={handleSendMessage}
            onAddRelation={handleAddRelation}
            onFireWave={handleFireWave}
            onDeleteConcept={handleDeleteConcept}
            onDeleteEdge={handleDeleteEdge}
            onRunQuickTrain={handleQuickTrain}
            onRunPruning={handleRunPruning}
            onNavigateCuriosity={handleNavigateCuriosity}
          />
        )}
        {activeTab === 'sohbet' && (
          <ChatView
            state={state}
            evolution={evolution}
            isDark={isDark}
            onSendMessage={handleSendMessage}
            onFeedback={handleFeedback}
            onTriggerThought={handleTriggerThought}
            onRunQuickTrain={handleQuickTrain}
            onToggleAutonomous={handleToggleAutonomous}
            onToggleVoice={handleToggleVoice}
          />
        )}
        {activeTab === 'ogrenme' && (
          <LearningHub
            state={state}
            evolution={evolution}
            snapshots={snapshots}
            requestedSubTab={learningSubTab}
            onRunBenchmark={handleRunBenchmark}
            onScanContradictions={handleScanContradictions}
            onResolveContradiction={handleResolveContradiction}
            onRecordReview={handleRecordReview}
            onAddBenchmark={handleAddBenchmark}
            onDeleteBenchmark={handleDeleteBenchmark}
            onRunSelfTrain={handleQuickTrain}
            onBulkTeach={handleBulkTeach}
            onAddRelation={handleAddRelation}
            onInstallPack={handleInstallPack}
            onAddRule={handleAddRule}
            onDeleteRule={handleDeleteRule}
            onDeleteConcept={handleDeleteConcept}
            onMergeDuplicates={handleMergeDuplicates}
            onRunResearch={handleRunResearch}
            onImportState={handleImportState}
            onResetState={handleResetState}
            onStartBlank={handleStartBlank}
            onCreateSnapshot={handleCreateSnapshot}
            onRestoreSnapshot={handleRestoreSnapshot}
            onDeleteSnapshot={handleDeleteSnapshot}
            onTriggerThought={handleTriggerThought}
          />
        )}
      </main>

      <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800/80">
        <div className="max-w-[1400px] mx-auto px-6 py-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Koza · Yerel dijital zihin · Sıfır dış API</span>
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
              onClick={() => setActiveTab(item.id)}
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
