import {FormEvent, useState} from 'react';
import {Plus, Trash2, RefreshCw} from 'lucide-react';
import {EvolutionSnapshot, KozaMemoryState, RelationType} from '../engine/types';
import {RELATION_LABELS} from '../engine/kozaEngine';
import {NeuralButterflyCanvas} from './NeuralButterflyCanvas';

interface GraphViewProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  isDark: boolean;
  onAddRelation: (source: string, relation: RelationType, target: string, note?: string) => void;
  onDeleteConcept: (id: string) => void;
  onDeleteEdge: (id: string) => void;
  onRunQuickTrain: () => void;
}

const ORIGIN_LABELS = {
  cekirdek: 'Çekirdek',
  kullanici: 'Senden öğrenildi',
  metin: 'Metinden çıkarıldı',
  cikarim: 'Örtük çıkarım',
};

export function GraphView({
  state,
  evolution,
  isDark,
  onAddRelation,
  onDeleteConcept,
  onDeleteEdge,
  onRunQuickTrain,
}: GraphViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>('koza');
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Main Interactive Neural Canvas */}
      <section className="lg:col-span-8 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Canlı Zihin Ağı
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#E8A849]" />
              Kullanıcı
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
              Metin
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#818CF8]" />
              Çıkarım
            </span>
          </div>
          <button
            type="button"
            onClick={onRunQuickTrain}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8]/60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Ağı Pekiştir</span>
          </button>
        </div>

        <div className="relative h-[460px] lg:h-[580px] bg-slate-50/70 dark:bg-[#090C11]">
          <NeuralButterflyCanvas
            state={state}
            stage={evolution.stage}
            mode="full"
            selectedId={selectedId}
            onSelectConcept={setSelectedId}
            isDark={isDark}
          />
          <div className="pointer-events-none absolute bottom-3 left-4 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Düğüme tıklayarak inceleyin veya sürükleyip konumlandırın · Çizgili bağlar örtük çıkarımlardır
          </div>
        </div>
      </section>

      {/* Node Inspector & Direct Synapse Editor */}
      <aside className="lg:col-span-4 flex flex-col gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 flex-1 flex flex-col">
          {selected ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {ORIGIN_LABELS[selected.origin]} · kök: {selected.stem}
                  </div>
                  <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-0.5 capitalize">
                    {selected.label}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteConcept(selected.id);
                    setSelectedId(null);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  title="Kavramı sil"
                  aria-label="Kavramı sil"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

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
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Bağ</div>
                </div>
              </div>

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

              <div className="mt-5 flex-1">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Bağlı kavramlar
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
                            onClick={() => setSelectedId(otherId)}
                            className="text-left min-w-0 flex-1 hover:text-[#38BDF8] transition-colors cursor-pointer"
                          >
                            <span className="font-medium text-slate-800 dark:text-slate-100">
                              {other.label}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 font-mono">
                              {' '}
                              · {RELATION_LABELS[edge.relation]} · %{Math.round(edge.weight * 100)}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEdge(edge.id)}
                            className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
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
                    Bu kavram henüz başka bir düğüme bağlanmamış.
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              İncelemek için soldaki ağdan bir kavrama tıklayın.
            </div>
          )}

          {/* Add direct connection */}
          <form
            onSubmit={handleLinkSubmit}
            className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Yeni sinaptik bağ ekle
            </div>
            {!selected && (
              <input
                type="text"
                value={srcInput}
                onChange={(e) => setSrcInput(e.target.value)}
                placeholder="Kaynak kavram"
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
                placeholder="Hedef kavram"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{selected ? `"${selected.label}" ile bağla` : 'Bağlantı Ekle'}</span>
            </button>
          </form>
        </div>
      </aside>
    </div>
  );
}
