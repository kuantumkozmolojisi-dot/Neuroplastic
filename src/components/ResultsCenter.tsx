import {FormEvent, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  Sparkles,
} from 'lucide-react';
import {
  EvolutionSnapshot,
  ExtractedClaim,
  KnowledgeDomainId,
  KozaMemoryState,
  RelationType,
  SupportedLang,
  VocabularyEntry,
} from '../engine/types';
import {DOMAIN_LABELS} from '../engine/agentOrchestrator';
import {exportResearchTaskMarkdown} from '../engine/researchAgent';
import {LabView} from './LabView';
import {LanguageView} from './LanguageView';
import {EvolutionView} from './EvolutionView';

export type ResultsCenterTab = 'reports' | 'lab' | 'language' | 'evolution';

interface ResultsCenterProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  requestedSubTab?: ResultsCenterTab;
  onOfflineAnalyze: (topic: string, sourceText: string) => void;
  // LabView props
  onRunBenchmark: () => void;
  onScanContradictions: () => number;
  onResolveContradiction: (edgeId: string, action: 'keep' | 'reject') => void;
  onRecordReview: (edgeId: string, remembered: boolean) => void;
  onAddBenchmark: (
    question: string,
    subjectLabel: string,
    expectedKeywords: string,
    relation?: RelationType,
  ) => void;
  onDeleteBenchmark: (itemId: string) => void;
  onRunSelfTrain: () => void;
  // LanguageView props
  onAddVocabulary: (entry: {
    word: string;
    lang: SupportedLang;
    partOfSpeech: VocabularyEntry['partOfSpeech'];
    meaning: string;
    root?: string;
    affixes?: string;
    synonyms?: string;
    antonyms?: string;
    exampleSentence?: string;
  }) => void;
  onQuizVocabulary: (vocabId: string, answer: string) => {passed: boolean; expected: string};
  onQuizGrammar: (ruleId: string, answer: string) => {passed: boolean; expected: string};
  // EvolutionView props
  onTriggerThought: () => void;
}

const CLAIM_KIND_LABELS: Record<ExtractedClaim['kind'], string> = {
  tanim: 'Tanım',
  iddia: 'İddia',
  ornek: 'Örnek',
  karsi_ornek: 'Karşı Örnek',
  nedensel: 'Nedensel',
};

const TABS: Array<{id: ResultsCenterTab; label: string; icon: typeof FileText}> = [
  {id: 'reports', label: 'Raporlar & Kaynaklar', icon: FileText},
  {id: 'lab', label: 'Doğrulama & Testler', icon: FlaskConical},
  {id: 'language', label: 'Dil & Bilgi Alanları', icon: BookOpen},
  {id: 'evolution', label: 'Evrim & Günlük', icon: Sparkles},
];

function isSafeExternalUrl(url: string): boolean {
  return url.startsWith('https://') || url.startsWith('http://');
}

