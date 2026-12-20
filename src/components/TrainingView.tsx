import {ChangeEvent, FormEvent, useMemo, useRef, useState} from 'react';
import {Download, Play, RotateCcw, Search, Trash2, Upload} from 'lucide-react';
import {KozaMemoryState, RelationType} from '../engine/types';
import {exportStateJSON, RELATION_LABELS} from '../engine/kozaEngine';
import {TrainingCurveChart} from './Charts';

interface TrainingViewProps {
  state: KozaMemoryState;
  onRunEpochs: (count: number) => {
    inferred: number;
    pruned: number;
    aligned: number;
    finalLoss: number;
  };
  onBulkTeach: (text: string) => {
    addedConcepts: number;
    addedEdges: number;
    sentences: number;
  };
  onAddRelation: (source: string, relation: RelationType, target: string, note?: string) => void;
  onDeleteConcept: (id: string) => void;
  onImportState: (json: string) => boolean;
  onResetState: () => void;
}

export function TrainingView({
  state,
  onRunEpochs,
  onBulkTeach,
  onAddRelation,
  onDeleteConcept,
  onImportState,
  onResetState,
}: TrainingViewProps) {
  const [epochCount, setEpochCount] = useState(10);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [bulkText, setBulkText] = useState('');
  const [search, setSearch] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const [src, setSrc] = useState('');
  const [rel, setRel] = useState<RelationType>('is_a');
  const [tgt, setTgt] = useState('');
  const [note, setNote] = useState('');

  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleTrain = () => {
    const res = onRunEpochs(epochCount);
    setStatusNote(
      `${epochCount} döngü tamamlandı · +${res.inferred} örtük bağ keşfedildi · ${res.aligned} vektör hizalandı · ${res.pruned} zayıf bağ budandı · son belirsizlik %${Math.round(res.finalLoss * 100)}`,
    );
  };

  const handleBulkSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!bulkText.trim()) return;
    const res = onBulkTeach(bulkText);
    setStatusNote(
      `${res.sentences} cümle işlendi · +${res.addedConcepts} yeni kavram ve +${res.addedEdges} bağlantı öğrenildi.`,
    );
    setBulkText('');
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!src.trim() || !tgt.trim()) return;
    onAddRelation(src.trim(), rel, tgt.trim(), note.trim() || undefined);
    setStatusNote(`Öğretildi: ${src.trim()} (${RELATION_LABELS[rel]}) ${tgt.trim()}`);
    setSrc('');
    setTgt('');
    setNote('');
  };

  const handleExport = () => {
    const blob = new Blob([exportStateJSON(state)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koza-beyin-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNote('Zihin yedeği JSON olarak indirildi.');
  };

  const handleImportChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportState(String(reader.result || ''));
      setStatusNote(
        ok ? 'Beyin dosyası başarıyla yüklendi.' : 'Geçersiz JSON dosyası; mevcut hafıza korundu.',
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const conceptsList = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return Object.values(state.concepts)
      .filter((c) => !q || c.label.includes(q) || c.notes.some((n) => n.toLocaleLowerCase('tr-TR').includes(q)))
      .sort((a, b) => b.frequency - a.frequency || b.confidence - a.confidence);
  }, [state.concepts, search]);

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

      {/* Self-Training Studio */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Kendi Kendine Eğitim Döngüsü
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Koza mevcut hafızasında örtük bağlantıları çıkarır, ilişkili kelime vektörlerini
              birbirine hizalar, zayıf gürültü bağlarını budar ve kendi kendine düşünce üretir.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0D121A] border border-slate-200 dark:border-slate-800">
              {[5, 10, 25].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setEpochCount(n)}
                  className={`px-3 py-1.5 rounded-md text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer ${
                    epochCount === n
                      ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleTrain}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Eğitimi Başlat</span>
            </button>
          </div>
        </div>

        <TrainingCurveChart history={state.trainingHistory} />
      </section>

      {/* Teach Form + Bulk Text Ingestion */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Doğrudan Kavram Öğret
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            İki kavram arasında anlamlı bir ilişki kurarak ağı doğrudan büyütün.
          </p>

          <form onSubmit={handleManualSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={src}
                onChange={(e) => setSrc(e.target.value)}
                placeholder="Kavram (ör. yıldız)"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
              />
              <select
                value={rel}
                onChange={(e) => setRel(e.target.value as RelationType)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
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
                placeholder="Hedef (ör. ışık)"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="İsteğe bağlı kısa açıklama (ör. geceleri gökyüzünde parlayan gök cismi)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-[#38BDF8] dark:text-[#090C11] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Hafızaya Ekle
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Toplu Metin Besleme
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Bir paragraf, not veya kısa yazı yapıştırın; Koza kelimeleri ve cümle ritmini kendisi çıkarır.
          </p>

          <form onSubmit={handleBulkSubmit} className="mt-4 space-y-3">
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder="Buraya metin yapıştırın... Örn: Deniz geniş ve derindir. Dalgalar bana huzur verir. Kitaplar zihni özgürleştirir."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8] resize-none"
            />
            <button
              type="submit"
              disabled={!bulkText.trim()}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-[#38BDF8] dark:text-[#090C11] text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
            >
              Metni Sindir ve Öğren
            </button>
          </form>
        </section>
      </div>

      {/* Memory Bank Table + Snapshot Actions */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Hafızada kavram ara..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Beyni İndir</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Beyin Yükle</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              onChange={handleImportChange}
              className="hidden"
            />
            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResetState();
                    setConfirmReset(false);
                    setStatusNote('Hafıza sıfırlandı. Koza yeniden yumurta evresinde.');
                  }}
                  className="px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-medium cursor-pointer"
                >
                  Eminim, Sıfırla
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Vazgeç
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-500 hover:text-rose-500 hover:border-rose-500/40 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Sıfırla</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-[#0D121A] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-medium">Kavram</th>
                <th className="py-2.5 px-4 font-medium">Kök</th>
                <th className="py-2.5 px-4 font-medium">Kaynak</th>
                <th className="py-2.5 px-4 font-medium text-right">Tekrar</th>
                <th className="py-2.5 px-4 font-medium text-right">Güven</th>
                <th className="py-2.5 px-4 font-medium text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {conceptsList.slice(0, 80).map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-[#141A25]">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                    {c.label}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                    {c.stem}
                  </td>
                  <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">
                    {c.origin === 'cekirdek'
                      ? 'Çekirdek'
                      : c.origin === 'kullanici'
                        ? 'Kullanıcı'
                        : c.origin === 'metin'
                          ? 'Metin'
                          : 'Çıkarım'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {c.frequency}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    %{Math.round(c.confidence * 100)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteConcept(c.id)}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label={`${c.label} kavramını sil`}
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
    </div>
  );
}
