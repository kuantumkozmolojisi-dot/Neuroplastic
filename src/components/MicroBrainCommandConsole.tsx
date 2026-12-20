import {FormEvent, useState} from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  Copy,
  Layers,
  Play,
  Plus,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';
import {
  buildMicroAgentCodeBlueprint,
  CHIEF_FOREMEN,
  CORE_MICRO_AGENTS,
  FIELD_FOREMEN,
  HierarchyExecutionReport,
  HierarchyTaskMode,
  MicroBrainAgent,
  MicroSkillId,
  SKILL_LABELS,
  SUPREME_COMMANDER,
} from '../engine/microBrainHierarchy';

interface MicroBrainCommandConsoleProps {
  customAgents: MicroBrainAgent[];
  reports: HierarchyExecutionReport[];
  onRunHierarchy: (
    input: string,
    selectedWorkerIds?: string[],
    mode?: HierarchyTaskMode,
  ) => void;
  onSpawnMicroAgent: (params: {
    name: string;
    specialty: string;
    mission: string;
    skills: MicroSkillId[];
  }) => void;
  onDeleteMicroAgent: (agentId: string) => void;
}

const MODE_OPTIONS: Array<{id: HierarchyTaskMode; label: string; hint: string}> = [
  {id: 'auto', label: 'Otomatik Yönlendirme', hint: 'Üst Başkan işin türüne göre ekibi seçer'},
  {id: 'grammar_az', label: 'Türkçe A–Z Dil Bilgisi', hint: 'Hece, ses olayı, kök/ek ve cümle ögeleri'},
  {id: 'python_5team', label: 'Python 5’li Takım', hint: '5 Python işçisi sırayla birbirini tamamlar'},
  {id: 'hard_multi', label: 'Zor Çoklu-Ajan Görevi', hint: 'İki şef ve tüm birimler birlikte çalışır'},
];

const QUICK_PROMPTS: Array<{label: string; mode: HierarchyTaskMode; text: string}> = [
  {
    label: 'A–Z Dil Bilgisi Örneği',
    mode: 'grammar_az',
    text: 'Öğrencilerimiz kütüphanedeki kitaplıklardan bilgileri dikkatle inceliyorlar.',
  },
  {
    label: 'Python Asal Sayı Görevi (5 İşçi)',
    mode: 'python_5team',
    text: 'Liste içindeki asal sayıları bulan hızlı ve testli bir Python fonksiyonu yaz.',
  },
  {
    label: 'Python Kod Denetimi (5 İşçi)',
    mode: 'python_5team',
    text: 'def topla(sayilar=[]):\n    toplam = 0\n    for x in sayilar:\n        if x != None:\n            toplam += x\n    return toplam',
  },
  {
    label: 'Zor Çoklu Bilim & Hesap',
    mode: 'hard_multi',
    text: 'Nöroplastisite tekrarla sinaptik bağlantıları güçlendirir; (128 * 4) + (96 / 3) - 18 işlem sonucunu doğrula.',
  },
];

const SKILL_PRESETS: Array<{label: string; skills: MicroSkillId[]; specialty: string}> = [
  {
    label: 'Türkçe Dil Bilgisi (A–Z)',
    specialty: 'Türkçe Ek, Ses Olayı ve Cümle Ögeleri',
    skills: ['dil_az', 'dil_cumle', 'dil'],
  },
  {
    label: 'Python Mühendislik',
    specialty: 'Python Sözdizimi, Hata Denetimi ve Test',
    skills: ['py_sozdizimi', 'py_veri', 'py_guvenlik', 'py_uretim'],
  },
  {
    label: 'Matematik & Doğrulama',
    specialty: 'Güvenli Hesaplama ve Çelişki Kontrolü',
    skills: ['hesap', 'yurutme', 'dogrulama'],
  },
];

