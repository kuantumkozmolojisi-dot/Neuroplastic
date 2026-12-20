import {ChangeEvent, FormEvent, useMemo, useRef, useState} from 'react';
import {
  Archive,
  Download,
  GitMerge,
  PackagePlus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {KozaMemoryState, MemorySnapshotMeta, RelationType} from '../engine/types';
import {exportStateJSON, RELATION_LABELS, VERIFICATION_LABELS} from '../engine/kozaEngine';
import {KNOWLEDGE_PACKS} from '../engine/extensionPacks';

type SubTab = 'uzun' | 'deneyim' | 'egitim' | 'arastirma' | 'surum';

interface MemoryViewProps {
  state: KozaMemoryState;
  snapshots: MemorySnapshotMeta[];
  onBulkTeach: (text: string) => {
    addedConcepts: number;
    addedEdges: number;
    sentences: number;
  };
  onAddRelation: (source: string, relation: RelationType, target: string, note?: string) => void;
  onInstallPack: (packId: string) => {addedConcepts: number; addedEdges: number};
  onAddRule: (trigger: string, response: string) => void;
  onDeleteRule: (ruleId: string) => void;
  onDeleteConcept: (id: string) => void;
  onMergeDuplicates: () => number;
  onRunResearch: (topic: string, text: string) => void;
  onImportState: (json: string) => boolean;
  onResetState: () => void;
  onStartBlank: () => void;
  onCreateSnapshot: (label?: string) => Promise<void>;
  onRestoreSnapshot: (id: string) => Promise<void>;
  onDeleteSnapshot: (id: string) => Promise<void>;
}

const SUB_TABS: Array<{id: SubTab; label: string}> = [
  {id: 'uzun', label: 'Uzun Süreli'},
  {id: 'deneyim', label: 'Kısa & Deneyim'},
  {id: 'egitim', label: 'Kurallar & Öğret'},
  {id: 'arastirma', label: 'Araştırma'},
  {id: 'surum', label: 'Sürümler'},
];

export function MemoryView({
  state,
  snapshots,
  onBulkTeach,
  onAddRelation,
  onInstallPack,
  onAddRule,
  onDeleteRule,
  onDeleteConcept,
  onMergeDuplicates,
  onRunResearch,
  onImportState,
  onResetState,
  onStartBlank,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: MemoryViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('uzun');
  const [search, setSearch] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<'none' | 'reset' | 'blank'>('none');

  const [src, setSrc] = useState('');
  const [rel, setRel] = useState<RelationType>('is_a');
  const [tgt, setTgt] = useState('');
  const [note, setNote] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [ruleTrigger, setRuleTrigger] = useState('');
  const [ruleReply, setRuleReply] = useState('');

  const [resTopic, setResTopic] = useState('');
  const [resText, setResText] = useState('');
  const [snapLabel, setSnapLabel] = useState('');

  const fileRef = useRef<HTMLInputElement | null>(null);
  const researchFileRef = useRef<HTMLInputElement | null>(null);

  const conceptsList = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return Object.values(state.concepts)
      .filter(
        (c) =>
          !q ||
          c.label.includes(q) ||
          c.notes.some((n) => n.toLocaleLowerCase('tr-TR').includes(q)),
      )
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  }, [state.concepts, search]);

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!src.trim() || !tgt.trim()) return;
    onAddRelation(src.trim(), rel, tgt.trim(), note.trim() || undefined);
    setStatusNote(`Kaynaklı bağ kaydedildi: ${src.trim()} (${RELATION_LABELS[rel]}) ${tgt.trim()}`);
    setSrc('');
    setTgt('');
    setNote('');
  };

  const handleBulkSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!bulkText.trim()) return;
    const res = onBulkTeach(bulkText);
    setStatusNote(
      `${res.sentences} cümle işlendi · +${res.addedConcepts} kavram · +${res.addedEdges} yol`,
    );
    setBulkText('');
  };

  const handleRuleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!ruleTrigger.trim() || !ruleReply.trim()) return;
    onAddRule(ruleTrigger.trim(), ruleReply.trim());
    setStatusNote(`Davranış kuralı eklendi: "${ruleTrigger.trim()}"`);
    setRuleTrigger('');
    setRuleReply('');
  };

  const handleResearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!resText.trim()) return;
    onRunResearch(resTopic.trim() || 'Yerel kaynak', resText.trim());
    setStatusNote('Araştırma raporu oluşturuldu; çıkarılan hipotezler incelemeye hazır.');
    setResText('');
  };

  const handleResearchFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      setResTopic((prev) => prev || f.name.replace(/\.(txt|md)$/i, ''));
      setResText(String(reader.result || ''));
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  const handleExport = () => {
    const blob = new Blob([exportStateJSON(state)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koza-v2-hafiza-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNote('Tüm 4 katmanlı hafıza JSON olarak indirildi.');
  };

  const handleImportChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportState(String(reader.result || ''));
      setStatusNote(ok ? 'Hafıza dosyası yüklendi.' : 'Geçersiz JSON dosyası.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation across 4 memory layers & research/versions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#10151E] border border-slate-200 dark:border-slate-800 overflow-x-auto max-w-full">
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                subTab === t.id
                  ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
          IndexedDB kalıcı depolama
        </span>
      </div>

      {statusNote && (
        <div
          role="status"
          className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-4 py-2.5 text-xs font-mono text-slate-800 dark:text-[#BAE6FD]"
        >
          {statusNote}
        </div>
      )}

      {/* Layer 2: Long-Term Semantic Memory with Provenance */}
      {subTab === 'uzun' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Kavram, kaynak veya kanıt ara..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const merged = onMergeDuplicates();
                setStatusNote(
                  merged > 0
                    ? `${merged} çift/yakın kayıt güvenli biçimde birleştirildi.`
                    : 'Birleştirilecek çift kayıt bulunmadı.',
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] transition-colors cursor-pointer"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>Çift Kayıtları Birleştir</span>
            </button>
          </div>

          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-[#0D121A] border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Kavram</th>
                  <th className="py-2.5 px-4 font-medium">Durum</th>
                  <th className="py-2.5 px-4 font-medium">Kaynak</th>
                  <th className="py-2.5 px-4 font-medium">Anlam / Kanıt</th>
                  <th className="py-2.5 px-4 font-medium text-right">Düzeltme</th>
                  <th className="py-2.5 px-4 font-medium text-right">Sil</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                {conceptsList.slice(0, 120).map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60 dark:hover:bg-[#141A25]">
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {c.label}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] whitespace-nowrap">
                      <span
                        className={
                          c.verificationStatus === 'dogrulandi'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : c.verificationStatus === 'celiskili'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {VERIFICATION_LABELS[c.verificationStatus]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {c.sourceLabel}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-[300px] truncate">
                      {c.notes[c.notes.length - 1] || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {c.revisions.length}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteConcept(c.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        aria-label={`${c.label} sil`}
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
      )}

      {/* Layers 1 & 3: Working + Episodic Experience Memory */}
      {subTab === 'deneyim' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-4">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Kısa Süreli Hafıza
            </h3>
            <div className="text-sm text-slate-600 dark:text-slate-400 space-y-2.5">
              <div className="flex justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <span>Aktif zamir odağı</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  {state.lastReferentId ? state.concepts[state.lastReferentId]?.label || state.lastReferentId : 'Yok'}
                </span>
              </div>
              <div className="flex justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <span>Son konuşma adedi</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {state.messages.length}
                </span>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Son aktif konular
                </div>
                <p className="text-xs font-mono text-slate-700 dark:text-slate-300">
                  {state.lastTopicIds.map((id) => state.concepts[id]?.label || id).join(' · ') || '—'}
                </p>
              </div>
            </div>
          </section>

          <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Deneyim Hafızası (Hatalar, Düzeltmeler, Araştırmalar)
            </h3>
            {state.experiences.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6">
                Henüz kaydedilmiş deneyim yok. Laboratuvarda test çalıştırdığınızda veya bir çelişki
                çözdüğünüzde buraya kaydedilir.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                {[...state.experiences].reverse().map((exp) => (
                  <div key={exp.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {exp.summary}
                      </div>
                      <div className="mt-1 font-mono text-slate-500 dark:text-slate-400">
                        {exp.kind} · {new Date(exp.timestamp).toLocaleString('tr-TR')}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-[11px] shrink-0 ${
                        exp.resolved ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {exp.resolved ? 'Çözüldü' : 'Açık'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Layer 4: Procedural Rules, Manual Teaching & Knowledge Packs */}
      {subTab === 'egitim' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Kaynaklı Bilgi Ekle
              </h3>
              <form onSubmit={handleManualSubmit} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={src}
                    onChange={(e) => setSrc(e.target.value)}
                    placeholder="Kavram"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
                  />
                  <select
                    value={rel}
                    onChange={(e) => setRel(e.target.value as RelationType)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
                  >
                    {Object.entries(RELATION_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={tgt}
                    onChange={(e) => setTgt(e.target.value)}
                    placeholder="Hedef"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Kanıt / açıklama cümlesi"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-[#38BDF8] dark:text-[#090C11] text-xs font-semibold cursor-pointer"
                >
                  Hafızaya Ekle
                </button>
              </form>
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Toplu Metin Öğret
              </h3>
              <form onSubmit={handleBulkSubmit} className="mt-4 space-y-3">
                <textarea
                  rows={3}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder="Ders notu veya metin yapıştırın..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] p-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8] resize-none"
                />
                <button
                  type="submit"
                  disabled={!bulkText.trim()}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-[#38BDF8] dark:text-[#090C11] text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Metni İşle
                </button>
              </form>
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Davranış Hafızası (Özel Tepki Kuralları)
            </h3>
            <form onSubmit={handleRuleSubmit} className="mt-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={ruleTrigger}
                onChange={(e) => setRuleTrigger(e.target.value)}
                placeholder="Tetikleyici"
                className="sm:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={ruleReply}
                onChange={(e) => setRuleReply(e.target.value)}
                placeholder="Verilecek yanıt"
                className="sm:col-span-6 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={!ruleTrigger.trim() || !ruleReply.trim()}
                className="sm:col-span-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold disabled:opacity-40 cursor-pointer py-2"
              >
                Kural Ekle
              </button>
            </form>

            {state.rules.length > 0 && (
              <div className="mt-4 divide-y divide-slate-200/70 dark:divide-slate-800">
                {state.rules.map((r) => (
                  <div key={r.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono text-[#D9822B] dark:text-[#E8A849]">{r.trigger}</span>
                      <span className="mx-2 text-slate-400">→</span>
                      <span className="text-slate-700 dark:text-slate-300">{r.responses.join(' / ')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteRule(r.id)}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label="Kuralı sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {KNOWLEDGE_PACKS.map((pack) => {
              const installed = state.installedPacks.includes(pack.id);
              return (
                <div
                  key={pack.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                      {pack.name}
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{pack.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={installed}
                    onClick={() => {
                      const res = onInstallPack(pack.id);
                      setStatusNote(`${pack.name}: +${res.addedConcepts} kavram, +${res.addedEdges} yol`);
                    }}
                    className="w-full py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    <span>{installed ? 'Yüklendi' : 'Ağa Ekle'}</span>
                  </button>
                </div>
              );
            })}
          </section>
        </div>
      )}

      {/* Offline Autonomous Research Mode */}
      {subTab === 'arastirma' && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Çevrimdışı Araştırma Modu
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Konu başlığı ve notlarınızı (veya `.txt` / `.md` dosyanızı) verin; Koza alt başlıkları,
              bilinmeyen kavramları, sınanabilir hipotezleri ve çelişkileri raporlar.
            </p>

            <form onSubmit={handleResearchSubmit} className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={resTopic}
                  onChange={(e) => setResTopic(e.target.value)}
                  placeholder="Araştırma konusu (ör. Kara Delikler)"
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => researchFileRef.current?.click()}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Dosya Yükle (.txt / .md)
                </button>
                <input
                  ref={researchFileRef}
                  type="file"
                  accept=".txt,.md,text/plain"
                  onChange={handleResearchFile}
                  className="hidden"
                />
              </div>
              <textarea
                rows={4}
                value={resText}
                onChange={(e) => setResText(e.target.value)}
                placeholder="İncelenecek kaynak metnini buraya yapıştırın..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] p-3 text-xs text-slate-900 dark:text-slate-100 resize-none"
              />
              <button
                type="submit"
                disabled={!resText.trim()}
                className="px-4 py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                Kaynağı İncele ve Raporla
              </button>
            </form>
          </section>

          {state.researchReports.length > 0 && (
            <div className="space-y-4">
              {[...state.researchReports].reverse().map((rep) => (
                <article
                  key={rep.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      {rep.topic}
                    </h4>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {new Date(rep.timestamp).toLocaleString('tr-TR')} · {rep.sourceExcerptCount} cümle
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{rep.summary}</p>
                  {rep.subtopics.length > 0 && (
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      Alt başlıklar: {rep.subtopics.join(' · ')}
                    </div>
                  )}
                  {rep.unknownConcepts.length > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-medium">Yeni kavramlar: </span>
                      {rep.unknownConcepts.join(', ')}
                    </div>
                  )}
                  {rep.candidateHypotheses.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5">
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        Çıkarılan hipotezler (sınanmadan kesin kabul edilmez)
                      </div>
                      {rep.candidateHypotheses.map((h, i) => (
                        <div key={i} className="text-xs font-mono text-[#0284C7] dark:text-[#7DD3FC]">
                          {h.source} — {RELATION_LABELS[h.relation]} — {h.target}
                        </div>
                      ))}
                    </div>
                  )}
                  {rep.contradictionsFound.length > 0 && (
                    <div className="text-xs text-rose-600 dark:text-rose-400">
                      Çelişki uyarısı: {rep.contradictionsFound.join(' ')}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Versioned IndexedDB Snapshots & Export/Import */}
      {subTab === 'surum' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Hafıza Sürüm Geçmişi ve Yedekler
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                IndexedDB üzerinde sürümlenmiş anlık yedekler tutabilir ve dilediğiniz an geri dönebilirsiniz.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON İndir</span>
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>JSON Yükle</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                onChange={handleImportChange}
                className="hidden"
              />
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onCreateSnapshot(snapLabel);
              setSnapLabel('');
              setStatusNote('Anlık hafıza sürümü kaydedildi.');
            }}
            className="flex flex-wrap items-center gap-2.5"
          >
            <input
              type="text"
              value={snapLabel}
              onChange={(e) => setSnapLabel(e.target.value)}
              placeholder="Sürüm adı (ör. Fotosentez eğitimi öncesi)"
              className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Anlık Sürüm Kaydet</span>
            </button>
          </form>

          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {snapshots.length === 0 ? (
              <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                Henüz kayıtlı sürüm yok. Yukarıdan ilk anlık yedeğinizi alabilirsiniz.
              </p>
            ) : (
              snapshots.map((sn) => (
                <div key={sn.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{sn.label}</div>
                    <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                      {new Date(sn.timestamp).toLocaleString('tr-TR')} · {sn.conceptCount} kavram ·{' '}
                      {sn.verifiedCount} doğrulanmış · %{sn.accuracyPercent} test doğruluğu
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void onRestoreSnapshot(sn.id)}
                      className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] cursor-pointer"
                    >
                      Geri Yükle
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteSnapshot(sn.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label="Sürümü sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
            {confirmMode !== 'none' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (confirmMode === 'blank') {
                      onStartBlank();
                      setStatusNote('Boş zihin başlatıldı (0 kavram).');
                    } else {
                      onResetState();
                      setStatusNote('Çekirdek hafıza ile yeniden başlatıldı.');
                    }
                    setConfirmMode('none');
                  }}
                  className="px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-medium cursor-pointer"
                >
                  {confirmMode === 'blank' ? 'Boş Başlat' : 'Sıfırla'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmMode('none')}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Vazgeç
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmMode('blank')}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Boş Zihin Başlat
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmMode('reset')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-500 hover:text-rose-500 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Çekirdeğe Sıfırla</span>
                </button>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
