import {AlertTriangle, BookMarked, CheckCircle2, Circle} from 'lucide-react';
import {EvolutionSnapshot, KozaMemoryState, StageId} from '../engine/types';
import {STAGE_META} from '../engine/kozaEngine';
import {buildDailyJournal} from '../engine/labEngine';
import {RESPONSE_STYLE_LABELS} from '../engine/mindEngine';
import {CognitiveRadarChart} from './Charts';

interface EvolutionViewProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  onTriggerThought: () => void;
}

const ORDERED_STAGES: StageId[] = ['yumurta', 'larva', 'tirtil', 'koza', 'kelebek'];

export function EvolutionView({state, evolution, onTriggerThought}: EvolutionViewProps) {
  const journal = buildDailyJournal(state);
  const inferredCount = state.edges.filter((e) => e.origin === 'cikarim').length;
  const userConcepts = Object.values(state.concepts).filter((c) => c.origin !== 'cekirdek').length;
  const latestReport = state.labReports[state.labReports.length - 1] || null;
  const totalFeedback = state.positiveFeedbackCount + state.negativeFeedbackCount;
  const feedbackPct =
    totalFeedback > 0 ? Math.round((state.positiveFeedbackCount / totalFeedback) * 100) : null;

  return (
    <div className="space-y-6">
      {/* Capability-Gated Metamorphosis Timeline */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Dönüşüm Yolculuğu: {evolution.stageLabel}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {evolution.nextRequirementHint}
            </p>
          </div>
          <div className="text-right">
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#D9822B] dark:text-[#E8A849]">
              %{evolution.verifiedAccuracy}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              doğrulanmış test doğruluğu
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-5 gap-3">
          {ORDERED_STAGES.map((stageId, idx) => {
            const meta = STAGE_META[stageId];
            const isCurrent = evolution.stageIndex === idx;
            const isPast = evolution.stageIndex > idx;
            return (
              <div
                key={stageId}
                className={`rounded-lg border p-3.5 transition-colors ${
                  isCurrent
                    ? 'border-[#E8A849] bg-[#E8A849]/[0.08]'
                    : isPast
                      ? 'border-[#38BDF8]/40 bg-[#38BDF8]/[0.05]'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0D121A]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>0{idx + 1}</span>
                  <span>{isCurrent ? 'Aktif' : isPast ? 'Geçildi' : 'Kilitli'}</span>
                </div>
                <div className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  {meta.label}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {meta.subtitle}
                </p>
              </div>
            );
          })}
        </div>

        {/* Next Stage Real Capability Gates */}
        {evolution.gates.length > 0 && (
          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {evolution.nextStageLabel
                  ? `${evolution.nextStageLabel} evresi için gerçek yeterlilik kapıları`
                  : 'Kelebek yeterlilik doğrulaması'}
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                %{evolution.stageProgressPercent} tamamlandı
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {evolution.gates.map((gate) => {
                const ratio =
                  gate.target === 0
                    ? gate.met
                      ? 100
                      : 0
                    : Math.min(100, Math.round((gate.current / gate.target) * 100));
                return (
                  <div
                    key={gate.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0D121A] p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {gate.met ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="text-slate-800 dark:text-slate-100 truncate">
                          {gate.label}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {gate.current} / {gate.target}
                      </span>
                    </div>
                    <div className="mt-2 h-1 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          gate.met ? 'bg-emerald-500' : 'bg-[#E8A849]'
                        }`}
                        style={{width: `${ratio}%`}}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Koza Daily Journal */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookMarked className="w-4 h-4 text-[#E8A849]" />
            <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              Koza Günlüğü
            </h3>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {journal.dateLabel}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-slate-200 dark:border-slate-800">
          <div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
              {journal.learnedConceptsToday.length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Bugün öğrenilen</div>
          </div>
          <div>
            <div className="font-mono tabular-nums text-lg font-semibold text-emerald-600 dark:text-emerald-400">
              {journal.verifiedEdgesToday}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Bugün doğrulanan</div>
          </div>
          <div>
            <div
              className={`font-mono tabular-nums text-lg font-semibold ${
                journal.conflictsOpen > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {journal.conflictsOpen}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Açık çelişki</div>
          </div>
          <div>
            <div className="font-mono tabular-nums text-lg font-semibold text-[#D9822B] dark:text-[#E8A849]">
              {journal.errorsCorrected}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Düzeltilen hata</div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Bugün eklenen kavramlar
            </div>
            {journal.learnedConceptsToday.length > 0 ? (
              <p className="text-xs font-mono leading-relaxed text-slate-600 dark:text-slate-400">
                {journal.learnedConceptsToday.join(' · ')}
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bugün henüz yeni kavram eklenmedi.
              </p>
            )}
          </div>
          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Zayıf / sınanmamış başlıklar
            </div>
            {journal.weakTopics.length > 0 ? (
              <p className="text-xs font-mono leading-relaxed text-slate-600 dark:text-slate-400">
                {journal.weakTopics.join(' · ')}
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Şu an belirgin zayıf konu saptanmadı.
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800/80 flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
          {journal.conflictsOpen > 0 && (
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
          )}
          <span>
            <strong className="font-medium">Sonraki odak önerisi:</strong>{' '}
            {journal.nextFocusSuggestion}
          </span>
        </div>
      </section>

      {/* Radar & Verified Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-6 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Bilişsel Denge
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Doğruluk, hafıza sağlamlığı, tutarlılık ve düzeltici öğrenme verilerinden hesaplanır.
            </p>
          </div>
          <div className="my-4">
            <CognitiveRadarChart data={evolution.radar} />
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums">
            {evolution.radar.map((r) => (
              <div key={r.axis} className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">{r.axis}</span>
                <span className="text-slate-900 dark:text-slate-100">%{r.value}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 flex flex-col gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-6">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Doğrulanmış Zihin Ölçümleri
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {[
                ['Toplam kavram', `${Object.keys(state.concepts).length} kelime`],
                ['Öğretilen / araştırılan kavram', `${userConcepts} kelime`],
                ['Sinaptik bağlantı', `${state.edges.length} bağ (${evolution.verifiedFactsCount} doğrulandı)`],
                ['Örtük çıkarım bağı', `${inferredCount} bağ`],
                ['Açık çelişki', `${evolution.unresolvedConflicts} kayıt`],
                [
                  'Son laboratuvar Brier hatası',
                  latestReport ? latestReport.measuredErrorRate.toFixed(3) : 'Henüz test edilmedi',
                ],
                ['Tamamlanan eğitim döngüsü', `${state.totalEpochs} döngü`],
                ['Düzeltilen hata / deneyim kaydı', `${state.errorsCorrectedCount} düzeltme · ${state.experiences.length} olay`],
                [
                  'Pekiştirme oyları',
                  feedbackPct !== null ? `%${feedbackPct} (${totalFeedback} oy)` : 'Henüz oy yok',
                ],
              ].map(([label, val]) => (
                <div key={label} className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-slate-600 dark:text-slate-400">{label}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {val}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Analitik Düşünce Akışı
              </h3>
              <button
                type="button"
                onClick={onTriggerThought}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8]/60 transition-colors cursor-pointer whitespace-nowrap"
              >
                Analiz Üret
              </button>
            </div>
            <div className="space-y-3 max-h-[220px] overflow-y-auto">
              {[...state.thoughts].reverse().slice(0, 12).map((th) => (
                <div
                  key={th.id}
                  className="pb-3 border-b last:border-b-0 border-slate-200/70 dark:border-slate-800/80"
                >
                  <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 italic">
                    “{th.text}”
                  </p>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {STAGE_META[th.stage].label}
                    {th.kind ? ` · ${th.kind}` : ''} ·{' '}
                    {new Date(th.timestamp).toLocaleString('tr-TR', {
                      hour: '2-digit',
                      minute: '2-digit',
                      day: '2-digit',
                      month: 'short',
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Zero-API, Style Preference & Honest Architecture Summary */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6 space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Yerel Mimari ve İletişim Tercihleri
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Tercih edilen yanıt üslubu: {RESPONSE_STYLE_LABELS[state.preferredStyle || 'dengeli']} ·
            Budanan bağ: {state.lastPrunedCount || 0}
          </span>
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 max-w-3xl">
          Koza hiçbir dış API veya bulut anahtarı kullanmaz; tüm kavram ağı, Hebbian ağırlık
          güncellemeleri, inhibitör ayrım ve IndexedDB hafızası cihazınızda çalışır. Sohbette
          “kısa cevap ver” veya “detaylı anlat” diyerek yanıt üslubunu değiştirebilirsiniz — bu bir
          bilinç iddiası değil, açıkça kaydedilen bir kullanıcı tercihidir.
        </p>
      </section>
    </div>
  );
}
