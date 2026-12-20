import {EvolutionSnapshot, KozaMemoryState, StageId} from '../engine/types';
import {STAGE_META} from '../engine/kozaEngine';
import {CognitiveRadarChart} from './Charts';

interface EvolutionViewProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  onTriggerThought: () => void;
}

const ORDERED_STAGES: StageId[] = ['yumurta', 'larva', 'tirtil', 'koza', 'kelebek'];

export function EvolutionView({state, evolution, onTriggerThought}: EvolutionViewProps) {
  const inferredCount = state.edges.filter((e) => e.origin === 'cikarim').length;
  const userConcepts = Object.values(state.concepts).filter((c) => c.origin !== 'cekirdek').length;
  const totalFeedback = state.positiveFeedbackCount + state.negativeFeedbackCount;
  const feedbackPct =
    totalFeedback > 0 ? Math.round((state.positiveFeedbackCount / totalFeedback) * 100) : null;

  return (
    <div className="space-y-6">
      {/* Metamorphosis Timeline */}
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
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#D9822B] dark:text-[#E8A849]">
            {evolution.evolutionScore} puan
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
                  <span>{isCurrent ? 'Aktif' : isPast ? 'Geçildi' : `${meta.minScore}+`}</span>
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
      </section>

      {/* Radar & Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-6 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Bilişsel Denge
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Ağ derinliği, akıcılık, çağrışım ve geri bildirim verilerinden canlı hesaplanır.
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
              Zihin Ölçümleri
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {[
                ['Toplam kavram', `${Object.keys(state.concepts).length} kelime`],
                ['Senin öğrettiğin kavramlar', `${userConcepts} kelime`],
                ['Sinaptik bağlantı', `${state.edges.length} bağ`],
                ['Örtük çıkarım bağı', `${inferredCount} bağ`],
                ['Öğrenilen özel kural', `${state.rules.length} kural`],
                ['Markov dil örüntüsü', `${Object.keys(state.markovBigram).length} kök`],
                ['Tamamlanan öz-eğitim', `${state.totalEpochs} döngü`],
                [
                  'Pekiştirme doğruluğu',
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
                İçsel Düşünce Günlüğü
              </h3>
              <button
                type="button"
                onClick={onTriggerThought}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8]/60 transition-colors cursor-pointer whitespace-nowrap"
              >
                Yeni Düşünce Üret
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
                    {STAGE_META[th.stage].label} ·{' '}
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

      {/* Zero-API & GitHub Pages Architecture Summary */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
          Yerel Mimari ve GitHub Pages Dağıtımı
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400 max-w-3xl">
          Koza hiçbir dış API veya sunucu anahtarı kullanmaz; tüm kelime çözümleme, gömme vektörleri,
          çağrışım ağı ve Markov dil üretimi doğrudan tarayıcınızda çalışır ve yerel belleğe
          kaydedilir. Projeyi GitHub’a gönderdiğinizde dahili{' '}
          <code className="font-mono text-xs text-slate-800 dark:text-slate-200">
            .github/workflows/deploy.yml
          </code>{' '}
          dosyası uygulamayı otomatik olarak GitHub Pages üzerinde yayına almaya hazırdır.
        </p>
      </section>
    </div>
  );
}
