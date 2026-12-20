import {FormEvent, useState} from 'react';
import {
  CheckCircle2,
  Code2,
  Cpu,
  Crown,
  HardHat,
  Play,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  buildMicroAgentCodeBlueprint,
  CORE_MICRO_AGENTS,
  HierarchyExecutionReport,
  MicroBrainAgent,
  MicroSkillId,
  SKILL_LABELS,
} from '../engine/microBrainHierarchy';

interface MicroBrainCommandConsoleProps {
  customAgents: MicroBrainAgent[];
  reports: HierarchyExecutionReport[];
  onRunHierarchy: (input: string, selectedWorkerIds?: string[]) => void;
  onSpawnMicroAgent: (params: {
    name: string;
    specialty: string;
    mission: string;
    skills: MicroSkillId[];
  }) => void;
  onDeleteMicroAgent: (agentId: string) => void;
}

const EXAMPLE_INPUTS = [
  'Nöroplastisite sinaptik bağlantıların tekrarla güçlenmesini sağlar.',
  '(128 * 4) + (96 / 3) - 18',
  'Kuantum dolanıklık kavramını analiz et, ilişkiler kur ve doğrula.',
  'Epigenetik mekanizma çevre etkisini gen ifadesine taşır ve test edilmelidir.',
];

export function MicroBrainCommandConsole({
  customAgents,
  reports,
  onRunHierarchy,
  onSpawnMicroAgent,
  onDeleteMicroAgent,
}: MicroBrainCommandConsoleProps) {
  const [taskInput, setTaskInput] = useState('');
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([]);
  const [showBuilder, setShowBuilder] = useState(false);
  const [codePreviewId, setCodePreviewId] = useState<string | null>(null);

  // Builder state
  const [agentName, setAgentName] = useState('');
  const [agentSpecialty, setAgentSpecialty] = useState('');
  const [agentMission, setAgentMission] = useState('');
  const [agentSkills, setAgentSkills] = useState<MicroSkillId[]>(['algi', 'kavram']);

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
    onRunHierarchy(cleaned, selectedWorkerIds.length > 0 ? selectedWorkerIds : undefined);
    setTaskInput('');
  };

  const handleSpawn = (e: FormEvent) => {
    e.preventDefault();
    if (agentName.trim().length < 2) return;
    onSpawnMicroAgent({
      name: agentName.trim(),
      specialty: agentSpecialty.trim() || 'Özel Küçük Zeka',
      mission: agentMission.trim() || 'Eline verilen girdiyi sıfır API ile bağımsız çözer.',
      skills: agentSkills,
    });
    setAgentName('');
    setAgentSpecialty('');
    setAgentMission('');
    setAgentSkills(['algi', 'kavram']);
    setShowBuilder(false);
  };

  return (
    <div className="space-y-6">
      {/* 3-Tier Architecture Overview + Direct Command Dispatch */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
              Başkan → Usta Başı → Küçük Zeka Ajanlar (Sıfır API)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-3xl">
              Hiçbir dış API gerekmeden kendi kod zekasıyla çalışan özerk sistem: <strong>Başkan</strong> hedef ve kalite sınırını koyar, <strong>Usta Başı</strong> işi parçalayıp gereken becerilere sahip <strong>İşçi Küçük Zekaları</strong> seçer ve denetler.
            </p>
          </div>
          <span className="font-mono text-[11px] px-2.5 py-1 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
            API Bağımsız · %100 Yerel Kod Zekası
          </span>
        </div>

        {/* 3 Hierarchy Tiers */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/[0.06] p-3.5 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <Crown className="w-4 h-4 text-[#E8A849]" />
              <span>1. Zihin Başkanı</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Stratejik hedefi belirler, risk/kalite eşiğini koyar, işi Usta Başına devreder ve final onayını verir.
            </p>
          </div>

          <div className="rounded-lg border border-sky-500/35 bg-sky-500/[0.06] p-3.5 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <HardHat className="w-4 h-4 text-[#38BDF8]" />
              <span>2. Atölye Usta Başı</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              İşi emirlere böler, en uygun küçük zekaları sahaya sürer; güven düşerse ek doğrulama emri çıkarır.
            </p>
          </div>

          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/[0.06] p-3.5 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <Wrench className="w-4 h-4 text-emerald-500" />
              <span>3. İşçi Küçük Zekalar ({allWorkers.length})</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Her biri kendi kod zekasına (algı, hesap, kavram, yürütme, doğrulama, dil, sınama) sahip bağımsız birimlerdir.
            </p>
          </div>
        </div>

        {/* Give ANY material to the hierarchy */}
        <form onSubmit={handleDispatch} className="space-y-3 pt-1">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Başkana İş / Ham Veri Ver (Konu, metin, matematik ifadesi veya soru):
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={taskInput}
              onChange={(e) => setTaskInput(e.target.value)}
              placeholder='Örn: "(24 * 8) + 16", "mitokondri hücrenin enerji merkezidir" veya bir kavram...'
              className="flex-1 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121A] px-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849]"
            />
            <button
              type="submit"
              disabled={!taskInput.trim()}
              className="h-10 px-4 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Hiyerarşiyi Başlat</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">Hızlı örnekler:</span>
            {EXAMPLE_INPUTS.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setTaskInput(ex)}
                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#E8A849] cursor-pointer truncate max-w-[260px]"
              >
                {ex}
              </button>
            ))}
          </div>
        </form>
      </section>

      {/* Latest Live Command Chain Execution Report */}
      {latestReport && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                SON KOMUTA ZİNCİRİ RAPORU · {latestReport.totalDurationMs} ms · Sıfır Dış API
              </div>
              <h2 className="font-serif text-lg font-semibold text-slate-900 dark:text-white mt-0.5">
                {latestReport.inputMaterial}
              </h2>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-xs font-mono text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Ortalama Güven %{latestReport.overallConfidence}</span>
            </div>
          </div>

          {/* President Directive & Final Sign-off */}
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.05] p-3.5 space-y-1 text-xs">
            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-[#E8A849]" />
              <span>Başkan Yönergesi ve Final Kararı</span>
            </div>
            <div className="text-slate-700 dark:text-slate-300">{latestReport.president.objective}</div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Mod: {latestReport.president.mode} · Sistem durumu: {latestReport.president.systemHealthNote}
            </div>
            <div className="text-emerald-700 dark:text-emerald-300 font-medium pt-0.5">
              {latestReport.president.verdictSummary}
            </div>
          </div>

          {/* Foreman Work Orders */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <HardHat className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>Usta Başı İş Emirleri ({latestReport.foreman.dispatchedWorkers})</span>
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {latestReport.foreman.consolidatedReport}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {latestReport.foreman.workOrders.map((wo) => (
                <div
                  key={`${wo.orderNo}-${wo.workerId}`}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D121A] p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      #{wo.orderNo} {wo.workerName}
                    </span>
                    <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                      %{wo.confidence} · {wo.durationMs} ms
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Beceriler: {wo.requiredSkills.map((s) => SKILL_LABELS[s].label).join(' · ')}
                  </div>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 pt-1">
                    {wo.findings.map((f, i) => (
                      <li key={i}>• {f}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Custom Micro-Brain Builder & Worker Roster */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#E8A849]" />
              <span>Özerk Küçük Zeka İşçi Kadrosu ({allWorkers.length})</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              İstersen Usta Başının otomatik seçimine bırak, istersen kutucuktan işçileri seç veya tamamen yeni beceri setine sahip bir küçük zeka üret.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#E8A849] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showBuilder ? 'Formu Kapat' : 'Yeni Küçük Zeka Üret'}</span>
          </button>
        </div>

        {showBuilder && (
          <form
            onSubmit={handleSpawn}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D121A] p-4 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                value={agentName}
                onChange={(e) => setAgentName(e.target.value)}
                placeholder="Ajan adı (ör. Fizik & Hesap Uzmanı)"
                className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-3 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={agentSpecialty}
                onChange={(e) => setAgentSpecialty(e.target.value)}
                placeholder="Uzmanlık başlığı (ör. Sayısal Kanıt & Mantık)"
                className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-3 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <input
              type="text"
              value={agentMission}
              onChange={(e) => setAgentMission(e.target.value)}
              placeholder="Tek amaçlı görev tanımı..."
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-3 text-xs text-slate-900 dark:text-white"
            />
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Koda Gömülecek Zeka Becerileri:
              </div>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(SKILL_LABELS) as MicroSkillId[]).map((sk) => {
                  const active = agentSkills.includes(sk);
                  return (
                    <button
                      key={sk}
                      type="button"
                      onClick={() => toggleSkill(sk)}
                      className={`px-2.5 py-1 rounded border text-xs cursor-pointer transition-colors ${
                        active
                          ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-sky-700 dark:text-sky-300 font-medium'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {SKILL_LABELS[sk].label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={agentName.trim().length < 2}
                className="px-4 py-1.5 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 cursor-pointer"
              >
                Küçük Zekayı Oluştur
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {allWorkers.map((worker) => {
            const picked = selectedWorkerIds.includes(worker.id);
            return (
              <div
                key={worker.id}
                className={`rounded-lg border p-3.5 space-y-2 text-xs transition-colors ${
                  picked
                    ? 'border-[#E8A849] bg-[#E8A849]/[0.06]'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D121A]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2 cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      checked={picked}
                      onChange={() => toggleWorkerPick(worker.id)}
                      className="mt-0.5 accent-[#E8A849]"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {worker.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {worker.specialty} · Özerklik %{worker.autonomyScore}
                      </div>
                    </div>
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCodePreviewId(codePreviewId === worker.id ? null : worker.id)}
                      className="p-1 text-slate-400 hover:text-[#38BDF8] cursor-pointer"
                      title="Kod zekası çekirdeğini gör"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                    </button>
                    {worker.origin === 'ozel_uretim' && (
                      <button
                        type="button"
                        onClick={() => onDeleteMicroAgent(worker.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Özel ajanı sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                  {worker.mission}
                </p>
                <div className="text-[10px] font-mono text-sky-700 dark:text-sky-400">
                  Beceriler: {worker.skills.map((s) => SKILL_LABELS[s].label).join(' · ')}
                </div>
              </div>
            );
          })}
        </div>

        {inspectedWorker && (
          <div className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-900 text-slate-100 p-4 space-y-2">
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
            <pre className="text-[11px] font-mono overflow-x-auto leading-relaxed text-emerald-300">
              {buildMicroAgentCodeBlueprint(inspectedWorker)}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
