import {FormEvent, useState} from 'react';
import {Bot, Loader2, Play, Plus, Power, Trash2} from 'lucide-react';
import type {AgentRoleId, KnowledgeDomainId} from '../engine/types';
import {AGENT_LABEL, DOMAIN_LABELS} from '../engine/agentOrchestrator';
import type {AutomationRule} from '../services/repository';

interface AutomationPanelProps {
  rules: AutomationRule[];
  runningRuleId: string | null;
  geminiConfigured: boolean;
  onCreateRule: (rule: Omit<AutomationRule, 'id' | 'runsToday' | 'lastOutcome' | 'updatedAt'>) => void;
  onToggleRule: (ruleId: string) => void;
  onRunRule: (rule: AutomationRule) => void;
  onDeleteRule: (ruleId: string) => void;
}

const TRIGGER_LABELS: Record<AutomationRule['triggerType'], string> = {
  interval: 'Periyodik zamanlayıcı',
  conflict_detected: 'Çelişki tespit edildiğinde',
  low_accuracy: 'Doğruluk %70 altına düştüğünde',
  new_concept: 'Yeni kavram eklendiğinde',
};

const PIPELINE_PRESETS: Array<{label: string; agents: AgentRoleId[]}> = [
  {label: 'Araştırma + Öğrenme + Doğrulama', agents: ['ana_ajan', 'arastirma', 'ogrenme', 'dogrulama']},
  {label: 'Doğrulama + Test + Merak', agents: ['ana_ajan', 'dogrulama', 'test', 'merak']},
  {label: 'Tam 8 Ajan Döngüsü', agents: ['ana_ajan', 'arastirma', 'ogrenme', 'dogrulama', 'akil_yurutme', 'dil', 'hafiza', 'test', 'merak']},
];

export function AutomationPanel({
  rules,
  runningRuleId,
  geminiConfigured,
  onCreateRule,
  onToggleRule,
  onRunRule,
  onDeleteRule,
}: AutomationPanelProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationRule['triggerType']>('interval');
  const [intervalMinutes, setIntervalMinutes] = useState(30);
  const [targetDomain, setTargetDomain] = useState<AutomationRule['targetDomain']>('tum_alanlar');
  const [engine, setEngine] = useState<'gemini' | 'yerel_hibrit'>(geminiConfigured ? 'gemini' : 'yerel_hibrit');
  const [presetIdx, setPresetIdx] = useState(0);
  const [maxDailyRuns, setMaxDailyRuns] = useState(6);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (cleaned.length < 2) return;
    onCreateRule({
      name: cleaned,
      triggerType,
      intervalMinutes: Math.max(5, Math.min(1440, intervalMinutes)),
      targetDomain,
      engine,
      agentPipeline: PIPELINE_PRESETS[presetIdx].agents,
      enabled: true,
      maxDailyRuns: Math.max(1, Math.min(48, maxDailyRuns)),
    });
    setName('');
    setShowForm(false);
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#38BDF8]" />
            <span>Otomasyon Kuralları ({rules.length})</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Belirlediğin tetikleyicilere göre gerçek Gemini ajan döngüsünü veya yerel hibrit orkestratörü çalıştırır.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#38BDF8] transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showForm ? 'Kapat' : 'Kural Ekle'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D121A] p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Kural adı (ör. Bilim çelişki taraması)"
              className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E8A849]"
            />
            <select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as AutomationRule['triggerType'])}
              className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-2.5 text-xs text-slate-900 dark:text-white"
            >
              {Object.entries(TRIGGER_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <select
              value={targetDomain}
              onChange={(e) => setTargetDomain(e.target.value as AutomationRule['targetDomain'])}
              className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-2.5 text-xs text-slate-900 dark:text-white"
            >
              <option value="tum_alanlar">Tüm bilgi alanları</option>
              {(Object.keys(DOMAIN_LABELS) as KnowledgeDomainId[]).map((d) => (
                <option key={d} value={d}>
                  {DOMAIN_LABELS[d]}
                </option>
              ))}
            </select>
            <select
              value={presetIdx}
              onChange={(e) => setPresetIdx(Number(e.target.value))}
              className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-2.5 text-xs text-slate-900 dark:text-white"
            >
              {PIPELINE_PRESETS.map((p, idx) => (
                <option key={p.label} value={idx}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <label className="inline-flex items-center gap-1.5">
              <span>Motor:</span>
              <select
                value={engine}
                onChange={(e) => setEngine(e.target.value as 'gemini' | 'yerel_hibrit')}
                className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="gemini">Gemini Ajan (Google Search + Araçlar)</option>
                <option value="yerel_hibrit">Yerel Hibrit (OpenAlex / arXiv / Vikipedi)</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span>Aralık (dk):</span>
              <input
                type="number"
                min={5}
                max={1440}
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(Number(e.target.value) || 30)}
                className="w-16 h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-2 text-xs font-mono text-right text-slate-900 dark:text-white"
              />
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span>Günlük limit:</span>
              <input
                type="number"
                min={1}
                max={48}
                value={maxDailyRuns}
                onChange={(e) => setMaxDailyRuns(Number(e.target.value) || 6)}
                className="w-14 h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10151E] px-2 text-xs font-mono text-right text-slate-900 dark:text-white"
              />
            </label>
            <button
              type="submit"
              disabled={name.trim().length < 2}
              className="ml-auto px-3.5 py-1.5 rounded-lg bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#F0B65E] disabled:opacity-40 cursor-pointer"
            >
              Kuralı Kaydet
            </button>
          </div>
        </form>
      )}

      {rules.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
          Henüz otomasyon kuralı oluşturulmadı. Yukarıdan yeni bir ajan tetikleyicisi ekleyin.
        </p>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {rules.map((rule) => {
            const isRunning = runningRuleId === rule.id;
            return (
              <div key={rule.id} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-semibold ${rule.enabled ? 'text-slate-900 dark:text-white' : 'text-slate-400 line-through'}`}>
                      {rule.name}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {rule.engine === 'gemini' ? 'Gemini Ajan' : 'Yerel Hibrit'} · {TRIGGER_LABELS[rule.triggerType]}
                      {rule.triggerType === 'interval' ? ` (${rule.intervalMinutes} dk)` : ''}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Alan: {rule.targetDomain === 'tum_alanlar' ? 'Tümü' : DOMAIN_LABELS[rule.targetDomain]} · Ajanlar:{' '}
                    {rule.agentPipeline.slice(0, 4).map((a) => AGENT_LABEL[a]).join(' → ')}
                    {rule.agentPipeline.length > 4 ? ` (+${rule.agentPipeline.length - 4})` : ''}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Bugün {rule.runsToday}/{rule.maxDailyRuns} çalışma
                    {rule.lastOutcome ? ` · Son: ${rule.lastOutcome}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(runningRuleId)}
                    onClick={() => onRunRule(rule)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#38BDF8] text-[#070A0F] text-xs font-semibold hover:bg-[#7DD3FC] disabled:opacity-40 cursor-pointer"
                  >
                    {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>Çalıştır</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleRule(rule.id)}
                    className={`p-1.5 rounded-md border cursor-pointer ${
                      rule.enabled
                        ? 'border-emerald-500/50 text-emerald-600 dark:text-emerald-400'
                        : 'border-slate-300 dark:border-slate-700 text-slate-400'
                    }`}
                    title={rule.enabled ? 'Duraklat' : 'Etkinleştir'}
                    aria-label={rule.enabled ? 'Kuralı duraklat' : 'Kuralı etkinleştir'}
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRule(rule.id)}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 cursor-pointer"
                    title="Kuralı sil"
                    aria-label="Kuralı sil"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
