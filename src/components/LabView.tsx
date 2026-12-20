import {FormEvent, useState} from 'react';
import {AlertTriangle, CheckCircle2, Play, Plus, RefreshCw, ShieldCheck, Trash2, XCircle} from 'lucide-react';
import {KozaMemoryState, RelationType} from '../engine/types';
import {RELATION_LABELS} from '../engine/kozaEngine';
import {getDueReviewEdges} from '../engine/labEngine';
import {runEngineSelfTests, SelfTestResult} from '../engine/selfTests';
import {TrainingCurveChart} from './Charts';

interface LabViewProps {
  state: KozaMemoryState;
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
}

export function LabView({
  state,
  onRunBenchmark,
  onScanContradictions,
  onResolveContradiction,
  onRecordReview,
  onAddBenchmark,
  onDeleteBenchmark,
  onRunSelfTrain,
}: LabViewProps) {
  const [question, setQuestion] = useState('');
  const [subject, setSubject] = useState('');
  const [keywords, setKeywords] = useState('');
  const [relation, setRelation] = useState<RelationType>('is_a');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [selfTests, setSelfTests] = useState<SelfTestResult[] | null>(null);

  const latestReport = state.labReports[state.labReports.length - 1] || null;
  const conflicts = state.edges.filter((e) => e.verificationStatus === 'celiskili');
  const dueReviews = getDueReviewEdges(state);
  const verifiedEdgesCount = state.edges.filter((e) => e.verificationStatus === 'dogrulandi').length;

  const handleAddTest = (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !subject.trim() || !keywords.trim()) return;
    onAddBenchmark(question.trim(), subject.trim(), keywords.trim(), relation);
    setStatusNote(`Yeni doğrulama sorusu eklendi: "${question.trim()}"`);
    setQuestion('');
    setSubject('');
    setKeywords('');
  };

  const handleRunSelfTests = () => {
    const res = runEngineSelfTests();
    setSelfTests(res);
    const passed = res.filter((r) => r.passed).length;
    setStatusNote(`Otomatik motor testleri tamamlandı: ${passed}/${res.length} başarılı.`);
  };

  return (
    <div className="space-y-6">
      {statusNote && (
        <div
          role="status"
          className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-4 py-2.5 text-xs font-mono text-slate-800 dark:text-[#BAE6FD]"
        >
          {statusNote}
        </div>
      )}

      {/* Honest Measurement Summary */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Koza Laboratuvarı
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Koza kendi cevabını kendi doğru kabul etmez. Sorular bağımsız doğru cevap anahtarıyla
              karşılaştırılır ve gerçek doğruluk ile Brier tahmin hatası hesaplanır.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRunBenchmark}
              disabled={state.benchmarkItems.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Doğrulama Testini Çalıştır</span>
            </button>
            <button
              type="button"
              onClick={onRunSelfTrain}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Eğit ve Yeniden Ölç</span>
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D121A] p-4">
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Gerçek doğruluk
            </div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {latestReport ? `%${latestReport.accuracyPercent}` : '—'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {latestReport ? `${latestReport.correctCount}/${latestReport.totalCount} doğru` : 'Henüz ölçülmedi'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D121A] p-4">
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Brier tahmin hatası
            </div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {latestReport ? latestReport.measuredErrorRate.toFixed(3) : '—'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              0.000 mükemmel kalibrasyon
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D121A] p-4">
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Doğrulanmış bağ
            </div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#0284C7] dark:text-[#38BDF8]">
              {verifiedEdgesCount}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              toplam {state.edges.length} bağ içinde
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D121A] p-4">
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Düzeltilen / Çelişki
            </div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {state.errorsCorrectedCount} / {conflicts.length}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {conflicts.length > 0 ? 'İnceleme gerekli' : 'Açık çelişki yok'}
            </div>
          </div>
        </div>

        <div className="mt-6">
          <TrainingCurveChart history={state.trainingHistory} />
        </div>
      </section>

      {/* Contradictions + Spaced Repetition Review */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Çelişki Denetimi
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                const count = onScanContradictions();
                setStatusNote(
                  count > 0 ? `${count} yeni çelişki tespit edildi.` : 'Yeni çelişki bulunmadı.',
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-rose-400 transition-colors cursor-pointer"
            >
              Ağı Tara
            </button>
          </div>

          {conflicts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              Şu an ağda çözülmemiş mantıksal çelişki bulunmuyor.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {conflicts.map((edge) => (
                <div key={edge.id} className="py-3 space-y-2">
                  <div className="text-sm text-slate-900 dark:text-slate-100">
                    <span className="font-semibold">{state.concepts[edge.source]?.label || edge.source}</span>
                    <span className="text-slate-500 dark:text-slate-400 mx-1.5">
                      — {RELATION_LABELS[edge.relation]} —
                    </span>
                    <span className="font-semibold">{state.concepts[edge.target]?.label || edge.target}</span>
                  </div>
                  {edge.evidenceSentence && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 italic">
                      Kanıt: “{edge.evidenceSentence}”
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onResolveContradiction(edge.id, 'keep')}
                      className="px-2.5 py-1 rounded-md bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 text-xs font-medium cursor-pointer"
                    >
                      Bu Doğru
                    </button>
                    <button
                      type="button"
                      onClick={() => onResolveContradiction(edge.id, 'reject')}
                      className="px-2.5 py-1 rounded-md bg-rose-600/15 text-rose-700 dark:text-rose-300 text-xs font-medium cursor-pointer"
                    >
                      Hatalı, Kaldır
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Spaced Repetition SM-2 Queue */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Aralıklı Tekrar Sırası (SM-2)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Tekrar zamanı gelen bilgiler; doğru hatırlananların aralığı otomatik uzar.
          </p>

          {dueReviews.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              Şu an tekrar bekleyen bilgi yok.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[260px] overflow-y-auto">
              {dueReviews.slice(0, 6).map((edge) => (
                <div key={edge.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {state.concepts[edge.source]?.label || edge.source} →{' '}
                      {state.concepts[edge.target]?.label || edge.target}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {RELATION_LABELS[edge.relation]} · aralık: {edge.reviewIntervalHours} sa · seri: {edge.correctStreak}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRecordReview(edge.id, true)}
                      className="px-2.5 py-1 rounded-md border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium cursor-pointer"
                    >
                      Doğru
                    </button>
                    <button
                      type="button"
                      onClick={() => onRecordReview(edge.id, false)}
                      className="px-2.5 py-1 rounded-md border border-amber-500/40 text-amber-700 dark:text-amber-300 text-[11px] font-medium cursor-pointer"
                    >
                      Tekrar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Benchmark Test Questions + Add Custom Test */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
          Bağımsız Doğru Cevaplı Test Seti
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Kendi doğrulama sorularınızı ekleyin; Koza cevabını anahtara bakmadan grafiğinden üretir.
        </p>

        <form onSubmit={handleAddTest} className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Test sorusu (ör. Elma nedir?)"
            className="md:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
          />
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Özne (ör. elma)"
            className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
          />
          <select
            value={relation}
            onChange={(e) => setRelation(e.target.value as RelationType)}
            className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
          >
            {Object.entries(RELATION_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="Beklenen kelime (virgülle)"
            className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
          />
          <button
            type="submit"
            disabled={!question.trim() || !subject.trim() || !keywords.trim()}
            className="md:col-span-2 rounded-lg bg-slate-900 text-white dark:bg-[#38BDF8] dark:text-[#090C11] text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-1 cursor-pointer py-2"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Soru Ekle</span>
          </button>
        </form>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-medium">Durum</th>
                <th className="py-2 pr-3 font-medium">Soru</th>
                <th className="py-2 pr-3 font-medium">Koza’nın cevabı</th>
                <th className="py-2 pr-3 font-medium">Beklenen</th>
                <th className="py-2 pr-3 font-medium text-right">Güven</th>
                <th className="py-2 text-right font-medium">Sil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {state.benchmarkItems.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 pr-3">
                    {item.lastCorrect === true ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : item.lastCorrect === false ? (
                      <XCircle className="w-4 h-4 text-rose-500" />
                    ) : (
                      <span className="font-mono text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                    {item.question}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 max-w-[260px] truncate">
                    {item.lastAnswer || 'Henüz test edilmedi'}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-500 dark:text-slate-400">
                    {item.expectedKeywords.join(' / ')}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {typeof item.lastConfidence === 'number'
                      ? `%${Math.round(item.lastConfidence * 100)}`
                      : '—'}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteBenchmark(item.id)}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label="Test sorusunu sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Automated Engine Verification Suite */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#38BDF8]" />
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Otomatik Motor Test Paketi
            </h3>
          </div>
          <button
            type="button"
            onClick={handleRunSelfTests}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] transition-colors cursor-pointer"
          >
            8 Çekirdek Testi Çalıştır
          </button>
        </div>

        {selfTests && (
          <div className="mt-4 divide-y divide-slate-200/70 dark:divide-slate-800">
            {selfTests.map((t) => (
              <div key={t.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  {t.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  )}
                  <span className="font-medium text-slate-900 dark:text-slate-100">{t.name}</span>
                </div>
                <span className="font-mono text-slate-500 dark:text-slate-400">{t.detail}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
