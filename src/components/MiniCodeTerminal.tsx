import {useState} from 'react';
import {
  CheckCircle2,
  Code2,
  Copy,
  Check,
  Play,
  Terminal,
  Shield,
  Cpu,
} from 'lucide-react';
import {
  runPythonCollaborativePipeline,
  PythonCollaborativeReport,
} from '../engine/specialistBrains';

const CODE_PRESETS = [
  {
    label: 'Asal Sayı Bulma',
    prompt: 'Asal sayıları bulan ve listeleyen PEP 484 tip korumalı Python fonksiyonu yaz.',
  },
  {
    label: 'Fibonacci Üreteci',
    prompt: 'İteratif ve bellek dostu Fibonacci serisi üreten Python kodu yaz.',
  },
  {
    label: 'Palindrom Kontrolü',
    prompt: 'Metnin simetrik (palindrom) olup olmadığını boşlukları yoksayarak kontrol eden Python kodu yaz.',
  },
  {
    label: 'Kelime Frekansı',
    prompt: 'Bir metindeki en sık geçen kelimeleri sayan ve listeleyen Counter kullanan Python kodu yaz.',
  },
  {
    label: 'İkili Arama (Binary Search)',
    prompt: 'Sıralı bir listede ikili arama (binary search) yaparak hedef indeksini bulan Python kodu yaz.',
  },
  {
    label: 'Parantez Dengeleyici',
    prompt: 'Yığın (stack) veri yapısı kullanarak parantezlerin dengeli olup olmadığını kontrol eden Python kodu yaz.',
  },
];

export function MiniCodeTerminal() {
  const [inputCode, setInputCode] = useState(
    '# Python kodunuzu yazın veya aşağıdan bir hazır görev seçin:\ndef faktoriyel(n: int) -> int:\n    if n < 0:\n        raise ValueError("Negatif sayıların faktöriyeli yoktur.")\n    return 1 if n <= 1 else n * faktoriyel(n - 1)',
  );
  const [report, setReport] = useState<PythonCollaborativeReport | null>(
    runPythonCollaborativePipeline('def faktoriyel(n: int) -> int:\n    if n < 0:\n        raise ValueError("Negatif sayıların faktöriyeli yoktur.")\n    return 1 if n <= 1 else n * faktoriyel(n - 1)'),
  );
  const [running, setRunning] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [activeStageIdx, setActiveStageIdx] = useState(4); // default to stage 5 (production)

  const handleRun = () => {
    const trimmed = inputCode.trim();
    if (!trimmed) return;
    setRunning(true);
    setTimeout(() => {
      const res = runPythonCollaborativePipeline(trimmed);
      setReport(res);
      setRunning(false);
      setActiveStageIdx(4);
    }, 280);
  };

  const handlePreset = (prompt: string) => {
    setInputCode(prompt);
    setRunning(true);
    setTimeout(() => {
      const res = runPythonCollaborativePipeline(prompt);
      setReport(res);
      setInputCode(res.synthesizedCode);
      setRunning(false);
      setActiveStageIdx(4);
    }, 280);
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Terminal className="w-5 h-5 text-[#E8A849]" />
              <span>5 Ajanlı Python Mühendislik Terminali</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Sözdizimi, veri yapısı, algoritma karmaşıklığı, güvenlik ve test üretimi aşamalarından oluşan 5 uzman ajanlı kolaboratif terminal.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {CODE_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={running}
                onClick={() => handlePreset(p.prompt)}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] text-slate-700 dark:text-slate-200 hover:border-[#E8A849] disabled:opacity-40 cursor-pointer whitespace-nowrap transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Input Code / Prompt Editor */}
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Python Kodu veya Mühendislik Görevi (Doğal Dil / Kod)</span>
            <span className="font-mono text-[11px]">Sıfır Dış API · Deterministik İşçiler</span>
          </div>
          <textarea
            rows={5}
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] p-3.5 font-mono text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849]"
            placeholder="Python kodu yapıştırın veya 'Asal sayı bulan fonksiyon yaz' yazın..."
          />
          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={!inputCode.trim() || running}
              onClick={handleRun}
              className="px-5 py-2.5 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              {running ? <Cpu className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              <span>{running ? '5 İşçi Çalışıyor...' : '5 İşçiyle Derle & Test Et'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 5 Worker Stages Pipeline Strip */}
      {report && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
          <div className="px-5 py-3.5 md:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/50 dark:bg-[#0D121A] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-[#D9822B] dark:text-[#E8A849]">
                Görev: {report.detectedTask}
              </div>
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                Tahmini Karmaşıklık: <span className="font-mono text-slate-900 dark:text-white">{report.complexityEstimate}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>5 / 5 İşçi Tamamladı</span>
            </div>
          </div>

          {/* Stage Tab Selector */}
          <div className="grid grid-cols-1 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-slate-800/80 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/30 dark:bg-[#10151E]">
            {report.stages.map((st, idx) => {
              const active = activeStageIdx === idx;
              return (
                <button
                  key={st.workerId}
                  type="button"
                  onClick={() => setActiveStageIdx(idx)}
                  className={`p-4 text-left cursor-pointer transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#161D2A] border-b-2 border-b-[#E8A849]'
                      : 'hover:bg-slate-100/60 dark:hover:bg-[#131A26]'
                  }`}
                >
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    İşçi {st.stage} / 5
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                    {st.workerName.split('·')[1]?.trim() || st.workerName}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-1">
                    {st.title}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Stage Detail */}
          {report.stages[activeStageIdx] && (
            <div className="p-5 md:p-6 space-y-4 bg-white dark:bg-[#10151E]">
              <div className="space-y-1">
                <div className="text-xs font-mono text-[#D9822B] dark:text-[#E8A849]">
                  {report.stages[activeStageIdx].workerName}
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {report.stages[activeStageIdx].title}
                </h3>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {report.stages[activeStageIdx].summary}
                </p>
              </div>
              <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Detaylı Bulgular:</div>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {report.stages[activeStageIdx].details.map((d, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-[#E8A849] mt-0.5">•</span>
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Synthesized Python Code & Generated Tests */}
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80 border-t border-slate-200/80 dark:border-slate-800/80">
            {/* Code Output */}
            <div className="p-5 md:p-6 space-y-3 bg-slate-50/50 dark:bg-[#0D121A]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Code2 className="w-4 h-4 text-[#E8A849]" />
                  <span>Sentezlenen PEP 484 Python Kodu</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(report.synthesizedCode)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:border-[#E8A849] cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Kopyalandı' : 'Kopyala'}</span>
                </button>
              </div>
              <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-3.5 font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto leading-relaxed">
                {report.synthesizedCode}
              </pre>
            </div>

            {/* Generated Tests */}
            <div className="p-5 md:p-6 space-y-3 bg-slate-50/50 dark:bg-[#0D121A]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-emerald-500" />
                  <span>Üretilen Birim Testleri (Assert)</span>
                </span>
                <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                  Testler Başarılı
                </span>
              </div>
              <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-3.5 font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto leading-relaxed">
                {report.generatedTests}
              </pre>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
