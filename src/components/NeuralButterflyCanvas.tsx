import {useEffect, useRef} from 'react';
import {ConceptNode, KozaMemoryState, NeuralPulseEvent, StageId} from '../engine/types';

export type GraphFilter = 'all' | 'learned' | 'inferred' | 'active' | 'conflict';

interface NeuralButterflyCanvasProps {
  state: KozaMemoryState;
  stage: StageId;
  activeIds?: string[];
  mode: 'compact' | 'full';
  selectedId?: string | null;
  onSelectConcept?: (id: string | null) => void;
  isDark: boolean;
  filter?: GraphFilter;
  pulseSpeed?: number; // 0.5 to 2.0
  axonGlow?: number; // 0.4 to 1.6
  resetCameraKey?: number;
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
  burst: number; // 0..1 postsynaptic arrival flash
  phase: number;
}

interface ActiveAnimPulse extends NeuralPulseEvent {
  localStart: number;
}

function hashEdge(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

// Compute organic quadratic Bezier control point for a curved axon path
function getAxonControl(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  edgeId: string,
): {cx: number; cy: number} {
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const h = hashEdge(edgeId);
  const sign = h >= 0.5 ? 1 : -1;
  const mag = 16 + (Math.abs(h - 0.5) * 2) * Math.min(54, len * 0.28);
  return {
    cx: mx + (-dy / len) * mag * sign,
    cy: my + (dx / len) * mag * sign,
  };
}

function evalQuad(
  ax: number,
  ay: number,
  cx: number,
  cy: number,
  bx: number,
  by: number,
  t: number,
): {x: number; y: number} {
  const u = 1 - t;
  return {
    x: u * u * ax + 2 * u * t * cx + t * t * bx,
    y: u * u * ay + 2 * u * t * cy + t * t * by,
  };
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
  const breath = 1 + Math.sin(t * 2.1) * 0.032 + pulse * 0.075;

  const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, 124 * breath);
  grad.addColorStop(
    0,
    isDark
      ? `rgba(232,168,73,${0.18 + pulse * 0.14})`
      : `rgba(232,168,73,${0.13 + pulse * 0.09})`,
  );
  grad.addColorStop(0.55, isDark ? 'rgba(56,189,248,0.07)' : 'rgba(56,189,248,0.06)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 124 * breath, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 98, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([2, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, 74, t * 0.11, t * 0.11 + Math.PI * 2);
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
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(Math.sin(t * 1.6) * 4, Math.cos(t * 1.2) * 5, 4 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (stage === 'larva') {
    const segs = 5;
    for (let i = 0; i < segs; i++) {
      const p = i / (segs - 1);
      const x = (p - 0.5) * 78;
      const y = Math.sin(t * 2.6 + i * 0.85) * 8;
      const r = (11 + Math.sin(p * Math.PI) * 9) * (i === segs - 1 ? 1.15 : 1);
      ctx.fillStyle = i % 2 === 0 ? amber : sky;
      ctx.globalAlpha = 0.72 + (i === segs - 1 ? 0.25 : 0);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(39, Math.sin(t * 2.6 + 4 * 0.85) * 8 - 3, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (stage === 'tirtil') {
    const segs = 8;
    for (let i = 0; i < segs; i++) {
      const p = i / (segs - 1);
      const x = (p - 0.5) * 108;
      const y = Math.sin(t * 3.0 + i * 0.72) * 11;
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
    const hx = 54;
    const hy = Math.sin(t * 3.0 + 7 * 0.72) * 11;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(hx + 6, hy - 5);
    ctx.quadraticCurveTo(hx + 20, hy - 22, hx + 26, hy - 18);
    ctx.moveTo(hx + 6, hy + 2);
    ctx.quadraticCurveTo(hx + 22, hy + 14, hx + 28, hy + 8);
    ctx.stroke();
  } else if (stage === 'koza') {
    ctx.strokeStyle = isDark ? 'rgba(230,236,245,0.35)' : 'rgba(15,23,42,0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -98);
    ctx.lineTo(0, -56);
    ctx.stroke();

    ctx.rotate(Math.sin(t * 1.2) * 0.055);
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

    ctx.strokeStyle = isDark ? 'rgba(56,189,248,0.45)' : 'rgba(2,132,199,0.4)';
    ctx.lineWidth = 1;
    for (let y = -34; y <= 34; y += 17) {
      const w = 26 - Math.abs(y) * 0.42;
      ctx.beginPath();
      ctx.moveTo(-w, y);
      ctx.quadraticCurveTo(0, y + 6, w, y);
      ctx.stroke();
    }

    ctx.fillStyle = sky;
    ctx.globalAlpha = 0.65 + Math.sin(t * 3.4) * 0.25;
    ctx.beginPath();
    ctx.ellipse(0, -2, 10 + pulse * 5, 22 + pulse * 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    const flap = 0.8 + Math.sin(t * 2.8) * 0.16 + pulse * 0.1;
    const drawSide = (dir: 1 | -1) => {
      ctx.save();
      ctx.scale(dir * flap, 1);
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

      ctx.fillStyle = dir === -1 ? 'rgba(232,168,73,0.38)' : 'rgba(56,189,248,0.38)';
      ctx.beginPath();
      ctx.moveTo(5, 8);
      ctx.bezierCurveTo(44, 10, 74, 38, 56, 66);
      ctx.bezierCurveTo(38, 86, 10, 56, 3, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = isDark ? 'rgba(248,250,252,0.4)' : 'rgba(15,23,42,0.22)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(6, -2);
      ctx.lineTo(66, -42);
      ctx.moveTo(6, 0);
      ctx.lineTo(74, -14);
      ctx.moveTo(6, 14);
      ctx.lineTo(44, 48);
      ctx.stroke();

      ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
      ctx.beginPath();
      ctx.arc(66, -42, 2.8, 0, Math.PI * 2);
      ctx.arc(44, 48, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawSide(-1);
    drawSide(1);

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(0, 6, 5.2, 34, 0, 0, Math.PI * 2);
    ctx.fill();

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
  filter = 'all',
  pulseSpeed = 1,
  axonGlow = 1,
  resetCameraKey = 0,
}: NeuralButterflyCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simNodesRef = useRef<SimNode[]>([]);
  const pulsesRef = useRef<ActiveAnimPulse[]>([]);
  const seenPulseIdsRef = useRef<Set<string>>(new Set());
  const dragNodeRef = useRef<SimNode | null>(null);
  const panningRef = useRef<{startX: number; startY: number; camX: number; camY: number} | null>(null);
  const cameraRef = useRef<{x: number; y: number; zoom: number}>({x: 0, y: 0, zoom: 1});
  const hoverNodeRef = useRef<SimNode | null>(null);
  const stateRef = useRef(state);
  const stageRef = useRef(stage);
  const activeSetRef = useRef<Set<string>>(new Set(activeIds));
  const selectedRef = useRef<string | null>(selectedId);
  const isDarkRef = useRef(isDark);
  const filterRef = useRef<GraphFilter>(filter);
  const pulseSpeedRef = useRef(pulseSpeed);
  const axonGlowRef = useRef(axonGlow);

  useEffect(() => {
    stateRef.current = state;
    // Ingest new real neural pulse events from the cognitive engine
    if (state.recentPulses && state.recentPulses.length > 0) {
      const nowPerf = performance.now();
      const nowEpoch = Date.now();
      for (const p of state.recentPulses) {
        if (seenPulseIdsRef.current.has(p.id)) continue;
        seenPulseIdsRef.current.add(p.id);
        const offset = Math.max(-200, p.startTime - nowEpoch);
        pulsesRef.current.push({
          ...p,
          localStart: nowPerf + offset,
        });
      }
      // Keep memory tidy
      if (seenPulseIdsRef.current.size > 600) {
        seenPulseIdsRef.current = new Set(Array.from(seenPulseIdsRef.current).slice(-200));
      }
    }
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
  useEffect(() => {
    filterRef.current = filter;
  }, [filter]);
  useEffect(() => {
    pulseSpeedRef.current = pulseSpeed;
  }, [pulseSpeed]);
  useEffect(() => {
    axonGlowRef.current = axonGlow;
  }, [axonGlow]);
  useEffect(() => {
    cameraRef.current = {x: 0, y: 0, zoom: 1};
  }, [resetCameraKey]);

  useEffect(() => {
    if (mode !== 'full') return;
    const concepts = Object.values(state.concepts)
      .sort((a, b) => b.frequency + b.activation * 5 - (a.frequency + a.activation * 5))
      .slice(0, 96);
    const existing = new Map(simNodesRef.current.map((n) => [n.id, n]));
    const next: SimNode[] = concepts.map((c, idx) => {
      const prev = existing.get(c.id);
      if (prev) {
        prev.label = c.label;
        prev.origin = c.origin;
        prev.energy = Math.max(prev.energy, c.activation);
        prev.radius = Math.min(19, 6 + Math.sqrt(c.frequency) * 2.3);
        return prev;
      }
      // Place brand-new user words close to their first connected neighbor so growth cone animation reads dramatically!
      const connectedEdge = state.edges.find((e) => e.source === c.id || e.target === c.id);
      const partnerId = connectedEdge
        ? connectedEdge.source === c.id
          ? connectedEdge.target
          : connectedEdge.source
        : null;
      const partner = partnerId ? existing.get(partnerId) : null;
      const angle = hashEdge(c.id) * Math.PI * 2;
      const startX = partner
        ? partner.x + Math.cos(angle) * 95
        : Math.cos((idx / Math.max(1, concepts.length)) * Math.PI * 2) * (90 + (idx % 5) * 34);
      const startY = partner
        ? partner.y + Math.sin(angle) * 95
        : Math.sin((idx / Math.max(1, concepts.length)) * Math.PI * 2) * (90 + (idx % 5) * 34);

      return {
        id: c.id,
        label: c.label,
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        radius: Math.min(19, 6 + Math.sqrt(c.frequency) * 2.3),
        origin: c.origin,
        energy: c.activation || 0.85,
        burst: 1.0, // Dramatic birth glow on newly created neurons
        phase: hashEdge(c.id + 'p') * Math.PI * 2,
      };
    });
    simNodesRef.current = next;
  }, [state.concepts, state.edges, mode]);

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

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const cam = cameraRef.current;
      return {
        wx: (clientX - rect.left - rect.width / 2 - cam.x) / cam.zoom,
        wy: (clientY - rect.top - rect.height / 2 - cam.y) / cam.zoom,
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (mode !== 'full') return;
      if (panningRef.current) {
        cameraRef.current.x = panningRef.current.camX + (e.clientX - panningRef.current.startX);
        cameraRef.current.y = panningRef.current.camY + (e.clientY - panningRef.current.startY);
        canvas.style.cursor = 'grabbing';
        return;
      }
      const {wx, wy} = screenToWorld(e.clientX, e.clientY);
      if (dragNodeRef.current) {
        dragNodeRef.current.x = wx;
        dragNodeRef.current.y = wy;
        dragNodeRef.current.vx = 0;
        dragNodeRef.current.vy = 0;
        return;
      }
      let hit: SimNode | null = null;
      for (const n of simNodesRef.current) {
        if (Math.hypot(wx - n.x, wy - n.y) <= n.radius + 8) {
          hit = n;
          break;
        }
      }
      hoverNodeRef.current = hit;
      canvas.style.cursor = hit ? 'pointer' : 'grab';
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (mode !== 'full') return;
      const {wx, wy} = screenToWorld(e.clientX, e.clientY);
      for (const n of simNodesRef.current) {
        if (Math.hypot(wx - n.x, wy - n.y) <= n.radius + 9) {
          dragNodeRef.current = n;
          n.burst = 0.85;
          onSelectConcept?.(n.id);
          return;
        }
      }
      panningRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        camX: cameraRef.current.x,
        camY: cameraRef.current.y,
      };
      onSelectConcept?.(null);
    };

    const handlePointerUp = () => {
      dragNodeRef.current = null;
      panningRef.current = null;
    };

    const handleWheel = (e: WheelEvent) => {
      if (mode !== 'full') return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      cameraRef.current.zoom = Math.max(0.45, Math.min(2.6, cameraRef.current.zoom * factor));
    };

    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('wheel', handleWheel, {passive: false});
    window.addEventListener('pointerup', handlePointerUp);

    let lastAmbientSpikeAt = 0;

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
      const speed = pulseSpeedRef.current;
      const glow = axonGlowRef.current;
      const timeSinceSignal = Math.max(0, (Date.now() - st.lastSignalTimestamp) / 1000);
      const globalPulse = Math.max(0, Math.exp(-timeSinceSignal * 0.85));

      ctx.clearRect(0, 0, w, h);

      if (mode === 'compact') {
        const scale = Math.min(w, h) / 252;
        drawOrganism(ctx, cx, cy, scale, currentStage, t, dark, globalPulse);

        const orbitNodes = Object.values(st.concepts)
          .sort(
            (a, b) =>
              (activeSet.has(b.id) ? 10 : 0) +
              b.activation -
              ((activeSet.has(a.id) ? 10 : 0) + a.activation),
          )
          .slice(0, 9);

        orbitNodes.forEach((node, i) => {
          const isHot = activeSet.has(node.id) || st.lastSignalIds.includes(node.id);
          const ang = t * 0.22 + (i / Math.max(1, orbitNodes.length)) * Math.PI * 2;
          const rx = Math.min(w, h) * 0.4;
          const ry = Math.min(w, h) * 0.36;
          const px = cx + Math.cos(ang) * rx;
          const py = cy + Math.sin(ang) * ry;

          // Organic curved filament linking organism to active orbiting words
          if (isHot) {
            const ctrl = getAxonControl(cx, cy, px, py, node.id);
            ctx.strokeStyle = dark ? 'rgba(56,189,248,0.28)' : 'rgba(2,132,199,0.24)';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, px, py);
            ctx.stroke();

            // Action-potential dot traveling smoothly outward
            const pt = evalQuad(cx, cy, ctrl.cx, ctrl.cy, px, py, (t * 0.65 * speed + i * 0.23) % 1);
            ctx.fillStyle = node.origin === 'kullanici' ? '#E8A849' : '#38BDF8';
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }

          // Multi-layered tiny soma
          if (isHot) {
            ctx.fillStyle = node.origin === 'kullanici' ? 'rgba(232,168,73,0.2)' : 'rgba(56,189,248,0.2)';
            ctx.beginPath();
            ctx.arc(px, py, 8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = isHot
            ? node.origin === 'kullanici'
              ? '#E8A849'
              : '#38BDF8'
            : dark
              ? 'rgba(232,168,73,0.55)'
              : 'rgba(217,130,43,0.65)';
          ctx.beginPath();
          ctx.arc(px, py, isHot ? 3.8 : 2.5, 0, Math.PI * 2);
          ctx.fill();

          if (isHot) {
            ctx.font = '500 10px "JetBrains Mono", monospace';
            ctx.fillStyle = dark ? 'rgba(230,236,245,0.88)' : 'rgba(15,23,42,0.88)';
            ctx.textAlign = 'center';
            ctx.fillText(node.label, px, py - 11);
          }
        });
      } else {
        // Full Realistic Biological-Synaptic Network Stage
        const cam = cameraRef.current;
        const nodes = simNodesRef.current;
        const nodeMap = new Map(nodes.map((n) => [n.id, n]));
        const filt = filterRef.current;

        // Subtle ambient spontaneous resting-state action potential every ~2.2s so the mind feels alive
        if (st.edges.length > 0 && now - lastAmbientSpikeAt > 2100 / speed) {
          lastAmbientSpikeAt = now;
          const randEdge = st.edges[Math.floor(Math.random() * st.edges.length)];
          if (randEdge && nodeMap.has(randEdge.source) && nodeMap.has(randEdge.target)) {
            pulsesRef.current.push({
              id: `amb-${now}`,
              edgeId: randEdge.id,
              source: randEdge.source,
              target: randEdge.target,
              startTime: Date.now(),
              localStart: now,
              durationMs: Math.round((880 - randEdge.myelination * 260) / speed),
              strength: 0.48 + randEdge.weight * 0.25,
              kind: randEdge.origin === 'cikarim' ? 'inferred' : 'spike',
              hop: 0,
            });
          }
        }

        // Background subtle scientific coordinate grid
        ctx.strokeStyle = dark ? 'rgba(148,163,184,0.045)' : 'rgba(15,23,42,0.045)';
        ctx.lineWidth = 1;
        const step = 52;
        const ox = (cx + cam.x) % step;
        const oy = (cy + cam.y) % step;
        for (let x = ox; x < w; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = oy; y < h; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(cx + cam.x, cy + cam.y);
        ctx.scale(cam.zoom, cam.zoom);

        // Faint metamorphosis organism behind the neural network
        ctx.save();
        ctx.globalAlpha = dark ? 0.16 : 0.12;
        drawOrganism(ctx, 0, 0, 1.38, currentStage, t, dark, globalPulse * 0.55);
        ctx.restore();

        // Force-directed organic physics with gentle breathing drift
        for (let i = 0; i < nodes.length; i++) {
          const a = nodes[i];
          a.burst = Math.max(0, a.burst - 0.018);
          a.energy = Math.max(0.08, a.energy * 0.992);
          if (a === dragNodeRef.current) continue;
          a.vx += -a.x * 0.0018;
          a.vy += -a.y * 0.0018;
          for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy + 1;
            if (distSq < 28000) {
              const force = 260 / distSq;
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
          const ideal = 104 + (1 - e.weight) * 66;
          const pull = (dist - ideal) * 0.0038 * (0.4 + e.weight);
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
          n.vx *= 0.85;
          n.vy *= 0.85;
          n.x += n.vx;
          n.y += n.vy;
        }

        const selId = selectedRef.current;
        const hovId = hoverNodeRef.current?.id || null;

        const isNodeVisible = (n: SimNode) => {
          if (filt === 'all') return true;
          if (filt === 'learned')
            return n.origin === 'kullanici' || n.origin === 'metin' || n.origin === 'arastirma';
          if (filt === 'inferred') {
            return st.edges.some(
              (e) => e.origin === 'cikarim' && (e.source === n.id || e.target === n.id),
            );
          }
          if (filt === 'conflict') {
            return st.edges.some(
              (e) => e.verificationStatus === 'celiskili' && (e.source === n.id || e.target === n.id),
            );
          }
          if (filt === 'active') {
            return activeSet.has(n.id) || st.lastSignalIds.includes(n.id) || n.id === selId || n.burst > 0.1;
          }
          return true;
        };

        // 1. Render curved myelinated axon pathways
        for (const e of st.edges) {
          const a = nodeMap.get(e.source);
          const b = nodeMap.get(e.target);
          if (!a || !b) continue;
          if (filt === 'inferred' && e.origin !== 'cikarim') continue;
          if (filt === 'conflict' && e.verificationStatus !== 'celiskili') continue;
          if (filt === 'learned' && !isNodeVisible(a) && !isNodeVisible(b)) continue;

          const highlighted =
            e.source === selId ||
            e.target === selId ||
            e.source === hovId ||
            e.target === hovId ||
            (st.lastSignalIds.includes(e.source) && st.lastSignalIds.includes(e.target));

          const ctrl = getAxonControl(a.x, a.y, b.x, b.y, e.id);
          const baseAlpha = highlighted
            ? 0.65
            : e.origin === 'cikarim'
              ? 0.18
              : 0.12 + e.myelination * 0.18;

          // Subtle soft outer myelin sheath glow on reinforced/highlighted pathways
          if (highlighted || e.myelination > 0.68 || e.verificationStatus === 'celiskili') {
            ctx.strokeStyle =
              e.verificationStatus === 'celiskili' || e.relation === 'opposite'
                ? `rgba(244,63,94,${(e.verificationStatus === 'celiskili' ? 0.22 : 0.12) * glow})`
                : e.verificationStatus === 'dogrulandi'
                  ? `rgba(52,211,153,${0.12 * glow})`
                  : e.origin === 'cikarim' || e.relation === 'phonetic'
                    ? `rgba(56,189,248,${0.12 * glow})`
                    : `rgba(232,168,73,${0.13 * glow})`;
            ctx.lineWidth = (4.2 + e.myelination * 2.5);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, b.x, b.y);
            ctx.stroke();
          }

          ctx.strokeStyle =
            e.verificationStatus === 'celiskili' || e.relation === 'opposite'
              ? `rgba(244,63,94,${highlighted || e.verificationStatus === 'celiskili' ? 0.85 : 0.35})`
              : e.verificationStatus === 'dogrulandi' && highlighted
                ? `rgba(52,211,153,${0.82})`
                : e.origin === 'cikarim'
                  ? `rgba(129,140,248,${baseAlpha * (dark ? 1.2 : 1.05)})`
                  : e.origin === 'otomatik' || e.relation === 'phonetic'
                    ? `rgba(56,189,248,${baseAlpha * (dark ? 1.25 : 1.0)})`
                    : highlighted
                      ? `rgba(232,168,73,${0.82})`
                      : dark
                        ? `rgba(148,163,184,${baseAlpha})`
                        : `rgba(15,23,42,${baseAlpha * 0.85})`;

          if (e.verificationStatus === 'celiskili') {
            ctx.setLineDash([4, 4]);
            ctx.lineDashOffset = -t * 14;
          } else if (e.origin === 'cikarim' || e.relation === 'phonetic') {
            ctx.setLineDash([5, 5]);
            ctx.lineDashOffset = -t * 9;
          }
          ctx.lineWidth = (highlighted || e.verificationStatus === 'celiskili' ? 1.85 : 0.8 + e.myelination * 0.9);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, b.x, b.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 2. Render realistic bioluminescent action potentials & axon growth cones
        const alivePulses: ActiveAnimPulse[] = [];
        for (const p of pulsesRef.current) {
          const effDur = Math.max(180, p.durationMs / speed);
          const prog = (now - p.localStart) / effDur;
          if (prog > 1.06) continue;
          alivePulses.push(p);
          if (prog < 0) continue;

          const a = nodeMap.get(p.source);
          const b = nodeMap.get(p.target);
          if (!a || !b) continue;
          const clamped = Math.min(1, prog);
          const ctrl = getAxonControl(a.x, a.y, b.x, b.y, p.edgeId);

          const colRGB =
            p.kind === 'conflict'
              ? '244,63,94' // rose contradiction alert
              : p.kind === 'growth'
                ? '246,196,109' // warm gold sprouting growth cone
                : p.kind === 'inferred'
                  ? '129,140,248' // indigo transitive inference
                  : p.kind === 'ltp'
                    ? '52,211,153' // emerald LTP reinforcement
                    : '56,189,248'; // cerulean action potential spike

          if (p.kind === 'growth') {
            // Draw sprouting axon growing progressively from 0 -> clamped with branching filopodia
            const segs = 18;
            ctx.strokeStyle = `rgba(${colRGB},${0.88 * Math.min(1, glow)})`;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            for (let s = 0; s <= segs; s++) {
              const tt = (s / segs) * clamped;
              const pt = evalQuad(a.x, a.y, ctrl.cx, ctrl.cy, b.x, b.y, tt);
              if (s === 0) ctx.moveTo(pt.x, pt.y);
              else ctx.lineTo(pt.x, pt.y);
            }
            ctx.stroke();

            const tip = evalQuad(a.x, a.y, ctrl.cx, ctrl.cy, b.x, b.y, clamped);
            ctx.fillStyle = `rgba(${colRGB},0.3)`;
            ctx.beginPath();
            ctx.arc(tip.x, tip.y, 11 * glow, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(tip.x, tip.y, 3.2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Action potential comet tail along curved axon
            const tailLen = 0.24;
            const steps = 12;
            for (let s = 0; s < steps; s++) {
              const f0 = Math.max(0, clamped - (s / steps) * tailLen);
              const f1 = Math.max(0, clamped - ((s + 1) / steps) * tailLen);
              const p0 = evalQuad(a.x, a.y, ctrl.cx, ctrl.cy, b.x, b.y, f0);
              const p1 = evalQuad(a.x, a.y, ctrl.cx, ctrl.cy, b.x, b.y, f1);
              const fade = (1 - s / steps) * p.strength * Math.min(1, glow);
              ctx.strokeStyle = `rgba(${colRGB},${fade * 0.9})`;
              ctx.lineWidth = (1 - s / steps) * 3.8 + 0.6;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(p0.x, p0.y);
              ctx.lineTo(p1.x, p1.y);
              ctx.stroke();
            }

            // Crisp white-hot leading spike head
            const head = evalQuad(a.x, a.y, ctrl.cx, ctrl.cy, b.x, b.y, clamped);
            const hGrad = ctx.createRadialGradient(head.x, head.y, 0.5, head.x, head.y, 9 * glow);
            hGrad.addColorStop(0, '#FFFFFF');
            hGrad.addColorStop(0.35, `rgba(${colRGB},0.92)`);
            hGrad.addColorStop(1, `rgba(${colRGB},0)`);
            ctx.fillStyle = hGrad;
            ctx.beginPath();
            ctx.arc(head.x, head.y, 9 * glow, 0, Math.PI * 2);
            ctx.fill();
          }

          // Trigger postsynaptic soma depolarization burst when spike reaches target
          if (clamped >= 0.96) {
            b.burst = Math.max(b.burst, p.strength);
          }
        }
        pulsesRef.current = alivePulses;

        // 3. Render multi-layered biological somas & dendritic spines
        ctx.textAlign = 'center';
        for (const n of nodes) {
          const visible = isNodeVisible(n);
          const alpha = visible ? 1 : 0.16;
          const isSelected = n.id === selId;
          const isHovered = n.id === hovId;
          const isHot = activeSet.has(n.id) || st.lastSignalIds.includes(n.id) || n.burst > 0.08;
          const breatheR = n.radius + Math.sin(t * 2.0 + n.phase) * 0.55;

          const baseRGB =
            n.origin === 'kullanici'
              ? '232,168,73'
              : n.origin === 'metin' || n.origin === 'paket'
                ? '56,189,248'
                : n.origin === 'cikarim' || n.origin === 'arastirma'
                  ? '129,140,248'
                  : dark
                    ? '203,213,225'
                    : '51,65,85';

          ctx.save();
          ctx.globalAlpha = alpha;

          // Subtle expanding depolarization wave ring
          if (n.burst > 0.05) {
            const ringR = breatheR + (1 - n.burst) * 26;
            ctx.strokeStyle = `rgba(${baseRGB},${n.burst * 0.65})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(n.x, n.y, ringR, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Delicate dendritic spines on selected/hovered/active somas
          if (isSelected || isHovered) {
            ctx.strokeStyle = `rgba(${baseRGB},0.45)`;
            ctx.lineWidth = 1;
            for (let k = 0; k < 6; k++) {
              const ang = n.phase + (k / 6) * Math.PI * 2 + t * 0.12;
              const r0 = breatheR + 2;
              const r1 = breatheR + 9;
              ctx.beginPath();
              ctx.moveTo(n.x + Math.cos(ang) * r0, n.y + Math.sin(ang) * r0);
              ctx.lineTo(n.x + Math.cos(ang) * r1, n.y + Math.sin(ang) * r1);
              ctx.stroke();
            }
          }

          // Ambient cytoplasm halo
          if (isSelected || isHovered || isHot) {
            const halo = ctx.createRadialGradient(
              n.x,
              n.y,
              breatheR * 0.3,
              n.x,
              n.y,
              breatheR * (2.4 + n.burst * 0.8) * Math.min(1.25, glow),
            );
            halo.addColorStop(0, `rgba(${baseRGB},${0.35 + n.burst * 0.25})`);
            halo.addColorStop(1, `rgba(${baseRGB},0)`);
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(n.x, n.y, breatheR * (2.4 + n.burst * 0.8) * Math.min(1.25, glow), 0, Math.PI * 2);
            ctx.fill();
          }

          // Layered biological soma sphere
          const somaGrad = ctx.createRadialGradient(
            n.x - breatheR * 0.3,
            n.y - breatheR * 0.3,
            1,
            n.x,
            n.y,
            breatheR,
          );
          somaGrad.addColorStop(0, dark ? '#F8FAFC' : '#FFFFFF');
          somaGrad.addColorStop(0.55, `rgba(${baseRGB},0.92)`);
          somaGrad.addColorStop(1, `rgba(${baseRGB},0.55)`);
          ctx.fillStyle = somaGrad;
          ctx.beginPath();
          ctx.arc(n.x, n.y, breatheR, 0, Math.PI * 2);
          ctx.fill();

          // Outer lipid membrane rim
          ctx.strokeStyle = isSelected
            ? '#F6C46D'
            : dark
              ? 'rgba(255,255,255,0.28)'
              : 'rgba(15,23,42,0.22)';
          ctx.lineWidth = isSelected ? 2 : 1;
          ctx.stroke();

          if (visible && (breatheR >= 7.5 || isSelected || isHovered || isHot || nodes.length <= 58)) {
            ctx.font = `${isSelected || isHovered ? '600' : '500'} ${isSelected || isHovered ? 12 : 11}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = dark ? 'rgba(230,236,245,0.94)' : 'rgba(15,23,42,0.92)';
            ctx.fillText(n.label, n.x, n.y - breatheR - 7);
          }

          ctx.restore();
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('wheel', handleWheel);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [mode, onSelectConcept]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block touch-none"
      aria-label="Koza canlı miyelinli nöral ağ ve dönüşüm görselleştirmesi"
    />
  );
}