export function ResultsCenter(props: ResultsCenterProps) {
  const {state, evolution, requestedSubTab = 'reports'} = props;
  const [subTab, setSubTab] = useState<ResultsCenterTab>(requestedSubTab);
  useEffect(() => {
    setSubTab(requestedSubTab);
  }, [requestedSubTab]);
  const [offlineTopic, setOfflineTopic] = useState('');
  const [offlineText, setOfflineText] = useState('');
  const [offlineNote, setOfflineNote] = useState<string | null>(null);

  const tasksWithData = useMemo(
    () =>
      (state.researchTasks || [])
        .filter((t) => t.sources.length > 0 || (t.extractedClaims && t.extractedClaims.length > 0) || t.synthesizedSummary)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [state.researchTasks],
  );

  const domainSummary = useMemo(() => {
    const counts = new Map<KnowledgeDomainId, {total: number; done: number; sources: number}>();
    for (const key of Object.keys(DOMAIN_LABELS) as KnowledgeDomainId[]) {
      counts.set(key, {total: 0, done: 0, sources: 0});
    }
    for (const t of state.researchTasks || []) {
      const dom = t.domain || 'biyoloji';
      const entry = counts.get(dom) || {total: 0, done: 0, sources: 0};
      entry.total += 1;
      if (t.status === 'tamamlandi') entry.done += 1;
      entry.sources += t.sources.length;
      counts.set(dom, entry);
    }
    return counts;
  }, [state.researchTasks]);

  const handleDownloadMarkdown = (taskId: string) => {
    const task = (state.researchTasks || []).find((t) => t.id === taskId);
    if (!task) return;
    const md = exportResearchTaskMarkdown(task);
    const blob = new Blob([md], {type: 'text/markdown;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koza-${task.topic.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOfflineSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!offlineTopic.trim() || !offlineText.trim()) return;
    props.onOfflineAnalyze(offlineTopic.trim(), offlineText.trim());
    setOfflineNote(`"${offlineTopic.trim()}" çevrimdışı metin analizi hafızaya hipotez olarak eklendi.`);
    setOfflineTopic('');
    setOfflineText('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-6 border-b border-slate-200 dark:border-slate-800 text-sm overflow-x-auto">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 pb-2.5 border-b-2 whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'border-[#E8A849] text-slate-900 dark:text-white font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'reports' && (
        <div className="space-y-6">
          {tasksWithData.length === 0 ? (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-8 text-center">
              <h2 className="font-serif text-lg font-semibold text-slate-900 dark:text-white">
                Henüz incelenmiş araştırma raporu yok
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Görevler sekmesinden bir konu çalıştırıldığında kaynaklar, derinlik etiketleri ve çıkarılan iddialar burada görünür.
              </p>
            </section>
          ) : (
            <div className="space-y-5">
              {tasksWithData.map((task) => {
                const claims = task.extractedClaims || [];
                const deepSources = task.sources.filter((s) => s.depth === 'genis_metin').length;
                return (
                  <article
                    key={task.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {DOMAIN_LABELS[task.domain || 'biyoloji']} · {task.sources.length} kaynak ({deepSources} geniş metin)
                          {task.testAccuracy !== undefined ? ` · Test doğruluğu %${task.testAccuracy}` : ''}
                        </div>
                        <h2 className="font-serif text-xl font-semibold text-slate-900 dark:text-white">
                          {task.topic}
                        </h2>
                        {task.synthesizedSummary && (
                          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
                            {task.synthesizedSummary}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadMarkdown(task.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#E8A849] transition-colors cursor-pointer shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Rapor (.md)</span>
                      </button>
                    </div>

                    {task.contradictions.length > 0 && (
                      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 space-y-1 text-xs text-amber-800 dark:text-amber-200">
                        <div className="font-semibold inline-flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Çelişki / Güncellik Uyarıları</span>
                        </div>
                        {task.contradictions.map((c, i) => (
                          <div key={i}>• {c}</div>
                        ))}
                      </div>
                    )}

                    {claims.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Çıkarılan İddia, Tanım ve Karşı Örnekler ({claims.length})
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {claims.slice(0, 8).map((c) => (
                            <div
                              key={c.id}
                              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D121A] p-3 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                <span className="text-[#D9822B] dark:text-[#E8A849] font-semibold">
                                  {CLAIM_KIND_LABELS[c.kind]}
                                </span>
                                <span>
                                  {c.sourceDepth === 'genis_metin' ? 'Geniş metin' : 'Başlık/Özet'} · Hipotez
                                </span>
                              </div>
                              <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{c.text}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {task.sources.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          İncelenen Gerçek Kaynaklar
                        </h3>
                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                          {task.sources.slice(0, 6).map((src) => (
                            <div key={src.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                              <div className="min-w-0 flex-1 space-y-0.5">
                                {isSafeExternalUrl(src.url) ? (
                                  <a
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-medium text-sky-700 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                                  >
                                    <span>{src.title}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                ) : (
                                  <span className="font-medium text-slate-800 dark:text-slate-100">
                                    {src.title}
                                  </span>
                                )}
                                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  {src.adapter}
                                  {src.publishedYear ? ` · ${src.publishedYear}` : ''}
                                  {src.doi ? ` · DOI: ${src.doi}` : ''}
                                  {` · Güvenilirlik ${src.credibilityScore}/100`}
                                  {` · ${src.depth === 'genis_metin' ? 'Geniş metin' : 'Başlık/Özet'}`}
                                  {src.outdated ? ' · Eski tarihli' : ''}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {task.followUpQuestions.length > 0 && (
                      <div className="pt-1 text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          Yeni araştırma soruları:{' '}
                        </span>
                        {task.followUpQuestions.slice(0, 3).join(' · ')}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* Offline Source Analyzer */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-3">
            <h2 className="font-serif text-base font-semibold text-slate-900 dark:text-white">
              Çevrimdışı Metin / Not Analizi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              İnternet olmadan kendi ders notu veya makale metninizi yapıştırıp hipotez ve çelişki taraması yapabilirsiniz.
            </p>
            <form onSubmit={handleOfflineSubmit} className="space-y-2.5">
              <input
                type="text"
                value={offlineTopic}
                onChange={(e) => setOfflineTopic(e.target.value)}
                placeholder="Konu başlığı..."
                className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E8A849]"
              />
              <textarea
                rows={3}
                value={offlineText}
                onChange={(e) => setOfflineText(e.target.value)}
                placeholder="Kaynak metni buraya yapıştırın..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] p-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E8A849]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-emerald-600 dark:text-emerald-400">{offlineNote || ''}</span>
                <button
                  type="submit"
                  disabled={!offlineTopic.trim() || !offlineText.trim()}
                  className="px-3.5 py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 cursor-pointer"
                >
                  Metni Analiz Et
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {subTab === 'lab' && (
        <LabView
          state={state}
          onRunBenchmark={props.onRunBenchmark}
          onScanContradictions={props.onScanContradictions}
          onResolveContradiction={props.onResolveContradiction}
          onRecordReview={props.onRecordReview}
          onAddBenchmark={props.onAddBenchmark}
          onDeleteBenchmark={props.onDeleteBenchmark}
          onRunSelfTrain={props.onRunSelfTrain}
        />
      )}

      {subTab === 'language' && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-3">
            <h2 className="font-serif text-lg font-semibold text-slate-900 dark:text-white">
              Çok Alanlı Bilgi İlerlemesi
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {(Object.keys(DOMAIN_LABELS) as KnowledgeDomainId[]).map((dom) => {
                const stat = domainSummary.get(dom) || {total: 0, done: 0, sources: 0};
                return (
                  <div
                    key={dom}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D121A] p-3"
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {DOMAIN_LABELS[dom]}
                    </div>
                    <div className="mt-1 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      {stat.done}/{stat.total} görev · {stat.sources} kaynak
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <LanguageView
            state={state}
            onAddVocabulary={props.onAddVocabulary}
            onQuizVocabulary={props.onQuizVocabulary}
            onQuizGrammar={props.onQuizGrammar}
          />
        </div>
      )}

      {subTab === 'evolution' && (
        <EvolutionView
          state={state}
          evolution={evolution}
          onTriggerThought={props.onTriggerThought}
        />
      )}
    </div>
  );
}
