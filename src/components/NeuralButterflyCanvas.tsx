import {useEffect, useRef} from 'react';
import {ConceptNode, KozaMemoryState, StageId} from '../engine/types';

interface NeuralButterflyCanvasProps {
  state: KozaMemoryState;
  stage: StageId;
  activeIds?: string[];
  mode: 'compact' | 'full';
  selectedId?: string | null;
  onSelectConcept?: (id: string | null) => void;
  isDark: boolean;
}

interface SimNode {
  id: string;
  label: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  origin: ConceptNode['origin'];
  energy: number;
}

function drawOrganism(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  stage: StageId,
  t: number,
  isDark: boolean,
  pulse: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const amber = '#E8A849';
  const sky = '#38BDF8';
  const ink = isDark ? '#E6ECF5' : '#0F172A';
  const breath = 1 + Math.sin(t * 2.1) * 0.035 + pulse * 0.08;

  // Ambient specimen radial field
  const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, 118 * breath);
  grad.addColorStop(0, isDark ? `rgba(232,168,73,${0.16 + pulse * 0.12})` : `rgba(232,168,73,${0.12 + pulse * 0.08})`);
  grad.addColorStop(0.55, isDark ? 'rgba(56,189,248,0.06)' : 'rgba(56,189,248,0.05)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 118 * breath, 0, Math.PI * 2);
  ctx.fill();

  // Scientific calibration reticle rings
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([2, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, 72, t * 0.12, t * 0.12 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  if (stage === 'yumurta') {
    const r = 34 * breath;
    const eggGrad = ctx.createRadialGradient(-8, -10, 4, 0, 0, r * 1.3);
    eggGrad.addColorStop(0, '#F6D38B');
    eggGrad.addColorStop(0.65, isDark ? 'rgba(232,168,73,0.45)' : 'rgba(217,130,43,0.45)');
    eggGrad.addColorStop(1, isDark ? 'rgba(56,189,248,0.18)' : 'rgba(56,189,248,0.25)');
    ctx.fillStyle = eggGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.82, r * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(246,211,139,0.55)' : 'rgba(180,110,20,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Inner nucleus spark
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(Math.sin(t * 1.6) * 4, Math.cos(t * 1.2) * 5, 4 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (stage === 'larva') {
    const segs = 5;
    for (let i = 0; i < segs; i++) {
      const p = i / (segs - 1);
      const x = (p - 0.5) * 76;
      const y = Math.sin(t * 2.8 + i * 0.85) * 8;
      const r = (11 + Math.sin(p * Math.PI) * 9) * (i === segs - 1 ? 1.15 : 1);
      ctx.fillStyle = i % 2 === 0 ? amber : sky;
      ctx.globalAlpha = 0.72 + (i === segs - 1 ? 0.25 : 0);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Head glow node
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(38, Math.sin(t * 2.8 + 4 * 0.85) * 8 - 3, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (stage === 'tirtil') {
    const segs = 8;
    for (let i = 0; i < segs; i++) {
      const p = i / (segs - 1);
      const x = (p - 0.5) * 108;
      const y = Math.sin(t * 3.1 + i * 0.72) * 11;
      const r = (8 + Math.sin(p * Math.PI) * 8) * (1 + pulse * 0.08);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(232,168,73,0.85)' : 'rgba(56,189,248,0.78)';
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.1, r * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Delicate feelers
    const hx = 54;
    const hy = Math.sin(t * 3.1 + 7 * 0.72) * 11;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(hx + 6, hy - 5);
    ctx.quadraticCurveTo(hx + 20, hy - 22, hx + 26, hy - 18);
    ctx.moveTo(hx + 6, hy + 2);
    ctx.quadraticCurveTo(hx + 22, hy + 14, hx + 28, hy + 8);
    ctx.stroke();
  } else if (stage === 'koza') {
    // Translucent chrysalis shell + silk suspension thread
    ctx.strokeStyle = isDark ? 'rgba(230,236,245,0.35)' : 'rgba(15,23,42,0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -96);
    ctx.lineTo(0, -56);
    ctx.stroke();

    const sway = Math.sin(t * 1.25) * 0.06;
    ctx.rotate(sway);

    // Outer cocoon geometry
    ctx.fillStyle = isDark ? 'rgba(232,168,73,0.18)' : 'rgba(232,168,73,0.24)';
    ctx.strokeStyle = amber;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -58);
    ctx.bezierCurveTo(38, -42, 42, 18, 0, 62);
    ctx.bezierCurveTo(-42, 18, -38, -42, 0, -58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner silk neural ribs
    ctx.strokeStyle = isDark ? 'rgba(56,189,248,0.45)' : 'rgba(2,132,199,0.4)';
    ctx.lineWidth = 1;
    for (let y = -34; y <= 34; y += 17) {
      const w = 26 - Math.abs(y) * 0.42;
      ctx.beginPath();
      ctx.moveTo(-w, y);
      ctx.quadraticCurveTo(0, y + 6, w, y);
      ctx.stroke();
    }

    // Glowing metamorphosis core
    ctx.fillStyle = sky;
    ctx.globalAlpha = 0.65 + Math.sin(t * 3.4) * 0.25;
    ctx.beginPath();
    ctx.ellipse(0, -2, 10 + pulse * 5, 22 + pulse * 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    // Full articulated luminous butterfly (Kelebek)
    const flap = 0.8 + Math.sin(t * 3.0) * 0.16 + pulse * 0.1;

    const drawSide = (dir: 1 | -1) => {
      ctx.save();
      ctx.scale(dir * flap, 1);

      // Forewing
      const fw = ctx.createLinearGradient(0, -64, 96, 12);
      fw.addColorStop(0, dir === -1 ? 'rgba(246,196,109,0.88)' : 'rgba(125,211,252,0.88)');
      fw.addColorStop(1, dir === -1 ? 'rgba(217,130,43,0.34)' : 'rgba(2,132,199,0.34)');
      ctx.fillStyle = fw;
      ctx.strokeStyle = dir === -1 ? 'rgba(246,196,109,0.85)' : 'rgba(56,189,248,0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(4, -6);
      ctx.bezierCurveTo(32, -74, 96, -80, 92, -32);
      ctx.bezierCurveTo(88, 2, 42, 10, 6, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hindwing
      ctx.fillStyle = dir === -1 ? 'rgba(232,168,73,0.38)' : 'rgba(56,189,248,0.38)';
      ctx.beginPath();
      ctx.moveTo(5, 8);
      ctx.bezierCurveTo(44, 10, 74, 38, 56, 66);
      ctx.bezierCurveTo(38, 86, 10, 56, 3, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Delicate neural wing veins
      ctx.strokeStyle = isDark ? 'rgba(248,250,252,0.38)' : 'rgba(15,23,42,0.22)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(6, -2);
      ctx.lineTo(66, -42);
      ctx.moveTo(6, 0);
      ctx.lineTo(74, -14);
      ctx.moveTo(6, 14);
      ctx.lineTo(44, 48);
      ctx.stroke();

      // Wing synapses
      ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
      ctx.beginPath();
      ctx.arc(66, -42, 2.8, 0, Math.PI * 2);
      ctx.arc(44, 48, 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    drawSide(-1);
    drawSide(1);

    // Body capsule
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(0, 6, 5.2, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Antennae
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-2, -26);
    ctx.quadraticCurveTo(-14, -52, -26, -58);
    ctx.moveTo(2, -26);
    ctx.quadraticCurveTo(14, -52, 26, -58);
    ctx.stroke();

    ctx.fillStyle = amber;
    ctx.beginPath();
    ctx.arc(-26, -58, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = sky;
    ctx.beginPath();
    ctx.arc(26, -58, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function NeuralButterflyCanvas({
  state,
  stage,
  activeIds = [],
  mode,
  selectedId = null,
  onSelectConcept,
  isDark,
}: NeuralButterflyCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simNodesRef = useRef<SimNode[]>([]);
  const dragNodeRef = useRef<SimNode | null>(null);
  const hoverNodeRef = useRef<SimNode | null>(null);
  const stateRef = useRef(state);
  const stageRef = useRef(stage);
  const activeSetRef = useRef<Set<string>>(new Set(activeIds));
  const selectedRef = useRef<string | null>(selectedId);
  const isDarkRef = useRef(isDark);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  useEffect(() => {
    activeSetRef.current = new Set(activeIds);
  }, [activeIds]);
  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);
  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  // Synchronize simulation nodes with concept memory
  useEffect(() => {
    if (mode !== 'full') return;
    const concepts = Object.values(state.concepts)
      .sort((a, b) => b.frequency + b.activation * 4 - (a.frequency + a.activation * 4))
      .slice(0, 72);
    const existing = new Map(simNodesRef.current.map((n) => [n.id, n]));
    const next: SimNode[] = concepts.map((c, idx) => {
      const prev = existing.get(c.id);
      if (prev) {
        prev.label = c.label;
        prev.origin = c.origin;
        prev.energy = c.activation;
        prev.radius = Math.min(18, 6 + Math.sqrt(c.frequency) * 2.4);
        return prev;
      }
      const angle = (idx / Math.max(1, concepts.length)) * Math.PI * 2;
      const dist = 80 + (idx % 5) * 34;
      return {
        id: c.id,
        label: c.label,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
        radius: Math.min(18, 6 + Math.sqrt(c.frequency) * 2.4),
        origin: c.origin,
        energy: c.activation,
      };
    });
    simNodesRef.current = next;
  }, [state.concepts, mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const handlePointerMove = (e: PointerEvent) => {
      if (mode !== 'full') return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width / 2;
      const my = e.clientY - rect.top - rect.height / 2;
      if (dragNodeRef.current) {
        dragNodeRef.current.x = mx;
        dragNodeRef.current.y = my;
        dragNodeRef.current.vx = 0;
        dragNodeRef.current.vy = 0;
        return;
      }
      let hit: SimNode | null = null;
      for (const n of simNodesRef.current) {
        if (Math.hypot(mx - n.x, my - n.y) <= n.radius + 7) {
          hit = n;
          break;
        }
      }
      hoverNodeRef.current = hit;
      canvas.style.cursor = hit ? 'pointer' : 'grab';
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (mode !== 'full') return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width / 2;
      const my = e.clientY - rect.top - rect.height / 2;
      for (const n of simNodesRef.current) {
        if (Math.hypot(mx - n.x, my - n.y) <= n.radius + 8) {
          dragNodeRef.current = n;
          onSelectConcept?.(n.id);
          return;
        }
      }
      onSelectConcept?.(null);
    };

    const handlePointerUp = () => {
      dragNodeRef.current = null;
    };

    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointerup', handlePointerUp);

    const render = (now: number) => {
      const t = now * 0.001;
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cx = w / 2;
      const cy = h / 2;
      const dark = isDarkRef.current;
      const st = stateRef.current;
      const currentStage = stageRef.current;
      const activeSet = activeSetRef.current;
      const timeSinceSignal = Math.max(0, (Date.now() - st.lastSignalTimestamp) / 1000);
      const pulse = Math.max(0, Math.exp(-timeSinceSignal * 0.9));

      ctx.clearRect(0, 0, w, h);

      if (mode === 'compact') {
        const scale = Math.min(w, h) / 250;
        drawOrganism(ctx, cx, cy, scale, currentStage, t, dark, pulse);

        // Orbiting active word particles
        const orbitNodes = Object.values(st.concepts)
          .sort((a, b) => (activeSet.has(b.id) ? 10 : 0) + b.activation - ((activeSet.has(a.id) ? 10 : 0) + a.activation))
          .slice(0, 8);
        orbitNodes.forEach((node, i) => {
          const isHot = activeSet.has(node.id) || st.lastSignalIds.includes(node.id);
          const ang = t * 0.25 + (i / Math.max(1, orbitNodes.length)) * Math.PI * 2;
          const rx = Math.min(w, h) * 0.39;
          const ry = Math.min(w, h) * 0.35;
          const px = cx + Math.cos(ang) * rx;
          const py = cy + Math.sin(ang) * ry;

          if (isHot) {
            ctx.strokeStyle = dark ? 'rgba(56,189,248,0.28)' : 'rgba(2,132,199,0.26)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(px, py);
            ctx.stroke();
          }
          ctx.fillStyle = isHot ? '#38BDF8' : dark ? 'rgba(232,168,73,0.65)' : 'rgba(217,130,43,0.75)';
          ctx.beginPath();
          ctx.arc(px, py, isHot ? 4 : 2.6, 0, Math.PI * 2);
          ctx.fill();

          if (isHot) {
            ctx.font = '500 10px "JetBrains Mono", monospace';
            ctx.fillStyle = dark ? 'rgba(230,236,245,0.85)' : 'rgba(15,23,42,0.85)';
            ctx.textAlign = 'center';
            ctx.fillText(node.label, px, py - 9);
          }
        });
      } else {
        // Full interactive force-directed neural graph with living butterfly anchor behind
        const nodes = simNodesRef.current;
        const nodeMap = new Map(nodes.map((n) => [n.id, n]));
        const maxSpan = Math.min(w, h) * 0.44;

        // Faint coordinate grid
        ctx.strokeStyle = dark ? 'rgba(148,163,184,0.05)' : 'rgba(15,23,42,0.05)';
        ctx.lineWidth = 1;
        const step = 48;
        for (let x = cx % step; x < w; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = cy % step; y < h; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        // Subtle metamorphosis organism silhouette anchoring the neural space
        ctx.save();
        ctx.globalAlpha = dark ? 0.22 : 0.16;
        drawOrganism(ctx, cx, cy, Math.min(w, h) / 290, currentStage, t, dark, pulse * 0.6);
        ctx.restore();

        // Force-directed simulation step
        for (let i = 0; i < nodes.length; i++) {
          const a = nodes[i];
          if (a === dragNodeRef.current) continue;
          // Center pull
          a.vx += -a.x * 0.0022;
          a.vy += -a.y * 0.0022;
          for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy + 1;
            if (distSq < 18000) {
              const force = 190 / distSq;
              const fx = dx * force;
              const fy = dy * force;
              a.vx -= fx;
              a.vy -= fy;
              if (b !== dragNodeRef.current) {
                b.vx += fx;
                b.vy += fy;
              }
            }
          }
        }

        for (const e of st.edges) {
          const a = nodeMap.get(e.source);
          const b = nodeMap.get(e.target);
          if (!a || !b) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ideal = 82 + (1 - e.weight) * 58;
          const pull = (dist - ideal) * 0.004 * e.weight;
          const fx = (dx / dist) * pull;
          const fy = (dy / dist) * pull;
          if (a !== dragNodeRef.current) {
            a.vx += fx;
            a.vy += fy;
          }
          if (b !== dragNodeRef.current) {
            b.vx -= fx;
            b.vy -= fy;
          }
        }

        for (const n of nodes) {
          if (n === dragNodeRef.current) continue;
          n.vx *= 0.86;
          n.vy *= 0.86;
          n.x = Math.max(-maxSpan * 1.35, Math.min(maxSpan * 1.35, n.x + n.vx));
          n.y = Math.max(-maxSpan * 0.96, Math.min(maxSpan * 0.96, n.y + n.vy));
        }

        // Draw edges & traveling neural signal pulses
        const selId = selectedRef.current;
        const hovId = hoverNodeRef.current?.id || null;
        for (const e of st.edges) {
          const a = nodeMap.get(e.source);
          const b = nodeMap.get(e.target);
          if (!a || !b) continue;
          const highlighted =
            e.source === selId ||
            e.target === selId ||
            e.source === hovId ||
            e.target === hovId ||
            (st.lastSignalIds.includes(e.source) && st.lastSignalIds.includes(e.target));

          ctx.strokeStyle = highlighted
            ? e.relation === 'opposite'
              ? 'rgba(244,63,94,0.75)'
              : e.origin === 'cikarim'
                ? 'rgba(56,189,248,0.8)'
                : 'rgba(232,168,73,0.85)'
            : e.origin === 'cikarim'
              ? dark
                ? 'rgba(56,189,248,0.2)'
                : 'rgba(2,132,199,0.22)'
              : dark
                ? `rgba(148,163,184,${0.12 + e.weight * 0.2})`
                : `rgba(15,23,42,${0.08 + e.weight * 0.16})`;

          if (e.origin === 'cikarim') ctx.setLineDash([4, 4]);
          ctx.lineWidth = highlighted ? 1.8 : 0.9 + e.weight * 0.6;
          ctx.beginPath();
          ctx.moveTo(cx + a.x, cy + a.y);
          ctx.lineTo(cx + b.x, cy + b.y);
          ctx.stroke();
          ctx.setLineDash([]);

          if (highlighted) {
            const p = (t * 0.8 + e.weight) % 1;
            const px = cx + a.x + (b.x - a.x) * p;
            const py = cy + a.y + (b.y - a.y) * p;
            ctx.fillStyle = e.origin === 'cikarim' ? '#38BDF8' : '#E8A849';
            ctx.beginPath();
            ctx.arc(px, py, 2.6, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Draw nodes & crisp labels
        ctx.textAlign = 'center';
        for (const n of nodes) {
          const isSelected = n.id === selId;
          const isHovered = n.id === hovId;
          const isHot = activeSet.has(n.id) || st.lastSignalIds.includes(n.id);
          const nx = cx + n.x;
          const ny = cy + n.y;

          if (isSelected || isHovered || isHot) {
            ctx.strokeStyle = isSelected ? '#E8A849' : 'rgba(56,189,248,0.55)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(nx, ny, n.radius + 5, 0, Math.PI * 2);
            ctx.stroke();
          }

          ctx.fillStyle =
            n.origin === 'kullanici'
              ? '#E8A849'
              : n.origin === 'metin'
                ? '#38BDF8'
                : n.origin === 'cikarim'
                  ? '#818CF8'
                  : dark
                    ? '#CBD5E1'
                    : '#334155';
          ctx.beginPath();
          ctx.arc(nx, ny, n.radius, 0, Math.PI * 2);
          ctx.fill();

          if (n.radius >= 8 || isSelected || isHovered || isHot || nodes.length <= 50) {
            ctx.font = `${isSelected || isHovered ? '600' : '500'} ${isSelected || isHovered ? 12 : 11}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = dark ? 'rgba(230,236,245,0.92)' : 'rgba(15,23,42,0.9)';
            ctx.fillText(n.label, nx, ny - n.radius - 6);
          }
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [mode, onSelectConcept]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block touch-none"
      aria-label="Koza canlı sinir ağı ve dönüşüm görselleştirmesi"
    />
  );
}