export function MicroBrainCommandConsole({
  customAgents,
  reports,
  onRunHierarchy,
  onSpawnMicroAgent,
  onDeleteMicroAgent,
}: MicroBrainCommandConsoleProps) {
  const [subTab, setSubTab] = useState<'command' | 'org' | 'studio'>('command');
  const [taskInput, setTaskInput] = useState('');
  const [taskMode, setTaskMode] = useState<HierarchyTaskMode>('auto');
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([]);
  const [codePreviewId, setCodePreviewId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Worker Studio State
  const [agentName, setAgentName] = useState('');
  const [agentSpecialty, setAgentSpecialty] = useState('');
  const [agentMission, setAgentMission] = useState('');
  const [agentSkills, setAgentSkills] = useState<MicroSkillId[]>(['dil_az', 'dil_cumle']);

  const allWorkers = [...customAgents, ...CORE_MICRO_AGENTS];
  const latestReport = reports[0] || null;
  const inspectedWorker = codePreviewId ? allWorkers.find((w) => w.id === codePreviewId) || null : null;

  const toggleSkill = (sk: MicroSkillId) => {
    setAgentSkills((prev) =>
      prev.includes(sk) ? (prev.length > 1 ? prev.filter((x) => x !== sk) : prev) : [...prev, sk],
    );
  };

  const toggleWorkerPick = (id: string) => {
    setSelectedWorkerIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDispatch = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = taskInput.trim();
    if (!cleaned) return;
    onRunHierarchy(
      cleaned,
      selectedWorkerIds.length > 0 ? selectedWorkerIds : undefined,
      taskMode,
    );
  };

  const handleSpawn = (e: FormEvent) => {
    e.preventDefault();
    if (agentName.trim().length < 2) return;
    onSpawnMicroAgent({
      name: agentName.trim(),
      specialty: agentSpecialty.trim() || 'Özel Küçük Zeka',
      mission: agentMission.trim() || 'Verilen girdiyi sıfır dış API ile bağımsız çözer.',
      skills: agentSkills,
    });
    setAgentName('');
    setAgentSpecialty('');
    setAgentMission('');
    setAgentSkills(['dil_az', 'dil_cumle']);
    setSubTab('org');
  };

  const handleCopyPython = async (code: string, tests: string) => {
    try {
      await navigator.clipboard.writeText(`${code}\n\n${tests}`);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact 4-Tier Pyramid Header & Summary Strip */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] overflow-hidden">
        <div className="p-5 md:p-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800/80">
          <div>
            <h1 className="font-display text-xl md:text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
              Özerk Ajan Piramidi
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Sıfır dış API ile çalışan 4 katmanlı hiyerarşi · her işçi yalnızca kendi kod zekâsıyla görev alır ve gerektiğinde birbirini tamamlar.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200/80 dark:border-slate-800">
            {[
              {id: 'command' as const, label: 'Komuta & Çıktı', icon: Terminal},
              {id: 'org' as const, label: `Teşkilat (${allWorkers.length})`, icon: Layers},
              {id: 'studio' as const, label: 'Yeni İşçi Üret', icon: Plus},
            ].map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#161D2A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Single-Elevation 4-Column Tier Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80 text-xs">
          <div className="px-5 py-3.5">
            <div className="text-slate-500 dark:text-slate-400">Katman 1 · Ustabaşının Başının Başı</div>
            <div className="mt-1 font-semibold text-slate-900 dark:text-white tabular-nums">
              1 Büyük Zihin Başkanı
            </div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-slate-500 dark:text-slate-400">Katman 2 · Ustabaşının Başı</div>
            <div className="mt-1 font-semibold text-slate-900 dark:text-white tabular-nums">
              {CHIEF_FOREMEN.length} Şef Usta Başı
            </div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-slate-500 dark:text-slate-400">Katman 3 · Saha Yönetimi</div>
            <div className="mt-1 font-semibold text-slate-900 dark:text-white tabular-nums">
              {FIELD_FOREMEN.length} Uzman Usta Başı
            </div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-slate-500 dark:text-slate-400">Katman 4 · Özerk İşçiler</div>
            <div className="mt-1 font-semibold text-slate-900 dark:text-white tabular-nums">
              {allWorkers.length} İşçi (2 Dil · 5 Python · 6 Biliş)
            </div>
          </div>
        </div>
      </section>

      {subTab === 'command' && (
        <div className="space-y-6">
          {/* Clean Command Input Panel */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6 space-y-4">
            <form onSubmit={handleDispatch} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-semibold text-slate-900 dark:text-white">
                  Görev, Türkçe Cümle veya Python İsteği / Kodu Ver
                </label>
                {selectedWorkerIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedWorkerIds([])}
                    className="text-xs text-[#D9822B] dark:text-[#E8A849] hover:underline cursor-pointer"
                  >
                    Seçili özel ekip: {selectedWorkerIds.length} işçi (Temizle)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {MODE_OPTIONS.map((m) => {
                  const active = taskMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTaskMode(m.id)}
                      className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'border-[#E8A849] bg-[#E8A849]/[0.08] text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{m.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {m.hint}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col md:flex-row gap-3">
                <textarea
                  rows={2}
                  value={taskInput}
                  onChange={(e) => setTaskInput(e.target.value)}
                  placeholder='Örn: "Öğrencilerimiz kütüphaneden kitapları ödünç aldılar" veya "Asal sayıları bulan Python fonksiyonu yaz"...'
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849] font-sans resize-y"
                />
                <button
                  type="submit"
                  disabled={!taskInput.trim()}
                  className="md:w-44 h-11 md:h-auto px-5 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 transition-colors"
                >
                  <Play className="w-4 h-4" />
                  <span>Görevi Başlat</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
                <span>Hızlı dene:</span>
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => {
                      setTaskMode(q.mode);
                      setTaskInput(q.text);
                    }}
                    className="text-slate-700 dark:text-slate-300 hover:text-[#D9822B] dark:hover:text-[#E8A849] underline-offset-4 hover:underline cursor-pointer"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </form>
          </section>

          {/* Latest Hierarchical Output */}
          {latestReport ? (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6 space-y-6">
              {/* Executive Verdict */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800/80">
                <div className="space-y-1 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>{latestReport.president.commanderName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{latestReport.pyramid.dispatchedChiefs.length} Şef</span>
                    <span aria-hidden="true">·</span>
                    <span>{latestReport.pyramid.dispatchedForemen.length} Usta Başı</span>
                    <span aria-hidden="true">·</span>
                    <span>{latestReport.foreman.dispatchedWorkers} İşçi</span>
                    <span aria-hidden="true">·</span>
                    <span>{latestReport.totalDurationMs} ms</span>
                  </div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {latestReport.inputMaterial}
                  </h2>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                    {latestReport.president.verdictSummary}
                  </p>
                </div>

                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Ortalama Güven</div>
                  <div className="text-xl font-semibold text-emerald-600 dark:text-emerald-400">
                    %{latestReport.overallConfidence}
                  </div>
                </div>
              </div>

              {/* A-to-Z Turkish Grammar Structured Result Table */}
              {latestReport.grammarReport && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#E8A849]" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Türkçe A’dan Z’ye Dil Bilgisi Çözümlemesi
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {latestReport.grammarReport.sentenceType}
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                          <th className="py-2.5 px-3 font-medium">Sözcük</th>
                          <th className="py-2.5 px-3 font-medium">Heceleme</th>
                          <th className="py-2.5 px-3 font-medium">Kök & Tür</th>
                          <th className="py-2.5 px-3 font-medium">Yapım & Çekim Ekleri</th>
                          <th className="py-2.5 px-3 font-medium">Ünlü Uyumu & Ses Olayları</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                        {latestReport.grammarReport.words.map((w, idx) => (
                          <tr key={`${w.word}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                            <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                              {w.word}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {w.syllables.join(' - ')}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                              <span className="font-medium text-slate-900 dark:text-white">{w.root}</span>
                              <span className="text-slate-400"> · {w.wordType}</span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                              {[...w.derivationalSuffixes, ...w.inflectionalSuffixes].length > 0
                                ? [...w.derivationalSuffixes, ...w.inflectionalSuffixes].join(' · ')
                                : 'Yalın kök'}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                              <div>{w.harmonySummary}</div>
                              <div className="text-[11px] text-slate-500">{w.soundEvents.join(' · ')}</div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Sentence Elements & Spelling */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs pt-1">
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                      <div className="font-semibold text-slate-900 dark:text-white">Cümlenin Ögeleri</div>
                      <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                        {latestReport.grammarReport.sentenceElements.map((el, i) => (
                          <div key={i} className="py-1.5 flex items-baseline justify-between gap-3">
                            <span className="font-medium text-slate-900 dark:text-white">
                              {el.role}: <span className="text-[#D9822B] dark:text-[#E8A849]">{el.phrase}</span>
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 text-right">
                              {el.reason}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                      <div className="font-semibold text-slate-900 dark:text-white">İmla & Noktalama Denetimi</div>
                      <ul className="space-y-1.5 text-slate-600 dark:text-slate-300">
                        {latestReport.grammarReport.spellingNotes.map((n, i) => (
                          <li key={i}>• {n}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {/* 5-Stage Collaborative Python Engineering Result */}
              {latestReport.pythonReport && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Code2 className="w-4 h-4 text-[#38BDF8]" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        5’li Tamamlayıcı Python Mühendislik Hattı — {latestReport.pythonReport.detectedTask}
                      </h3>
                    </div>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      {latestReport.pythonReport.complexityEstimate}
                    </span>
                  </div>

                  {/* Sequential 5-Worker Chain */}
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 text-xs">
                    {latestReport.pythonReport.stages.map((st) => (
                      <div
                        key={st.stage}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] p-3 space-y-1.5"
                      >
                        <div className="font-mono text-[11px] text-[#0284C7] dark:text-[#7DD3FC]">
                          Aşama {st.stage}/5
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                          {st.title}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                          {st.summary}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Clean Copyable Output Code & Assert Tests */}
                  <div className="rounded-lg border border-slate-300 dark:border-slate-800 bg-[#0B0F17] text-slate-100 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-300">
                        Python 5 · Sentezlenmiş Kod & Birim Testleri
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyPython(
                            latestReport.pythonReport!.synthesizedCode,
                            latestReport.pythonReport!.generatedTests,
                          )
                        }
                        className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white cursor-pointer"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCode ? 'Kopyalandı' : 'Kodu Kopyala'}</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
                      <pre className="lg:col-span-7 p-4 text-xs font-mono overflow-x-auto leading-relaxed text-emerald-300">
                        {latestReport.pythonReport.synthesizedCode}
                      </pre>
                      <pre className="lg:col-span-5 p-4 text-xs font-mono overflow-x-auto leading-relaxed text-sky-300 bg-[#090D14]">
                        {latestReport.pythonReport.generatedTests}
                      </pre>
                    </div>
                  </div>
                </div>
              )}

              {/* Dispatched Work Orders & Handoffs */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Katmanlar Arası İş Emirleri ({latestReport.foreman.dispatchedWorkers})
                  </h3>
                  {latestReport.pyramid.handoffs.length > 0 && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Ekip devirleri: {latestReport.pyramid.handoffs.length} ardışık teslim
                    </span>
                  )}
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                  {latestReport.foreman.workOrders.map((wo) => (
                    <div key={`${wo.orderNo}-${wo.workerId}`} className="p-4 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-slate-400">#{wo.orderNo}</span>
                          <span>{wo.workerName}</span>
                          {wo.handoffFrom && (
                            <span className="inline-flex items-center gap-1 font-normal text-slate-500 dark:text-slate-400">
                              <ArrowRight className="w-3 h-3" />
                              <span>devraldı: {wo.handoffFrom}</span>
                            </span>
                          )}
                        </div>
                        <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {wo.chiefName} · {wo.foremanName} ·{' '}
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            %{wo.confidence}
                          </span>
                        </div>
                      </div>
                      <ul className="space-y-1 text-slate-600 dark:text-slate-300 pl-1">
                        {wo.findings.map((f, idx) => (
                          <li key={idx}>• {f}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Yukarıdan bir Türkçe cümle, Python isteği/kodu veya karmaşık görev verin; 1 Başkomutan → 2 Şef Usta Başı → 5 Saha Usta Başı → {allWorkers.length} İşçi hattı canlı raporu burada oluştursun.
            </section>
          )}
        </div>
      )}

      {subTab === 'org' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-[#E8A849]" />
                <span>4 Katmanlı Komuta Zinciri (1 · 2 · 5 · {allWorkers.length})</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Kutucuklardan kendi özel 2’li, 3’lü veya 5’li işçi takımını işaretleyebilir ya da herhangi bir işçinin yerel kod çekirdeğini inceleyebilirsin.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('studio')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yeni İşçi Üret</span>
            </button>
          </div>

          {/* Tier 1: Supreme Commander */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">{SUPREME_COMMANDER.roleTitle}</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
              {SUPREME_COMMANDER.name}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{SUPREME_COMMANDER.mission}</p>
          </div>

          {/* Tier 2 -> Tier 3 -> Tier 4 Grouped by Chief Foremen */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {CHIEF_FOREMEN.map((chief) => {
              const unitForemen = FIELD_FOREMEN.filter((f) => f.chiefId === chief.id);
              return (
                <div key={chief.id} className="space-y-4">
                  <div className="pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-mono text-[#0284C7] dark:text-[#7DD3FC]">
                      {chief.title}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {chief.name}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{chief.division}</p>
                  </div>

                  <div className="space-y-4">
                    {unitForemen.map((fm) => {
                      const unitWorkers = allWorkers.filter((w) => w.foremanId === fm.id);
                      return (
                        <div
                          key={fm.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden"
                        >
                          <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                {fm.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {fm.specialty}
                              </div>
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              {unitWorkers.length} işçi
                            </span>
                          </div>

                          <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                            {unitWorkers.map((worker) => {
                              const picked = selectedWorkerIds.includes(worker.id);
                              return (
                                <div
                                  key={worker.id}
                                  className={`px-4 py-3 text-xs transition-colors ${
                                    picked ? 'bg-[#E8A849]/[0.07]' : ''
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={picked}
                                        onChange={() => toggleWorkerPick(worker.id)}
                                        className="mt-0.5 accent-[#E8A849]"
                                      />
                                      <div className="min-w-0">
                                        <div className="font-medium text-slate-900 dark:text-white">
                                          {worker.name}
                                        </div>
                                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                          {worker.mission}
                                        </div>
                                      </div>
                                    </label>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCodePreviewId(codePreviewId === worker.id ? null : worker.id)
                                        }
                                        className="p-1 text-slate-400 hover:text-[#38BDF8] cursor-pointer"
                                        title="Kod zekâsı çekirdeğini incele"
                                      >
                                        <Code2 className="w-3.5 h-3.5" />
                                      </button>
                                      {worker.origin === 'ozel_uretim' && (
                                        <button
                                          type="button"
                                          onClick={() => onDeleteMicroAgent(worker.id)}
                                          className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                                          title="Özel işçiyi sil"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {inspectedWorker && (
            <div className="rounded-lg border border-slate-300 dark:border-slate-700 bg-[#0B0F17] text-slate-100 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-slate-300">
                <span>{inspectedWorker.name} — Bağımsız Kod Çekirdeği</span>
                <button
                  type="button"
                  onClick={() => setCodePreviewId(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  Kapat
                </button>
              </div>
              <pre className="text-xs font-mono overflow-x-auto leading-relaxed text-emerald-300">
                {buildMicroAgentCodeBlueprint(inspectedWorker)}
              </pre>
            </div>
          )}
        </section>
      )}

      {subTab === 'studio' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 md:p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Tek Amaçlı Yeni İşçi Ajan Stüdyosu
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              İstediğin uzmanlık paketini seç ve yeni işçiyi ilgili Usta Başı birimine otomatik bağla; dış API olmadan kendi kod becerisiyle görev alır.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Hazır uzmanlık şablonları:</span>
            {SKILL_PRESETS.map((pr) => (
              <button
                key={pr.label}
                type="button"
                onClick={() => {
                  setAgentSpecialty(pr.specialty);
                  setAgentSkills(pr.skills);
                }}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#E8A849] cursor-pointer"
              >
                {pr.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSpawn} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">İşçi Adı</label>
                <input
                  type="text"
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="Örn: İmla ve Kök Denetçisi"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Uzmanlık Alanı</label>
                <input
                  type="text"
                  value={agentSpecialty}
                  onChange={(e) => setAgentSpecialty(e.target.value)}
                  placeholder="Örn: Türkçe Dil Bilgisi A–Z veya Python Test"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Tek Amaçlı Görev Tanımı</label>
              <input
                type="text"
                value={agentMission}
                onChange={(e) => setAgentMission(e.target.value)}
                placeholder="Bu ajan eline verilen girdide tam olarak ne yapacak?"
                className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Koda Gömülecek Gerçek Zeka Becerileri
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {(Object.keys(SKILL_LABELS) as MicroSkillId[]).map((sk) => {
                  const active = agentSkills.includes(sk);
                  return (
                    <button
                      key={sk}
                      type="button"
                      onClick={() => toggleSkill(sk)}
                      className={`text-left px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                        active
                          ? 'border-[#38BDF8] bg-[#38BDF8]/10 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <div className="font-semibold">{SKILL_LABELS[sk].label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {SKILL_LABELS[sk].desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubTab('org')}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={agentName.trim().length < 2}
                className="px-5 py-2 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 cursor-pointer"
              >
                İşçiyi Kadroya Ekle
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
