import {FormEvent, useState} from 'react';
import {Crosshair, Plus, RefreshCw, Trash2, Zap} from 'lucide-react';
import {EvolutionSnapshot, KozaMemoryState, RelationType} from '../engine/types';
import {RELATION_LABELS, VERIFICATION_LABELS} from '../engine/kozaEngine';
import {GraphFilter, NeuralButterflyCanvas} from './NeuralButterflyCanvas';

interface GraphViewProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  isDark: boolean;
  onAddRelation: (source: string, relation: RelationType, target: string, note?: string) => void;
  onQuickLearnWord: (word: string) => string | null;
  onFireWave: (conceptId: string) => void;
  onDeleteConcept: (id: string) => void;
  onDeleteEdge: (id: string) => void;
  onRunQuickTrain: () => void;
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
  {id: 'inferred', label: 'Örtük'},
];

export function GraphView({
  state,
  evolution,
  isDark,
  onAddRelation,
  onQuickLearnWord,
  onFireWave,
  onDeleteConcept,
  onDeleteEdge,
  onRunQuickTrain,
}: GraphViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => state.lastSignalIds[0] || Object.keys(state.concepts)[0] || null,
  );
  const [filter, setFilter] = useState<GraphFilter>('all');
  const [pulseSpeed, setPulseSpeed] = useState(1.0);
  const [axonGlow, setAxonGlow] = useState(1.1);
  const [resetKey, setResetKey] = useState(0);
  const [randomWord, setRandomWord] = useState('');

  const [srcInput, setSrcInput] = useState('');
  const [relInput, setRelInput] = useState<RelationType>('relates_to');
  const [tgtInput, setTgtInput] = useState('');

  const selected = selectedId ? state.concepts[selectedId] : null;
  const connectedEdges = selected
    ? state.edges.filter((e) => e.source === selected.id || e.target === selected.id)
    : [];

  const handleLinkSubmit = (e: FormEvent) => {
    e.preventDefault();
    const s = srcInput.trim() || selected?.label || '';
    const t = tgtInput.trim();
    if (!s || !t) return;
    onAddRelation(s, relInput, t);
    setTgtInput('');
    if (!selected) setSrcInput('');
  };

  const handleInjectWord = (e: FormEvent) => {
    e.preventDefault();
    const clean = randomWord.trim();
    if (!clean) return;
    const newId = onQuickLearnWord(clean);
    if (newId) setSelectedId(newId);
    setRandomWord('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Main Biological-Synaptic Canvas Stage */}
      <section className="lg:col-span-8 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
        {/* Top Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {/* Interactive Filter Segmented Control */}
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0D121A] border border-slate-200 dark:border-slate-800">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  filter === opt.id
                    ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setResetKey((k) => k + 1)}
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#38BDF8]/60 transition-colors cursor-pointer"
              title="Kamerayı merkezle"
              aria-label="Kamerayı merkezle"
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRunQuickTrain}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8]/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Miyelinle</span>
            </button>
          </div>
        </div>

        {/* Instant Random Word Neural Injector */}
        <form
          onSubmit={handleInjectWord}
          className="px-4 py-2.5 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0D121A] flex items-center gap-2"
        >
          <input
            type="text"
            value={randomWord}
            onChange={(e) => setRandomWord(e.target.value)}
            placeholder='Rastgele bir kelime yaz (ör. "nebulon", "klorofil", "zortum") — yeni nöral yol hemen büyüsün...'
            className="flex-1 min-w-0 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849]"
          />
          <button
            type="submit"
            disabled={!randomWord.trim()}
            className="h-9 px-3.5 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ekle ve Bağla
          </button>
        </form>

        {/* Canvas Viewport */}
        <div className="relative h-[460px] lg:h-[560px] bg-slate-50 dark:bg-[#070A0F]">
          <NeuralButterflyCanvas
            state={state}
            stage={evolution.stage}
            mode="full"
            selectedId={selectedId}
            onSelectConcept={setSelectedId}
            isDark={isDark}
            filter={filter}
            pulseSpeed={pulseSpeed}
            axonGlow={axonGlow}
            resetCameraKey={resetKey}
          />
          <div className="pointer-events-none absolute top-3 left-4 flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span>{Object.keys(state.concepts).length} nöron</span>
            <span aria-hidden="true">·</span>
            <span>{state.edges.length} akson yolu</span>
          </div>
          <div className="pointer-events-none absolute bottom-3 left-4 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Sürükle: kaydır · Tekerlek: yakınlaştır · Altın dal: yeni büyüyen yol · Mavi: aksiyon potansiyeli
          </div>
        </div>

        {/* Simulation Parameter Rail */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D121A] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="flex items-center gap-3">
            <span className="text-slate-600 dark:text-slate-400 whitespace-nowrap w-24">
              Sinyal hızı
            </span>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={pulseSpeed}
              onChange={(e) => setPulseSpeed(parseFloat(e.target.value))}
              className="flex-1 accent-[#38BDF8]"
            />
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200 w-9 text-right">
              {pulseSpeed.toFixed(1)}x
            </span>
          </label>
          <label className="flex items-center gap-3">
            <span className="text-slate-600 dark:text-slate-400 whitespace-nowrap w-24">
              Akson parlaklığı
            </span>
            <input
              type="range"
              min={0.4}
              max={1.6}
              step={0.1}
              value={axonGlow}
              onChange={(e) => setAxonGlow(parseFloat(e.target.value))}
              className="flex-1 accent-[#E8A849]"
            />
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200 w-9 text-right">
              {Math.round(axonGlow * 100)}%
            </span>
          </label>
        </div>
      </section>

      {/* Node Inspector & Direct Synapse Editor */}
      <aside className="lg:col-span-4 flex flex-col gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 flex-1 flex flex-col">
          {selected ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {ORIGIN_LABELS[selected.origin]} · kök: {selected.stem}
                    {selected.phonetic ? ` · ${selected.phonetic.syllables} hece` : ''}
                  </div>
                  <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-0.5 capitalize truncate">
                    {selected.label}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteConcept(selected.id);
                    setSelectedId(null);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                  title="Nöronu sil"
                  aria-label="Nöronu sil"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onFireWave(selected.id)}
                className="mt-4 w-full py-2.5 px-3 rounded-lg bg-[#38BDF8] text-[#070A0F] text-xs font-semibold hover:bg-[#7DD3FC] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Bu Nörondan Sinyal Dalgası Ateşle</span>
              </button>

              <div className="mt-4 grid grid-cols-3 gap-2 py-3 border-y border-slate-200 dark:border-slate-800 text-center">
                <div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                    {selected.frequency}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Tekrar</div>
                </div>
                <div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                    %{Math.round(selected.confidence * 100)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Güven</div>
                </div>
                <div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                    {connectedEdges.length}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Yol</div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span
                  className={
                    selected.verificationStatus === 'celiskili'
                      ? 'text-rose-500 dark:text-rose-400'
                      : selected.verificationStatus === 'dogrulandi'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-[#D9822B] dark:text-[#E8A849]'
                  }
                >
                  Durum: {VERIFICATION_LABELS[selected.verificationStatus]}
                </span>
                <span className="truncate max-w-[190px]">Kaynak: {selected.sourceLabel}</span>
              </div>

              {selected.phonetic && (
                <div className="mt-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>Fonetik örüntü: {selected.phonetic.signature}</span>
                  <span>Ünlü oranı: %{Math.round(selected.phonetic.vowelRatio * 100)}</span>
                </div>
              )}

              {selected.notes.length > 0 && (
                <div className="mt-4">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Öğrenilen anlam izleri
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {selected.notes.map((n, i) => (
                      <li key={i}>• {n}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-4 flex-1">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Bağlı akson yolları
                </div>
                {connectedEdges.length > 0 ? (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-[210px] overflow-y-auto">
                    {connectedEdges.map((edge) => {
                      const otherId = edge.source === selected.id ? edge.target : edge.source;
                      const other = state.concepts[otherId];
                      if (!other) return null;
                      return (
                        <div
                          key={edge.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(otherId);
                              onFireWave(otherId);
                            }}
                            className="text-left min-w-0 flex-1 hover:text-[#38BDF8] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100">
                              <span>{other.label}</span>
                              <span
                                className={`text-[10px] font-mono ${
                                  edge.verificationStatus === 'celiskili'
                                    ? 'text-rose-500 dark:text-rose-400'
                                    : edge.verificationStatus === 'dogrulandi'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                ({VERIFICATION_LABELS[edge.verificationStatus]})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              {RELATION_LABELS[edge.relation]} · güç %{Math.round(edge.weight * 100)} · miyelin %{Math.round(edge.myelination * 100)}
                            </div>
                            {edge.evidenceSentence && (
                              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 italic truncate">
                                “{edge.evidenceSentence}”
                              </div>
                            )}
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
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bu nöron henüz bir yola bağlanmamış.
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              İncelemek veya sinyal ateşlemek için soldaki ağdan bir nörona tıklayın.
            </div>
          )}

          {/* Manual Synapse Growth */}
          <form
            onSubmit={handleLinkSubmit}
            className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Yeni nöral yol büyüt
            </div>
            {!selected && (
              <input
                type="text"
                value={srcInput}
                onChange={(e) => setSrcInput(e.target.value)}
                placeholder="Kaynak kelime"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
              />
            )}
            <div className="grid grid-cols-2 gap-2">
              <select
                value={relInput}
                onChange={(e) => setRelInput(e.target.value as RelationType)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
              >
                {Object.entries(RELATION_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={tgtInput}
                onChange={(e) => setTgtInput(e.target.value)}
                placeholder="Hedef kelime"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{selected ? `"${selected.label}" ile bağla` : 'Yol Oluştur'}</span>
            </button>
          </form>
        </div>
      </aside>
    </div>
  );
}
