import {useState} from 'react';
import {TrainingMetric} from '../engine/types';

export function CognitiveRadarChart({
  data,
}: {
  data: Array<{axis: string; value: number}>;
}) {
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 88;
  const count = data.length;

  const getPoint = (idx: number, ratio: number) => {
    const angle = -Math.PI / 2 + (idx / count) * Math.PI * 2;
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
    };
  };

  const rings = [0.25, 0.5, 0.75, 1];
  const polyPoints = data
    .map((d, i) => {
      const p = getPoint(i, Math.max(0.08, d.value / 100));
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[280px] h-auto mx-auto">
      {rings.map((r) => (
        <polygon
          key={r}
          points={data
            .map((_, i) => {
              const p = getPoint(i, r);
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            })
            .join(' ')}
          fill="none"
          className="stroke-slate-300/70 dark:stroke-slate-700/70"
          strokeWidth="1"
        />
      ))}

      {data.map((_, i) => {
        const outer = getPoint(i, 1);
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={outer.x}
            y2={outer.y}
            className="stroke-slate-300/70 dark:stroke-slate-700/70"
            strokeWidth="1"
          />
        );
      })}

      <polygon
        points={polyPoints}
        fill="rgba(56, 189, 248, 0.18)"
        stroke="#38BDF8"
        strokeWidth="2"
      />

      {data.map((d, i) => {
        const p = getPoint(i, Math.max(0.08, d.value / 100));
        const labelP = getPoint(i, 1.24);
        return (
          <g key={d.axis}>
            <circle cx={p.x} cy={p.y} r="3.5" fill="#E8A849" />
            <text
              x={labelP.x}
              y={labelP.y}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-slate-600 dark:fill-slate-300 font-mono text-[9.5px]"
            >
              {d.axis}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function TrainingCurveChart({history}: {history: TrainingMetric[]}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 640;
  const h = 210;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const iw = w - padL - padR;
  const ih = h - padT - padB;

  const data = history.length > 0 ? history.slice(-40) : [];
  if (data.length < 2) {
    return (
      <div className="h-[210px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
        Gerçek doğruluk eğrisini görmek için Laboratuvar’da en az bir doğrulama testi çalıştırın.
      </div>
    );
  }

  const xAt = (i: number) => padL + (i / (data.length - 1)) * iw;
  const yAt = (val: number) => padT + (1 - Math.max(0, Math.min(1, val))) * ih;

  const accPath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(d.benchmarkAccuracy / 100).toFixed(1)}`)
    .join(' ');
  const errPath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(d.measuredErrorRate).toFixed(1)}`)
    .join(' ');

  const hovered = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" onMouseLeave={() => setHoverIdx(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((g) => (
          <g key={g}>
            <line
              x1={padL}
              y1={yAt(g)}
              x2={w - padR}
              y2={yAt(g)}
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeWidth="1"
            />
            <text
              x={padL - 8}
              y={yAt(g) + 3}
              textAnchor="end"
              className="fill-slate-400 font-mono text-[9px]"
            >
              {Math.round(g * 100)}%
            </text>
          </g>
        ))}

        <path d={accPath} fill="none" stroke="#38BDF8" strokeWidth="2" />
        <path d={errPath} fill="none" stroke="#E8A849" strokeWidth="2" strokeDasharray="4 4" />

        {hoverIdx !== null && hovered && (
          <g>
            <line
              x1={xAt(hoverIdx)}
              y1={padT}
              x2={xAt(hoverIdx)}
              y2={h - padB}
              className="stroke-slate-400/50"
              strokeWidth="1"
            />
            <circle cx={xAt(hoverIdx)} cy={yAt(hovered.benchmarkAccuracy / 100)} r="4" fill="#38BDF8" />
            <circle cx={xAt(hoverIdx)} cy={yAt(hovered.measuredErrorRate)} r="4" fill="#E8A849" />
          </g>
        )}

        {data.map((_, i) => (
          <rect
            key={i}
            x={xAt(i) - iw / data.length / 2}
            y={padT}
            width={Math.max(8, iw / data.length)}
            height={ih}
            fill="transparent"
            onMouseEnter={() => setHoverIdx(i)}
          />
        ))}

        <text x={padL} y={h - 8} className="fill-slate-400 font-mono text-[9px]">
          Ölçüm 1
        </text>
        <text x={w - padR} y={h - 8} textAnchor="end" className="fill-slate-400 font-mono text-[9px]">
          Ölçüm {data.length}
        </text>
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#38BDF8] inline-block" />
            Test doğruluğu
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t border-dashed border-[#E8A849] inline-block" />
            Gerçek Brier hatası
          </span>
        </div>
        {hovered && (
          <span className="text-slate-700 dark:text-slate-200">
            Doğruluk %{hovered.benchmarkAccuracy} · Brier hatası {hovered.measuredErrorRate.toFixed(3)} · +{hovered.inferredCount} hipotez
          </span>
        )}
      </div>
    </div>
  );
}
