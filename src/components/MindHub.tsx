import {FormEvent, useMemo, useState} from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Plus,
  RefreshCw,
  Scissors,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  CuriosityItem,
  EvolutionSnapshot,
  KozaMemoryState,
  RelationType,
} from '../engine/types';
import {RELATION_LABELS, VERIFICATION_LABELS} from '../engine/kozaEngine';
import {computeCuriosityQueue, inferEdgePolarity} from '../engine/mindEngine';
import {GraphFilter, NeuralButterflyCanvas} from './NeuralButterflyCanvas';
import {NeuralBrain3D} from './NeuralBrain3D';
import {LiveMindTracePanel} from './LiveMindTracePanel';

interface MindHubProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  isDark: boolean;
  onAskOrTeach: (text: string) => void;
  onAddRelation: (source: string, relation: RelationType, target: string) => void;
  onFireWave: (conceptId: string) => void;
  onDeleteConcept: (id: string) => void;
  onDeleteEdge: (id: string) => void;
  onRunQuickTrain: () => void;
  onRunPruning: () => {decayedCount: number; prunedCount: number};
  onNavigateCuriosity: (item: CuriosityItem) => void;
}

const ORIGIN_LABELS = {
  cekirdek: 'Çekirdek',
  kullanici: 'Senden öğrenildi',
  metin: 'Metinden çıkarıldı',
  cikarim: 'Örtük çıkarım',
  paket: 'Bilgi paketi',
  arastirma: 'Araştırma kaynağı',
};

const FILTER_OPTIONS: Array<{id: GraphFilter; label: string}> = [
  {id: 'all', label: 'Tümü'},
  {id: 'learned', label: 'Öğrendiklerim'},
  {id: 'active', label: 'Aktif'},
  {id: 'conflict', label: 'Çelişki'},
];

const CURIOSITY_KIND_LABEL: Record<CuriosityItem['kind'], string> = {
  celiski: 'Çelişki',
  bilgi_acigi: 'Bilgi açığı',
  sinanmamis: 'Sınanmadı',
  dogrulanmamis: 'Hipotez',
};

