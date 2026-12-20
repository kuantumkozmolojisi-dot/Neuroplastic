import {useState} from 'react';
import {
  AlertTriangle,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {KozaMemoryState, ResearchTask} from '../engine/types';
import {WebAdapterId} from '../engine/webSearchAdapters';
import {exportResearchTaskMarkdown} from '../engine/researchAgent';
import {canPerformWebQuery} from '../engine/securityManager';

interface ResearchHubProps {
  state: KozaMemoryState;
  runningTaskId: string | null;
  onCreateTask: (topic: string, adapters: WebAdapterId[]) => void;
  onPlanAutonomous10: () => void;
  onRunTaskStep: (taskId: string) => void;
  onPauseTask: (taskId: string) => void;
  onBoostPriority: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onOfflineAnalyze: (topic: string, sourceText: string) => void;
}

const ADAPTER_OPTIONS: Array<{id: WebAdapterId; label: string; note: string}> = [
  {id: 'wikipedia_tr', label: 'Vikipedi TR', note: 'Türkçe özet'},
  {id: 'wikipedia_en', label: 'Wikipedia EN', note: 'İngilizce özet'},
  {id: 'openalex', label: 'OpenAlex', note: 'Akademik makale'},
  {id: 'crossref', label: 'Crossref', note: 'DOI yayın'},
  {id: 'arxiv', label: 'arXiv', note: 'Ön baskı makale'},
];

const STATUS_LABELS: Record<ResearchTask['status'], string> = {
  planlandi: 'Planlandı',
  calisiyor: 'Araştırılıyor',
  duraklatildi: 'Duraklatıldı',
  tamamlandi: 'Tamamlandı',
  hata: 'Bağlantı Hatası',
  iptal: 'İptal edildi',
};

export function ResearchHub({
  state,
  runningTaskId,
  onCreateTask,
  onPlanAutonomous10,
  onRunTaskStep,
  onPauseTask,
  onBoostPriority,
  onDeleteTask,
  onOfflineAnalyze,
}: ResearchHubProps) {
  const [topic, setTopic] = useState('');
  const [selectedAdapters, setSelectedAdapters] = useState<WebAdapterId[]>([
    'wikipedia_tr',
    'openalex',
    'crossref',
    'wikipedia_en',
  ]);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [showOffline, setShowOffline] = useState(false);
  const [offlineTopic, setOfflineTopic] = useState('');
  const [offlineText, setOfflineText] = useState('');

  const tasks = [...(state.researchTasks || [])].sort(
    (a, b) => b.priority - a.priority || b.updatedAt - a.updatedAt,
  );
  const quota = canPerformWebQuery(state);
  const maxQ = state.modelConfig?.maxDailyWebQueries ?? 60;
  const usedQ = maxQ - quota.remaining;

  const toggleAdapter = (id: WebAdapterId) => {
    setSelectedAdapters((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    onCreateTask(topic.trim(), selectedAdapters);
    setTopic('');
  };

  const handleDownloadMd = (task: ResearchTask) => {
    const md = exportResearchTaskMarkdown(task);
    const blob = new Blob([md], {type: 'text/markdown;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koza-arastirma-${task.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOfflineText(reader.result.slice(0, 18000));
        if (!offlineTopic) setOfflineTopic(file.name.replace(/\.(txt|md)$/i, ''));
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleOfflineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!offlineTopic.trim() || offlineText.trim().length < 20) return;
    onOfflineAnalyze(offlineTopic.trim(), offlineText.trim());
    setOfflineTopic('');
    setOfflineText('');
    setShowOffline(false);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-[#B87B1E] dark:text-[#E8A849] mb-1.5">
            <Globe className="w-3.5 h-3.5" />
            <span>OpenAlex · Crossref · Vikipedi TR/EN (API Anahtarsız Gerçek Web Araması)</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl text-slate-900 dark:text-white tracking-tight">
            Otonom Araştırma Merkezi
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Gerçek akademik yayınlar ve ansiklopedik kaynaklar karşılaştırılır, güvenilirlik ve tarihleri değerlendirilir, çıkarılan kavramlar önce <strong>hipotez</strong> olarak kaydedilir.
          </p>
        </div>

        <div className="flex items-center gap-5 shrink-0 text-right tabular-nums">
          <div>
            <div className="text-lg font-mono font-semibold text-slate-900 dark:text-white">
              {usedQ}/{maxQ}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Günlük Sorgu</div>
          </div>
          <div>
            <div className="text-lg font-mono font-semibold text-sky-600 dark:text-sky-400">
              {state.webSources?.length || 0}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Kayıtlı Kaynak</div>
          </div>
        </div>
      </div>

      {/* Create Research Task Form */}
      <section className="space-y-4">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Araştırılacak konu yazın (ör. Nöroplastisite, Kara delikler, Epigenetik)..."
              className="flex-1 px-4 py-2.5 rounded-lg bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#E8A849] text-[#090C11] text-sm font-semibold hover:bg-[#f0b45c] transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              Kuyruğa Ekle
            </button>
            <button
              type="button"
              onClick={onPlanAutonomous10}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-white/20 text-slate-800 dark:text-slate-100 text-sm font-medium hover:bg-slate-100 dark:hover:bg-white/5 transition-colors shrink-0"
            >
              <Sparkles className="w-4 h-4 text-[#B87B1E] dark:text-[#E8A849]" />
              10 Konu Otonom Planla
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">Kaynaklar:</span>
            {ADAPTER_OPTIONS.map((ad) => {
              const active = selectedAdapters.includes(ad.id);
              return (
                <label key={ad.id} className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleAdapter(ad.id)}
                    className="accent-[#E8A849]"
                  />
                  <span className={active ? 'text-slate-900 dark:text-white font-medium' : ''}>
                    {ad.label}
                  </span>
                  <span className="text-[11px] opacity-75">({ad.note})</span>
                </label>
              );
            })}
          </div>
        </form>

        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2 pt-1">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Tüm dış metinler prompt-injection ve script temizliğinden geçirilir. GitHub Pages statik bir ortam olduğundan görev kuyruğu tarayıcı açıkken çalışır; yarım kalan araştırmalar IndexedDB&apos;de saklanır ve döndüğünüzde kaldığı alt başlıktan devam eder.
          </span>
        </div>
      </section>

      {/* Persistent Task Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-lg text-slate-900 dark:text-white">
            Araştırma Görev Kuyruğu ({tasks.length})
          </h2>
          <button
            type="button"
            onClick={() => setShowOffline((v) => !v)}
            className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" />
            {showOffline ? 'Çevrimdışı Analizi Kapat' : 'Çevrimdışı Belge Analizi (.txt / .md)'}
          </button>
        </div>

        {/* Offline Document Analyzer */}
        {showOffline && (
          <form
            onSubmit={handleOfflineSubmit}
            className="p-4 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-3"
          >
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={offlineTopic}
                onChange={(e) => setOfflineTopic(e.target.value)}
                placeholder="Belge başlığı / konu"
                className="flex-1 px-3 py-2 text-sm rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
              />
              <label className="inline-flex items-center justify-center px-3 py-2 text-xs rounded border border-slate-300 dark:border-white/15 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300">
                Dosya Seç (.txt/.md)
                <input type="file" accept=".txt,.md" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
            <textarea
              rows={4}
              value={offlineText}
              onChange={(e) => setOfflineText(e.target.value)}
              placeholder="İnternet yokken incelemek istediğiniz metni buraya yapıştırın..."
              className="w-full px-3 py-2 text-sm rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
              >
                Yerel Analiz Et ve Hipotez Çıkar
              </button>
            </div>
          </form>
        )}

        {tasks.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-300 dark:border-white/15 rounded-lg text-sm text-slate-500 dark:text-slate-400">
            Henüz araştırma görevi yok. Yukarıdan bir konu ekleyin veya <strong>10 Konu Otonom Planla</strong> düğmesine tıklayın.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10 border-t border-b border-slate-200 dark:border-white/10">
            {tasks.map((task) => {
              const isRunning = runningTaskId === task.id;
              const isExpanded = expandedTaskId === task.id;
              const progressPct = Math.round(
                (task.completedSubtopics.length / Math.max(1, task.subtopics.length)) * 100,
              );
              const avgCred =
                task.sources.length > 0
                  ? Math.round(
                      task.sources.reduce((s, r) => s + r.credibilityScore, 0) / task.sources.length,
                    )
                  : null;

              return (
                <div key={task.id} className="py-4 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <button
                          type="button"
                          onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                          className="font-serif text-lg text-slate-900 dark:text-white hover:text-[#B87B1E] dark:hover:text-[#E8A849] text-left inline-flex items-center gap-1.5"
                        >
                          {task.topic}
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 opacity-60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 opacity-60" />
                          )}
                        </button>
                        <span
                          className={`text-xs font-mono ${
                            task.status === 'tamamlandi'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : task.status === 'hata'
                                ? 'text-rose-600 dark:text-rose-400'
                                : task.status === 'duraklatildi'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {STATUS_LABELS[task.status]}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          Öncelik {task.priority}/5 ·{' '}
                          {task.origin === 'koza_merak'
                            ? 'Merak'
                            : task.origin === 'otonom_plan'
                              ? 'Otonom Plan'
                              : 'Kullanıcı'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          Adım: {task.completedSubtopics.length}/{task.subtopics.length} (%{progressPct})
                        </span>
                        <span>{task.sources.length} gerçek kaynak</span>
                        {avgCred !== null && <span>Ort. güvenilirlik: {avgCred}/100</span>}
                        {task.contradictions.length > 0 && (
                          <span className="text-rose-600 dark:text-rose-400 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {task.contradictions.length} uyarı
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {task.status !== 'tamamlandi' && (
                        <button
                          type="button"
                          disabled={Boolean(runningTaskId)}
                          onClick={() => onRunTaskStep(task.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
                        >
                          {isRunning ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Araştırılıyor...
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              {task.completedSubtopics.length > 0 ? 'Devam Et' : 'Araştırmaya Başla'}
                            </>
                          )}
                        </button>
                      )}
                      {task.status !== 'tamamlandi' && task.status !== 'duraklatildi' && (
                        <button
                          type="button"
                          onClick={() => onPauseTask(task.id)}
                          title="Duraklat"
                          className="p-1.5 rounded border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                        >
                          <Pause className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onBoostPriority(task.id)}
                        title="Önceliği yükselt"
                        className="p-1.5 rounded border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      {task.sources.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleDownloadMd(task)}
                          title="Markdown raporunu indir"
                          className="p-1.5 rounded border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        title="Görevi sil"
                        className="p-1.5 rounded border border-slate-300 dark:border-white/15 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Subtle progress line */}
                  <div className="h-1 w-full bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        task.status === 'tamamlandi'
                          ? 'bg-emerald-500'
                          : task.status === 'hata'
                            ? 'bg-rose-500'
                            : 'bg-[#E8A849]'
                      }`}
                      style={{width: `${progressPct}%`}}
                    />
                  </div>

                  {task.errorMessage && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{task.errorMessage}</p>
                  )}

                  {/* Expanded Evidence, Sources, Contradictions & Synthesis */}
                  {isExpanded && (
                    <div className="pt-3 space-y-5 text-sm">
                      {task.synthesizedSummary && (
                        <div>
                          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                            Sentez Özeti
                          </div>
                          <p className="text-slate-800 dark:text-slate-200">{task.synthesizedSummary}</p>
                        </div>
                      )}

                      {task.contradictions.length > 0 && (
                        <div className="space-y-1.5 p-3 rounded bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20">
                          <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                            Çelişki ve Güncellik Uyarıları
                          </div>
                          {task.contradictions.map((c, idx) => (
                            <p key={idx} className="text-xs text-rose-700 dark:text-rose-200">
                              • {c}
                            </p>
                          ))}
                        </div>
                      )}

                      {task.learnedConceptLabels.length > 0 && (
                        <div>
                          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                            Zihin Ağına Eklenen Hipotez Kavramlar
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300">
                            {task.learnedConceptLabels.join(' · ')}
                          </p>
                        </div>
                      )}

                      {task.sources.length > 0 && (
                        <div className="space-y-3">
                          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            İncelenen Gerçek Kaynaklar ({task.sources.length})
                          </div>
                          <div className="divide-y divide-slate-200 dark:divide-white/10">
                            {task.sources.map((src) => (
                              <div key={src.id} className="py-2.5 space-y-1">
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                  <a
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-medium text-sky-700 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                                  >
                                    {src.title}
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                  <span
                                    className={`text-xs font-mono tabular-nums ${
                                      src.credibilityScore >= 75
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                    }`}
                                  >
                                    Güvenilirlik {src.credibilityScore}/100
                                    {src.outdated ? ' · Eski tarih' : ''}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {src.venue || src.adapter}
                                  {src.publishedYear ? ` · ${src.publishedYear}` : ''}
                                  {src.authors && src.authors.length > 0 ? ` · ${src.authors.join(', ')}` : ''}
                                  {src.doi ? ` · DOI: ${src.doi}` : ''}
                                  {src.credibilityNote ? ` · (${src.credibilityNote})` : ''}
                                </div>
                                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                  {src.excerpt}
                                </p>
                                {src.sanitizedNote && (
                                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                                    Güvenlik: {src.sanitizedNote}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {task.followUpQuestions.length > 0 && (
                        <div>
                          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                            Önerilen Takip Soruları
                          </div>
                          <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                            {task.followUpQuestions.map((q, idx) => (
                              <li key={idx}>→ {q}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
