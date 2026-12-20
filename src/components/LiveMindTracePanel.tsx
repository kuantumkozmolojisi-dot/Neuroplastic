import {AlertTriangle, CheckCircle2, Minus} from 'lucide-react';
import {LiveMindTrace} from '../engine/types';

interface LiveMindTracePanelProps {
  trace?: LiveMindTrace | null;
  compact?: boolean;
  onSelectConcept?: (id: string) => void;
}

export function LiveMindTracePanel({
  trace,
  compact = false,
  onSelectConcept,
}: LiveMindTracePanelProps) {
  if (!trace) {
    return (
      <div className="py-6 text-sm text-slate-500 dark:text-slate-400">
        Henüz bir düşünce izi oluşmadı. Yukarıdan veya sohbetten bir kelime ya da soru gönderdiğinizde
        beş zihinsel katmanın gerçek işlem adımları burada görünür.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="font-medium text-slate-800 dark:text-slate-100 truncate max-w-[320px]">
          Son işlem: “{trace.input}”
        </span>
        <span className="font-mono tabular-nums">
          {new Date(trace.timestamp).toLocaleTimeString('tr-TR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}{' '}
          · güven %{Math.round(trace.confidence * 100)}
        </span>
      </div>

      {/* Real 5 cognitive layers */}
      <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
        {trace.layers.map((layer) => (
          <div key={layer.id} className="py-2.5 flex items-start justify-between gap-3">
            <div className="min-w-0 flex items-start gap-2.5">
              {layer.active ? (
                <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-[#38BDF8] shrink-0" />
              ) : (
                <Minus className="w-3.5 h-3.5 mt-0.5 text-slate-400 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {layer.label}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mt-0.5">
                  {layer.detail}
                </p>
              </div>
            </div>
            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              {layer.itemCount} kayıt
            </span>
          </div>
        ))}
      </div>

      {/* Real activated concept pathway */}
      {trace.activatedPath.length > 0 && (
        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
            Etkinleşen kavram yolu
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono">
            {trace.activatedPath.map((node, idx) => (
              <span key={node.id} className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectConcept?.(node.id)}
                  className={`cursor-pointer hover:underline ${
                    node.polarity === -1
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {node.label}
                  {!compact && (
                    <span className="text-slate-500 dark:text-slate-400">
                      {' '}
                      ({Math.round(node.energy * 100)}%)
                    </span>
                  )}
                </button>
                {idx < trace.activatedPath.length - 1 && (
                  <span aria-hidden="true" className="text-slate-400">
                    →
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Inhibitory suppression hits */}
      {trace.inhibitoryHits.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/[0.06] px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>
            İnhibitör ayrım aktif: <span className="font-mono">{trace.inhibitoryHits.join(' · ')}</span>
          </span>
        </div>
      )}
    </div>
  );
}
