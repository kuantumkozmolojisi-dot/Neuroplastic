import {FormEvent, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  Send,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  RefreshCw,
} from 'lucide-react';
import {
  EvolutionSnapshot,
  KozaMemoryState,
  TokenAnalysis,
} from '../engine/types';
import {MOOD_LABELS, previewInputActivation} from '../engine/kozaEngine';
import {NeuralButterflyCanvas} from './NeuralButterflyCanvas';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface ChatViewProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  isDark: boolean;
  onSendMessage: (text: string) => void;
  onFeedback: (msgId: string, rating: 'good' | 'bad') => void;
  onTriggerThought: () => void;
  onRunQuickTrain: () => void;
  onToggleAutonomous: () => void;
  onToggleVoice: () => void;
}

const MATCH_TYPE_LABEL: Record<TokenAnalysis['matchType'], string> = {
  exact: 'tam',
  stem: 'kök',
  fuzzy: 'yakın',
  ngram: 'biçim',
  pronoun: 'zamir',
  new: 'yeni',
};

const QUICK_PROMPTS = [
  'kelebek',
  'o nedir?',
  'elma bir meyvedir',
  'elma zıttı meyve',
];

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('tr-TR', {hour: '2-digit', minute: '2-digit'});
}

export function ChatView({
  state,
  evolution,
  isDark,
  onSendMessage,
  onFeedback,
  onTriggerThought,
  onRunQuickTrain,
  onToggleAutonomous,
  onToggleVoice,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  const liveActiveIds = useMemo(
    () => (input.trim().length >= 2 ? previewInputActivation(state, input) : state.lastSignalIds),
    [input, state],
  );

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [state.messages.length]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore stop errors on unmount
      }
    };
  }, []);

  const handleToggleMic = () => {
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = 'tr-TR';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onSendMessage(input.trim());
    setInput('');
  };

  const handleCorrectionSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!correctionText.trim()) return;
    onSendMessage(correctionText.trim());
    setCorrectingId(null);
    setCorrectionText('');
  };

  const activeConcepts = useMemo(
    () =>
      liveActiveIds
        .map((id) => state.concepts[id])
        .filter(Boolean)
        .slice(0, 6),
    [liveActiveIds, state.concepts],
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch flex-1 min-h-[calc(100vh-140px)]">
      {/* Main Conversational Stream */}
      <section className="lg:col-span-8 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
        {/* Compact toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {evolution.stageLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>Ruh hali: {MOOD_LABELS[state.mood]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {Object.keys(state.concepts).length} kavram
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleAutonomous}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                state.autonomousMode
                  ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#7DD3FC]'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Otonom: {state.autonomousMode ? 'Açık' : 'Kapalı'}
            </button>
            <button
              type="button"
              onClick={onToggleVoice}
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title={state.voiceEnabled ? 'Sesli yanıtı kapat' : 'Sesli yanıtı aç'}
              aria-label={state.voiceEnabled ? 'Sesli yanıtı kapat' : 'Sesli yanıtı aç'}
            >
              {state.voiceEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#38BDF8]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 md:px-6 py-5 space-y-5 max-h-[60vh] lg:max-h-[calc(100vh-300px)]">
          {state.messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[82%] rounded-xl rounded-br-sm bg-slate-900 text-white dark:bg-[#1E293B] dark:text-slate-100 px-4 py-3">
                    <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                    <div className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-400 text-right">
                      {formatTime(msg.timestamp)}
                    </div>
                  </div>
                </div>
              );
            }

            if (msg.role === 'thought') {
              return (
                <div
                  key={msg.id}
                  className="mx-auto max-w-[92%] rounded-lg border border-dashed border-[#38BDF8]/35 bg-[#38BDF8]/[0.05] px-4 py-3"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#0284C7] dark:text-[#7DD3FC] font-mono tabular-nums mb-1">
                    <span>İçsel düşünce</span>
                    <span>{formatTime(msg.timestamp)}</span>
                  </div>
                  <p className="text-sm italic leading-relaxed text-slate-700 dark:text-slate-300">
                    {msg.text}
                  </p>
                </div>
              );
            }

            const isTraceOpen = expandedTraceId === msg.id;
            return (
              <div key={msg.id} className="flex flex-col items-start gap-2">
                <div className="max-w-[88%] rounded-xl rounded-bl-sm border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141A25] px-4 py-3.5">
                  <p className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                    {msg.text}
                  </p>

                  {msg.trace?.contradictionAlert && (
                    <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/[0.07] px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>{msg.trace.contradictionAlert}</span>
                    </div>
                  )}

                  {msg.trace?.resolvedPronounLabel && (
                    <div className="mt-2 text-[11px] font-mono text-[#0284C7] dark:text-[#7DD3FC]">
                      Bağlam zamiri çözümlendi → {msg.trace.resolvedPronounLabel}
                    </div>
                  )}

                  {/* Unboxed quiet metadata + functional affordances */}
                  <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{formatTime(msg.timestamp)}</span>
                      {msg.trace && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{msg.trace.intentLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>%{Math.round(msg.trace.confidence * 100)} güven</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onFeedback(msg.id, 'good')}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                          msg.feedback === 'good'
                            ? 'text-[#0284C7] dark:text-[#38BDF8] bg-[#38BDF8]/10'
                            : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                        }`}
                        title="İyi yanıt (bağları güçlendir)"
                        aria-label="İyi yanıt"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onFeedback(msg.id, 'bad');
                          setCorrectingId(correctingId === msg.id ? null : msg.id);
                        }}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                          msg.feedback === 'bad'
                            ? 'text-[#D9822B] dark:text-[#E8A849] bg-[#E8A849]/10'
                            : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                        }`}
                        title="Düzelt (bağları zayıflat ve doğrusunu öğret)"
                        aria-label="Düzelt"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>
                      {msg.trace && (msg.trace.tokens.length > 0 || msg.trace.learnedItems.length > 0) && (
                        <button
                          type="button"
                          onClick={() => setExpandedTraceId(isTraceOpen ? null : msg.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <span>İz</span>
                          {isTraceOpen ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Correction Input */}
                  {correctingId === msg.id && (
                    <form
                      onSubmit={handleCorrectionSubmit}
                      className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={correctionText}
                        onChange={(e) => setCorrectionText(e.target.value)}
                        placeholder='Doğrusunu yaz: örn. "elma bir meyvedir"'
                        className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D121A] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#E8A849]"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#E8A849] text-[#090C11] hover:bg-[#F0B65E] whitespace-nowrap cursor-pointer"
                      >
                        Öğret
                      </button>
                    </form>
                  )}

                  {/* Expandable Comprehension Trace */}
                  {isTraceOpen && msg.trace && (
                    <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                      {msg.trace.tokens.length > 0 && (
                        <div>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            Kelime çözümleme:{' '}
                          </span>
                          <span className="font-mono">
                            {msg.trace.tokens
                              .map(
                                (t) =>
                                  `${t.raw} → ${t.matchedLabel || 'yeni'} (${MATCH_TYPE_LABEL[t.matchType]}${
                                    t.matchType === 'fuzzy' || t.matchType === 'ngram'
                                      ? ` %${Math.round(t.similarity * 100)}`
                                      : ''
                                  })`,
                              )
                              .join(' · ')}
                          </span>
                        </div>
                      )}
                      {msg.trace.activatedConcepts.length > 0 && (
                        <div>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            Uyanan kavramlar:{' '}
                          </span>
                          <span className="font-mono tabular-nums">
                            {msg.trace.activatedConcepts
                              .map((a) => `${a.label} (${Math.round(a.energy * 100)}%)`)
                              .join(' · ')}
                          </span>
                        </div>
                      )}
                      {msg.trace.learnedItems.length > 0 && (
                        <div className="text-[#D9822B] dark:text-[#E8A849]">
                          <span className="font-medium">Öğrenilen: </span>
                          {msg.trace.learnedItems.join(' · ')}
                        </div>
                      )}
                      {msg.trace.verificationNote && (
                        <div className="text-emerald-700 dark:text-emerald-400">
                          <span className="font-medium">Doğrulama notu: </span>
                          {msg.trace.verificationNote}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={scrollEndRef} />
        </div>

        {/* Starter suggestions & Composer */}
        <div className="px-4 md:px-5 pb-4 pt-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0D121A]">
          <div className="mb-2.5 flex items-center gap-1.5 overflow-x-auto pb-1">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onSendMessage(q)}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141A25] text-[11px] text-slate-600 dark:text-slate-300 hover:border-[#38BDF8]/50 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
          <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isListening
                  ? 'Dinleniyor... Türkçe konuşun'
                  : 'Bir kelime yaz, konuş ya da öğret: "kedi bir hayvandır"...'
              }
              className="flex-1 min-w-0 h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#38BDF8] transition-colors"
            />
            {speechSupported && (
              <button
                type="button"
                onClick={handleToggleMic}
                className={`h-11 w-11 rounded-lg border inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                  isListening
                    ? 'border-rose-500 bg-rose-500/15 text-rose-500'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] text-slate-600 dark:text-slate-300 hover:border-[#38BDF8] hover:text-[#38BDF8]'
                }`}
                title={isListening ? 'Dinlemeyi durdur' : 'Mikrofonla konuş (tr-TR)'}
                aria-label={isListening ? 'Dinlemeyi durdur' : 'Mikrofonla konuş'}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
            <button
              type="submit"
              disabled={!input.trim()}
              className="h-11 px-4 rounded-lg bg-[#E8A849] text-[#090C11] font-semibold text-sm inline-flex items-center gap-1.5 hover:bg-[#F0B65E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Gönder</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </section>

      {/* Right Specimen Panel: Live Metamorphosis Organism */}
      <aside className="lg:col-span-4 flex flex-col gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 flex flex-col">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                {evolution.stageLabel} Evresi
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {evolution.subtitle}
              </p>
            </div>
            <span className="font-mono tabular-nums text-lg font-semibold text-[#D9822B] dark:text-[#E8A849]">
              %{evolution.progressPercent}
            </span>
          </div>

          <div className="relative h-[220px] my-3">
            <NeuralButterflyCanvas
              state={state}
              stage={evolution.stage}
              activeIds={liveActiveIds}
              mode="compact"
              isDark={isDark}
            />
          </div>

          {/* Progress rail */}
          <div>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#E8A849] transition-all duration-300"
                style={{width: `${evolution.stageProgressPercent}%`}}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>Test doğruluğu: %{evolution.verifiedAccuracy}</span>
              <span className="truncate">{evolution.nextRequirementHint}</span>
            </div>
            {evolution.unresolvedConflicts > 0 && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] font-mono text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>{evolution.unresolvedConflicts} açık çelişki evrimi bekliyor</span>
              </div>
            )}
          </div>

          {/* Active synapses readout */}
          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Şu an uyanan kavramlar
            </div>
            {activeConcepts.length > 0 ? (
              <p className="text-xs font-mono leading-relaxed text-slate-600 dark:text-slate-400">
                {activeConcepts.map((c) => c.label).join(' · ')}
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Yazmaya başladığında ilgili kavramlar burada aydınlanır.
              </p>
            )}
          </div>

          {/* Quick real actions */}
          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRunQuickTrain}
              className="py-2.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141A25] text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-[#38BDF8]/60 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>5 Döngü Eğit</span>
            </button>
            <button
              type="button"
              onClick={onTriggerThought}
              className="py-2.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141A25] text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-[#E8A849]/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              Düşünce Üret
            </button>
          </div>
        </div>

        {/* Compact numeric summary */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 grid grid-cols-3 gap-4 text-center">
          <div>
            <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
              {Object.keys(state.concepts).length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Kavram</div>
          </div>
          <div className="border-x border-slate-200 dark:border-slate-800">
            <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
              {state.edges.length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Bağlantı</div>
          </div>
          <div>
            <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
              {state.totalEpochs}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Eğitim</div>
          </div>
        </div>
      </aside>
    </div>
  );
}
