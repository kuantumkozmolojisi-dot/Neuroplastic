import {Activity, BrainCircuit, CheckCircle2, Cpu, ShieldCheck, Sparkles} from 'lucide-react';
import {AcraSessionResult} from '../engine/acra/types';
import {SPECIALIST_CATALOG_ORDERED} from '../engine/acra/acraAgentRegistry';

interface AgentRosterPanelProps {
  session: AcraSessionResult | null;
  running: boolean;
}

const TIER_LABEL: Record<string, string> = {
  kapici: 'Çıkış denetimi',
  cekim_mantik: 'Mantık uzmanlığı',
  dil_anlam: 'Dil ve anlam',
  nicel_kod: 'Sayısal ve kod',
  strateji: 'Strateji',
};

export function AgentRosterPanel({session, running}: AgentRosterPanelProps) {
  const usedIds = new Set([
    ...(session?.specialistContributions.map((item) => item.agentId) || []),
    ...(session?.gatekeeper?.agentId ? [session.gatekeeper.agentId] : []),
  ]);
  const usedCount = SPECIALIST_CATALOG_ORDERED.filter((agent) => usedIds.has(agent.id)).length;

  return (
    <section className="relative isolate overflow-hidden rounded-[26px] border border-slate-800 bg-[#080D19] text-white shadow-[0_24px_80px_rgba(2,6,23,0.24)]">
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 left-1/3 h-72 w-72 rounded-full bg-violet-500/10 blur-3xl" />

      <div className="relative flex flex-col gap-4 border-b border-white/10 px-5 py-5 md:flex-row md:items-end md:justify-between md:px-6">
        <div className="max-w-2xl">
          <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-cyan-300">
            <Activity className="h-3.5 w-3.5" />
            KOZA / AGENT NETWORK
          </div>
          <h2 className="text-xl font-semibold tracking-tight md:text-2xl">Ajan kadrosu</h2>
          <p className="mt-1.5 text-sm leading-6 text-slate-400">
            Sistemde tanımlı uzman modüller. Her ismin altında gerçek görev alanı ve son çalışmadaki katılımı gösterilir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1.5 text-xs text-cyan-200">
            <BrainCircuit className="h-3.5 w-3.5" />
            {SPECIALIST_CATALOG_ORDERED.length} modül
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300">
            <Cpu className="h-3.5 w-3.5" />
            {usedCount}/{SPECIALIST_CATALOG_ORDERED.length} son turda çağrıldı
          </div>
        </div>
      </div>

      <div className="relative grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2 xl:grid-cols-4 md:p-5">
        {SPECIALIST_CATALOG_ORDERED.map((agent, index) => {
          const used = usedIds.has(agent.id);
          const isGate = agent.tier === 'kapici';
          return (
            <article
              key={agent.id}
              className={`group min-w-0 rounded-2xl border p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-cyan-300/30 ${
                used
                  ? 'border-cyan-400/25 bg-cyan-400/[0.07]'
                  : 'border-white/[0.08] bg-white/[0.025] hover:bg-white/[0.05]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                    isGate
                      ? 'border-amber-300/20 bg-amber-300/10 text-amber-200'
                      : used
                        ? 'border-cyan-300/20 bg-cyan-300/10 text-cyan-200'
                        : 'border-white/10 bg-white/[0.04] text-slate-400'
                  }`}>
                    {isGate ? <ShieldCheck className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">{agent.codename}</div>
                    <div className="text-[10px] font-mono text-slate-500">{agent.version} · {TIER_LABEL[agent.tier] || 'Uzman modül'}</div>
                  </div>
                </div>
                <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                  used ? 'bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.75)]' : 'bg-slate-700'
                }`} />
              </div>

              <h3 className="mt-3 line-clamp-2 min-h-[2.5rem] text-xs font-semibold leading-5 text-slate-200">
                {agent.name.replace(/^.*?·\s*/, '')}
              </h3>
              <p className="mt-1.5 line-clamp-3 min-h-[3.5rem] text-[11px] leading-[1.2rem] text-slate-500">
                {agent.scope}
              </p>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5">
                <span className="text-[10px] text-slate-500">Modül görevi</span>
                <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                  used ? 'text-cyan-200' : 'text-slate-500'
                }`}>
                  {used ? <CheckCircle2 className="h-3 w-3" /> : null}
                  {used ? 'Son turda çağrıldı' : 'Son turda çağrılmadı'}
                </span>
              </div>
            </article>
          );
        })}
      </div>

      <div className="relative flex flex-col gap-2 border-t border-amber-300/15 bg-amber-300/[0.045] px-5 py-4 md:flex-row md:items-start">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-300/10 text-amber-200">
          <Cpu className="h-4 w-4" />
        </div>
        <div>
          <div className="text-xs font-semibold text-amber-100">Çalışma biçimi — açık bilgi</div>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            {running ? 'Sorgu çalışıyor. ' : ''}
            Bu sürüm tarayıcıda çalışan kural tabanlı ve sembolik modüller kullanır. Harici bir büyük dil modeli (LLM) bağlı değildir. Bu kartlar 16 ayrı üretken yapay zekâ modeli anlamına gelmez; yalnızca kodda tanımlı uzman görevlerini gösterir.
          </p>
        </div>
      </div>
    </section>
  );
}