export function MindHub({
  state,
  evolution,
  isDark,
  onAskOrTeach,
  onAddRelation,
  onFireWave,
  onDeleteConcept,
  onDeleteEdge,
  onRunQuickTrain,
  onRunPruning,
  onNavigateCuriosity,
}: MindHubProps) {
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [filter, setFilter] = useState<GraphFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [quickInput, setQuickInput] = useState('');
  const [pulseSpeed, setPulseSpeed] = useState(1.0);
  const [resetKey, setResetKey] = useState(0);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [relInput, setRelInput] = useState<RelationType>('relates_to');
  const [tgtInput, setTgtInput] = useState('');

  const curiosityItems = useMemo(() => computeCuriosityQueue(state), [state]);
  const selected = selectedId ? state.concepts[selectedId] : null;
  const connectedEdges = useMemo(
    () =>
      selected
        ? state.edges.filter((e) => e.source === selected.id || e.target === selected.id)
        : [],
    [selected, state.edges],
  );

  const conflictCount = state.edges.filter((e) => e.verificationStatus === 'celiskili').length;

  const handleQuickSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = quickInput.trim();
    if (!text) return;
    onAskOrTeach(text);
    setStatusNote(`Zihne iletildi: “${text}”`);
    setQuickInput('');
  };

  const handlePruneClick = () => {
    const res = onRunPruning();
    setStatusNote(
      res.prunedCount > 0 || res.decayedCount > 0
        ? `Budama tamamlandı: ${res.decayedCount} zayıf bağ sönümlendi, ${res.prunedCount} bağ temizlendi.`
        : 'Budanacak eski veya aşırı zayıf hipotez bağı bulunmadı.',
    );
  };

  const handleLinkSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selected || !tgtInput.trim()) return;
    onAddRelation(selected.label, relInput, tgtInput.trim());
    setTgtInput('');
  };

  return (
    <div className="space-y-6">
      {/* Unobstructed Living Digital Mind Viewport */}
      <section className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F2F5FA] dark:bg-[#070A0F] overflow-hidden h-[500px] lg:h-[580px]">
        {viewMode === '3d' ? (
          <NeuralBrain3D
            state={state}
            stage={evolution.stage}
            activeIds={state.lastSignalIds}
            selectedId={selectedId}
            onSelectConcept={setSelectedId}
            isDark={isDark}
            filter={filter}
            pulseSpeed={pulseSpeed}
            resetCameraKey={resetKey}
          />
        ) : (
          <NeuralButterflyCanvas
            state={state}
            stage={evolution.stage}
            activeIds={state.lastSignalIds}
            mode="full"
            selectedId={selectedId}
            onSelectConcept={setSelectedId}
            isDark={isDark}
            filter={filter}
            pulseSpeed={pulseSpeed}
            axonGlow={1.1}
            resetCameraKey={resetKey}
          />
        )}

        {/* Quiet Top-Left Semantic Spec Readout (Zero pills, zero pulsing dots) */}
        <div className="pointer-events-none absolute top-4 left-4 right-4 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Dijital Zihin · {evolution.stageLabel}
            </h1>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
              {Object.keys(state.concepts).length} nöron · {state.edges.length} sinaps · %
              {evolution.verifiedAccuracy} test doğruluğu
              {conflictCount > 0 ? ` · ${conflictCount} çelişki` : ''}
            </div>
          </div>
          {statusNote && (
            <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 bg-white/90 dark:bg-[#0D121A]/90 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 max-w-[360px] truncate">
              {statusNote}
            </div>
          )}
        </div>

        {/* Collapsible Unified Bottom Control Dock (solid/rgba surface — no backdrop-blur over WebGL) */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(920px,calc(100%-24px))] flex flex-col items-center">
          <button
            type="button"
            onClick={() => setDockOpen((o) => !o)}
            className="mb-1.5 inline-flex items-center gap-1 px-3 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-[#0D121A]/95 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#E8A849] transition-colors cursor-pointer"
          >
            {dockOpen ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Kontrolleri gizle</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Kontrolleri göster</span>
              </>
            )}
          </button>

          {dockOpen && (
            <div className="w-full rounded-xl border border-slate-300/90 dark:border-slate-700/90 bg-white/95 dark:bg-[#0D121A]/95 p-3 shadow-lg space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* 3D / 2D switch */}
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#141A25] border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setViewMode('3d')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                      viewMode === '3d'
                        ? 'bg-[#E8A849] text-[#090C11]'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    3D
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('2d')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                      viewMode === '2d'
                        ? 'bg-[#E8A849] text-[#090C11]'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    2D
                  </button>
                </div>

                {/* Filter buttons */}
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#141A25] border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  {FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFilter(opt.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        filter === opt.id
                          ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Speed & direct actions */}
                <div className="flex items-center gap-1.5">
                  <label className="hidden sm:flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 mr-1">
                    <span>Hız</span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={pulseSpeed}
                      onChange={(e) => setPulseSpeed(parseFloat(e.target.value))}
                      className="w-16 accent-[#38BDF8]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handlePruneClick}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-rose-400 transition-colors cursor-pointer whitespace-nowrap"
                    title="Kullanılmayan zayıf hipotez bağlarını buda"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Budama</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRunQuickTrain}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Eğit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetKey((k) => k + 1)}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#E8A849] transition-colors cursor-pointer"
                    title="Kamerayı sıfırla"
                    aria-label="Kamerayı sıfırla"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Instant Ask/Teach bar wired directly to live 3D/2D brain */}
              <form onSubmit={handleQuickSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={quickInput}
                  onChange={(e) => setQuickInput(e.target.value)}
                  placeholder='Bir kavram yaz, soru sor ya da öğret: "fotosentez nedir?" veya "klorofil bir pigmenttir"...'
                  className="flex-1 min-w-0 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#141A25] px-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849]"
                />
                <button
                  type="submit"
                  disabled={!quickInput.trim()}
                  className="h-9 px-3.5 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Zihne Gönder
                </button>
              </form>
            </div>
          )}
        </div>
      </section>

      {/* Expandable Neuron Biological Inspector (only when a neuron is selected!) */}
      {selected && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {ORIGIN_LABELS[selected.origin]} · {VERIFICATION_LABELS[selected.verificationStatus]} ·
                kaynak: {selected.sourceLabel}
              </div>
              <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-0.5 capitalize">
                {selected.label}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onFireWave(selected.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#38BDF8] text-[#070A0F] text-xs font-semibold hover:bg-[#7DD3FC] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Sinyal Ateşle</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteConcept(selected.id);
                  setSelectedId(null);
                }}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 hover:border-rose-400 transition-colors cursor-pointer"
                aria-label="Nöronu sil"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-4 py-3 border-y border-slate-200 dark:border-slate-800 text-center">
            <div>
              <div className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                %{Math.round(selected.activation * 100)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Aktivasyon</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                %{Math.round(selected.confidence * 100)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Güven</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                {selected.frequency}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Frekans</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-base font-semibold text-emerald-600 dark:text-emerald-400">
                %{Math.round((selected.memoryStrength ?? 0.42) * 100)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Hafıza gücü</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                {(selected.firingThreshold ?? 0.35).toFixed(2)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Uyarılma eşiği</div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                Bağlı sinaptik yollar ({connectedEdges.length})
              </div>
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800 max-h-[200px] overflow-y-auto">
                {connectedEdges.map((edge) => {
                  const otherId = edge.source === selected.id ? edge.target : edge.source;
                  const other = state.concepts[otherId];
                  if (!other) return null;
                  const pol = edge.polarity ?? inferEdgePolarity(edge);
                  return (
                    <div key={edge.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(otherId);
                          onFireWave(otherId);
                        }}
                        className="text-left min-w-0 flex-1 cursor-pointer hover:text-[#38BDF8] transition-colors"
                      >
                        <div className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                          <span>{other.label}</span>
                          <span
                            className={`text-[10px] font-mono ${
                              pol === -1
                                ? 'text-rose-500 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {pol === -1 ? '− inhibitör' : '+ uyarıcı'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {RELATION_LABELS[edge.relation]} · ağırlık %{Math.round(edge.weight * 100)} ·{' '}
                          {VERIFICATION_LABELS[edge.verificationStatus]}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEdge(edge.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                        aria-label="Bağlantıyı sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleLinkSubmit} className="lg:col-span-4 space-y-2.5">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                “{selected.label}” için yeni sinaps ekle
              </div>
              <select
                value={relInput}
                onChange={(e) => setRelInput(e.target.value as RelationType)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
              >
                {Object.entries(RELATION_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={tgtInput}
                onChange={(e) => setTgtInput(e.target.value)}
                placeholder="Hedef kavram..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
              />
              <button
                type="submit"
                disabled={!tgtInput.trim()}
                className="w-full py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sinaps Bağla</span>
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Unified Live Mind Trace & Curiosity Engine */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Canlı Zihin İzleme
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 mb-4">
            Beş zihinsel katmanın son gerçek çalışma adımlarını ve etkinleşen kavram yollarını gösterir.
          </p>
          <LiveMindTracePanel
            trace={state.lastMindTrace}
            onSelectConcept={(id) => {
              setSelectedId(id);
              onFireWave(id);
            }}
          />
        </section>

        <section className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#E8A849]" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Merak Motoru
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {curiosityItems.length} hedef
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 mb-4">
            Koza kendi ağındaki çelişkileri, eksik bağlantıları ve sınanmamış kavramları burada listeler.
          </p>

          {curiosityItems.length > 0 ? (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800 flex-1 overflow-y-auto max-h-[320px]">
              {curiosityItems.map((item) => (
                <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span
                        className={
                          item.kind === 'celiski'
                            ? 'text-rose-600 dark:text-rose-400'
                            : item.kind === 'bilgi_acigi'
                              ? 'text-[#D9822B] dark:text-[#E8A849]'
                              : 'text-[#0284C7] dark:text-[#7DD3FC]'
                        }
                      >
                        {CURIOSITY_KIND_LABEL[item.kind]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.conceptLabel}</span>
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                      {item.title}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {item.reason}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateCuriosity(item)}
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#E8A849] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {item.actionType === 'lab'
                      ? 'Çöz'
                      : item.actionType === 'research'
                        ? 'Araştır'
                        : 'Öğret'}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6">
              Şu an acil bir bilgi açığı veya çelişki bulunmuyor.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
