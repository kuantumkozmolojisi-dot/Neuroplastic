import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {ConceptNode, KozaMemoryState, NeuralPulseEvent, StageId} from '../engine/types';
import {GraphFilter} from './NeuralButterflyCanvas';

interface NeuralBrain3DProps {
  state: KozaMemoryState;
  stage: StageId;
  activeIds?: string[];
  selectedId?: string | null;
  onSelectConcept?: (id: string | null) => void;
  isDark: boolean;
  filter?: GraphFilter | 'conflict';
  pulseSpeed?: number;
  resetCameraKey?: number;
}

interface Node3DRecord {
  id: string;
  label: string;
  origin: ConceptNode['origin'];
  verificationStatus: ConceptNode['verificationStatus'];
  group: THREE.Group;
  core: THREE.Mesh;
  shell: THREE.Mesh;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshStandardMaterial;
  targetPos: THREE.Vector3;
  baseRadius: number;
  phase: number;
  burst: number;
  energy: number;
  visible: boolean;
}

interface Edge3DRecord {
  id: string;
  source: string;
  target: string;
  curve: THREE.QuadraticBezierCurve3;
  line: THREE.Line;
  lineMat: THREE.LineBasicMaterial;
  polarity: 1 | -1;
  verificationStatus: string;
  origin: string;
}

interface ActivePulse3D {
  id: string;
  edgeId: string;
  source: string;
  target: string;
  localStart: number;
  durationMs: number;
  kind: NeuralPulseEvent['kind'];
  strength: number;
}

interface LabelProjection {
  id: string;
  label: string;
  x: number;
  y: number;
  active: boolean;
  selected: boolean;
  isConflict: boolean;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vCtrl = new THREE.Vector3();
const _vProj = new THREE.Vector3();
const _vCamTarget = new THREE.Vector3();
const _vCamDesired = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _col = new THREE.Color();

function hash3D(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function getNodeColorHex(
  origin: ConceptNode['origin'],
  status: ConceptNode['verificationStatus'],
  isDark: boolean,
): number {
  if (status === 'celiskili') return 0xf43f5e; // rose contradiction
  if (status === 'dogrulandi') return 0x10b981; // emerald verified
  if (origin === 'kullanici') return 0xe8a849; // amber user-taught
  if (origin === 'metin' || origin === 'paket') return 0x38bdf8; // sky knowledge
  if (origin === 'cikarim' || origin === 'arastirma') return 0x818cf8; // indigo hypothesis
  return isDark ? 0xcbd5e1 : 0x475569; // slate neutral
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function NeuralBrain3D({
  state,
  stage,
  activeIds = [],
  selectedId = null,
  onSelectConcept,
  isDark,
  filter = 'all',
  pulseSpeed = 1,
  resetCameraKey = 0,
}: NeuralBrain3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(state);
  const stageRef = useRef(stage);
  const activeSetRef = useRef<Set<string>>(new Set(activeIds));
  const selectedRef = useRef<string | null>(selectedId);
  const onSelectRef = useRef(onSelectConcept);
  const isDarkRef = useRef(isDark);
  const filterRef = useRef(filter);
  const speedRef = useRef(pulseSpeed);

  const rebuildGraphRef = useRef<(() => void) | null>(null);
  const focusCameraRef = useRef<((nodeId: string | null) => void) | null>(null);
  const updateThemeRef = useRef<((dark: boolean) => void) | null>(null);

  const [labels, setLabels] = useState<LabelProjection[]>([]);
  const [contextLost, setContextLost] = useState(false);

  const pulsesQueueRef = useRef<ActivePulse3D[]>([]);
  const seenPulsesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    stateRef.current = state;
    if (state.recentPulses && state.recentPulses.length > 0) {
      const nowPerf = performance.now();
      const nowEpoch = Date.now();
      for (const p of state.recentPulses) {
        if (seenPulsesRef.current.has(p.id)) continue;
        seenPulsesRef.current.add(p.id);
        const offset = Math.max(-180, p.startTime - nowEpoch);
        pulsesQueueRef.current.push({
          id: p.id,
          edgeId: p.edgeId,
          source: p.source,
          target: p.target,
          localStart: nowPerf + offset,
          durationMs: p.durationMs,
          kind: p.kind,
          strength: p.strength,
        });
      }
      if (seenPulsesRef.current.size > 500) {
        seenPulsesRef.current = new Set(Array.from(seenPulsesRef.current).slice(-180));
      }
    }
    rebuildGraphRef.current?.();
  }, [state]);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  useEffect(() => {
    activeSetRef.current = new Set(activeIds);
  }, [activeIds]);
  useEffect(() => {
    selectedRef.current = selectedId;
    focusCameraRef.current?.(selectedId);
  }, [selectedId]);
  useEffect(() => {
    onSelectRef.current = onSelectConcept;
  }, [onSelectConcept]);
  useEffect(() => {
    isDarkRef.current = isDark;
    updateThemeRef.current?.(isDark);
  }, [isDark]);
  useEffect(() => {
    filterRef.current = filter;
  }, [filter]);
  useEffect(() => {
    speedRef.current = pulseSpeed;
  }, [pulseSpeed]);
  useEffect(() => {
    focusCameraRef.current?.(null);
  }, [resetCameraKey]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const initialBg = isDarkRef.current ? 0x070a0f : 0xf2f5fa;
    scene.background = new THREE.Color(initialBg);
    scene.fog = new THREE.FogExp2(initialBg, 0.022);

    // Studio reflection map via RoomEnvironment (zero external assets)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 160);
    camera.position.set(0, 4.5, 22);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 7;
    controls.maxDistance = 42;
    controls.enablePan = true;

    // 3-point warm/cool studio lighting
    const hemiLight = new THREE.HemisphereLight(0xbfd8ff, isDarkRef.current ? 0x0f172a : 0xdbe4f0, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe7c2, 1.45);
    keyLight.position.set(14, 18, 16);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
    rimLight.position.set(-14, -8, -14);
    scene.add(rimLight);

    // Subtle organic cortical reference rings (visual spatial grounding)
    const haloGroup = new THREE.Group();
    const outerRingGeo = new THREE.TorusGeometry(11.4, 0.025, 10, 96);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: isDarkRef.current ? 0x334155 : 0xcbd5e1,
      transparent: true,
      opacity: 0.35,
    });
    const outerRingA = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRingA.rotation.x = Math.PI * 0.5;
    haloGroup.add(outerRingA);
    const outerRingB = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRingB.rotation.set(Math.PI * 0.24, Math.PI * 0.18, 0);
    haloGroup.add(outerRingB);
    scene.add(haloGroup);

    // Ambient distant synaptic dust cloud via InstancedMesh (depth cue)
    const dustCount = 90;
    const dustGeo = new THREE.SphereGeometry(0.06, 6, 6);
    const dustMat = new THREE.MeshBasicMaterial({
      color: isDarkRef.current ? 0x64748b : 0x94a3b8,
      transparent: true,
      opacity: 0.42,
    });
    const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dustCount; i++) {
      const r = 10 + hash3D(`dr-${i}`) * 14;
      const theta = hash3D(`dt-${i}`) * Math.PI * 2;
      const phi = Math.acos(2 * hash3D(`dp-${i}`) - 1);
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.72,
        r * Math.sin(phi) * Math.sin(theta),
      );
      const s = 0.65 + hash3D(`ds-${i}`) * 0.95;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      dustMesh.setMatrixAt(i, dummy.matrix);
    }
    dustMesh.computeBoundingSphere();
    scene.add(dustMesh);

    const mindGroup = new THREE.Group();
    scene.add(mindGroup);
    const edgesGroup = new THREE.Group();
    mindGroup.add(edgesGroup);
    const nodesGroup = new THREE.Group();
    mindGroup.add(nodesGroup);

    // Shared reusable geometries for multi-part composite neurons
    const coreGeo = new THREE.SphereGeometry(1, 18, 16);
    const shellGeo = new THREE.SphereGeometry(1.38, 18, 16);
    const ringGeo = new THREE.TorusGeometry(1.58, 0.085, 8, 32);
    const shellMatShared = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });

    // Pooled traveling action potential pulse spheres (zero allocation in loop)
    const maxPulses = 28;
    const pulseGeo = new THREE.SphereGeometry(0.18, 10, 10);
    const pulsePool: Array<{mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial}> = [];
    for (let i = 0; i < maxPulses; i++) {
      const mat = new THREE.MeshBasicMaterial({color: 0x38bdf8, transparent: true, opacity: 0.95});
      const mesh = new THREE.Mesh(pulseGeo, mat);
      mesh.visible = false;
      mindGroup.add(mesh);
      pulsePool.push({mesh, mat});
    }

    const nodeRecords = new Map<string, Node3DRecord>();
    const edgeRecords = new Map<string, Edge3DRecord>();
    const pickables: THREE.Object3D[] = [];

    // Smooth camera focus interpolation state
    let transitionActive = false;
    controls.addEventListener('start', () => {
      transitionActive = false;
    });

    focusCameraRef.current = (nodeId: string | null) => {
      if (!nodeId) {
        _vCamTarget.set(0, 0, 0);
        _vCamDesired.set(0, 4.5, 22);
        transitionActive = true;
        return;
      }
      const rec = nodeRecords.get(nodeId);
      if (!rec) return;
      _vCamTarget.copy(rec.targetPos);
      _vDir.copy(rec.targetPos).normalize();
      if (_vDir.lengthSq() < 0.01) _vDir.set(0, 0.2, 1);
      _vCamDesired.copy(rec.targetPos).addScaledVector(_vDir, 9.5);
      _vCamDesired.y += 1.6;
      transitionActive = true;
    };

    updateThemeRef.current = (dark: boolean) => {
      const bg = dark ? 0x070a0f : 0xf2f5fa;
      scene.background = new THREE.Color(bg);
      scene.fog = new THREE.FogExp2(bg, 0.022);
      outerRingMat.color.setHex(dark ? 0x334155 : 0xcbd5e1);
      dustMat.color.setHex(dark ? 0x64748b : 0x94a3b8);
      hemiLight.groundColor.setHex(dark ? 0x0f172a : 0xdbe4f0);
    };

    const rebuildGraph = () => {
      const st = stateRef.current;
      const dark = isDarkRef.current;
      const concepts = Object.values(st.concepts)
        .sort((a, b) => b.frequency + b.activation * 4 - (a.frequency + a.activation * 4))
        .slice(0, 72);

      const keepIds = new Set(concepts.map((c) => c.id));

      // Dispose removed nodes
      for (const [id, rec] of nodeRecords.entries()) {
        if (!keepIds.has(id)) {
          nodesGroup.remove(rec.group);
          rec.coreMat.dispose();
          rec.ringMat.dispose();
          nodeRecords.delete(id);
        }
      }

      // Compute deterministic organic 3D hemispheric-cortical distribution (Fibonacci sphere shell)
      const count = Math.max(1, concepts.length);
      concepts.forEach((c, idx) => {
        const phi = Math.acos(1 - (2 * (idx + 0.5)) / count);
        const theta = Math.PI * (1 + Math.sqrt(5)) * idx;
        const radialSpread = 4.6 + (c.origin === 'cekirdek' ? 1.4 : 4.2) + hash3D(c.id) * 2.4;
        const x = radialSpread * Math.sin(phi) * Math.cos(theta) * 1.18;
        const y = radialSpread * Math.cos(phi) * 0.72;
        const z = radialSpread * Math.sin(phi) * Math.sin(theta) * 0.92;
        const radius = Math.min(0.82, 0.34 + Math.sqrt(c.frequency) * 0.08);
        const colorHex = getNodeColorHex(c.origin, c.verificationStatus, dark);

        const existing = nodeRecords.get(c.id);
        if (existing) {
          existing.label = c.label;
          existing.origin = c.origin;
          existing.verificationStatus = c.verificationStatus;
          existing.targetPos.set(x, y, z);
          existing.baseRadius = radius;
          existing.energy = Math.max(existing.energy, c.activation);
          existing.coreMat.color.setHex(colorHex);
          existing.ringMat.color.setHex(colorHex);
          return;
        }

        const group = new THREE.Group();
        group.position.set(x * 0.35, y * 0.35, z * 0.35);

        const coreMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.38,
          roughness: 0.32,
          metalness: 0.28,
        });
        const core = new THREE.Mesh(coreGeo, coreMat);
        core.scale.setScalar(radius);
        core.userData.conceptId = c.id;
        core.layers.set(1);
        group.add(core);

        const shell = new THREE.Mesh(shellGeo, shellMatShared);
        shell.scale.setScalar(radius);
        shell.renderOrder = 2;
        group.add(shell);

        const ringMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          roughness: 0.24,
          metalness: 0.78,
          transparent: true,
          opacity: 0.85,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.scale.setScalar(radius);
        ring.rotation.set(hash3D(c.id + 'rx') * Math.PI, hash3D(c.id + 'ry') * Math.PI, 0);
        group.add(ring);

        nodesGroup.add(group);
        nodeRecords.set(c.id, {
          id: c.id,
          label: c.label,
          origin: c.origin,
          verificationStatus: c.verificationStatus,
          group,
          core,
          shell,
          ring,
          coreMat,
          ringMat,
          targetPos: new THREE.Vector3(x, y, z),
          baseRadius: radius,
          phase: hash3D(c.id + 'p') * Math.PI * 2,
          burst: 1.0,
          energy: Math.max(0.45, c.activation),
          visible: true,
        });
      });

      // Rebuild pickables list cleanly
      pickables.length = 0;
      for (const rec of nodeRecords.values()) pickables.push(rec.core);

      // Rebuild curved 3D axons
      for (const rec of edgeRecords.values()) {
        edgesGroup.remove(rec.line);
        rec.line.geometry.dispose();
        rec.lineMat.dispose();
      }
      edgeRecords.clear();

      for (const e of st.edges) {
        const a = nodeRecords.get(e.source);
        const b = nodeRecords.get(e.target);
        if (!a || !b) continue;
        _vA.copy(a.targetPos);
        _vB.copy(b.targetPos);
        _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
        const bend = (hash3D(e.id) - 0.5) * 3.2;
        _vCtrl.copy(_vMid).addScaledVector(_vUp, bend);
        // Subtle radial bow outward so axons don't cut bluntly through core
        const outLen = _vCtrl.length();
        if (outLen > 0.1) _vCtrl.multiplyScalar(1 + 0.12);

        const curve = new THREE.QuadraticBezierCurve3(_vA.clone(), _vCtrl.clone(), _vB.clone());
        const pts = curve.getPoints(18);
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const polarity: 1 | -1 = e.polarity === -1 || e.relation === 'opposite' || e.verificationStatus === 'celiskili' ? -1 : 1;
        const edgeColor =
          polarity === -1
            ? 0xf43f5e
            : e.verificationStatus === 'dogrulandi'
              ? 0x10b981
              : e.origin === 'cikarim' || e.origin === 'arastirma'
                ? 0x818cf8
                : dark
                  ? 0x64748b
                  : 0x94a3b8;

        const lineMat = new THREE.LineBasicMaterial({
          color: edgeColor,
          transparent: true,
          opacity: polarity === -1 ? 0.72 : Math.min(0.75, 0.22 + e.weight * 0.45),
        });
        const line = new THREE.Line(geo, lineMat);
        edgesGroup.add(line);
        edgeRecords.set(e.id, {
          id: e.id,
          source: e.source,
          target: e.target,
          curve,
          line,
          lineMat,
          polarity,
          verificationStatus: e.verificationStatus,
          origin: e.origin,
        });
      }
    };

    rebuildGraphRef.current = rebuildGraph;
    rebuildGraph();

    // Raycasting setup (strictly layer 1 for zero overhead)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let hoveredId: string | null = null;
    let pointerDownPos = {x: 0, y: 0};
    let lastHoverAt = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverAt < 50) return;
      lastHoverAt = now;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      const hitId = hits.length > 0 ? (hits[0].object.userData.conceptId as string) : null;
      hoveredId = hitId;
      canvas.style.cursor = hitId ? 'pointer' : 'grab';
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = {x: ev.clientX, y: ev.clientY};
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moveDist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (moveDist > 6) return; // user was orbiting, not clicking
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      if (hits.length > 0) {
        const id = hits[0].object.userData.conceptId as string;
        const rec = nodeRecords.get(id);
        if (rec) rec.burst = 1.0;
        onSelectRef.current?.(id);
      } else {
        onSelectRef.current?.(null);
      }
    };

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for crisp responsive viewport
    const ro = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Animation loop with software WebGL fence pacing
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let lastAmbientAt = 0;
    let lastLabelSyncAt = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) * 0.001);
      lastTime = now;
      const t = now * 0.001;
      const st = stateRef.current;
      const activeSet = activeSetRef.current;
      const selId = selectedRef.current;
      const filt = filterRef.current;
      const spd = speedRef.current;
      const dark = isDarkRef.current;

      // Gentle cortical breathing rotation when idle
      if (!selId) {
        mindGroup.rotation.y += dt * 0.055;
      }
      haloGroup.rotation.y -= dt * 0.018;
      dustMesh.rotation.y += dt * 0.01;

      if (transitionActive) {
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _vCamTarget.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _vCamTarget.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _vCamTarget.z, 4.5, dt);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _vCamDesired.x, 3.8, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _vCamDesired.y, 3.8, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _vCamDesired.z, 3.8, dt);
        if (camera.position.distanceTo(_vCamDesired) < 0.08) {
          transitionActive = false;
        }
      }
      controls.update();

      // Spontaneous resting-state spike so the digital mind feels alive
      const edgeArr = Array.from(edgeRecords.values());
      if (edgeArr.length > 0 && now - lastAmbientAt > 1700 / spd) {
        lastAmbientAt = now;
        const pick = edgeArr[Math.floor(Math.random() * edgeArr.length)];
        pulsesQueueRef.current.push({
          id: `amb3d-${now}`,
          edgeId: pick.id,
          source: pick.source,
          target: pick.target,
          localStart: now,
          durationMs: Math.round(1050 / spd),
          kind: pick.polarity === -1 ? 'conflict' : pick.origin === 'cikarim' ? 'inferred' : 'spike',
          strength: 0.72,
        });
      }

      // Smoothly animate multi-part neurons
      for (const rec of nodeRecords.values()) {
        const isSel = rec.id === selId;
        const isHov = rec.id === hoveredId;
        const isHot = activeSet.has(rec.id) || st.lastSignalIds.includes(rec.id);

        const vis =
          filt === 'all'
            ? true
            : filt === 'learned'
              ? rec.origin === 'kullanici' || rec.origin === 'metin' || rec.origin === 'arastirma'
              : filt === 'inferred'
                ? rec.origin === 'cikarim' || rec.origin === 'arastirma'
                : filt === 'conflict'
                  ? rec.verificationStatus === 'celiskili'
                  : isHot || isSel || rec.burst > 0.12;
        rec.visible = vis;

        // Smooth glide toward target cortical coordinate + subtle drift
        const driftY = Math.sin(t * 0.9 + rec.phase) * 0.18;
        rec.group.position.x = THREE.MathUtils.damp(rec.group.position.x, rec.targetPos.x, 3.2, dt);
        rec.group.position.y = THREE.MathUtils.damp(rec.group.position.y, rec.targetPos.y + driftY, 3.2, dt);
        rec.group.position.z = THREE.MathUtils.damp(rec.group.position.z, rec.targetPos.z, 3.2, dt);

        rec.burst = Math.max(0, rec.burst - dt * 1.15);
        rec.energy = Math.max(0.15, rec.energy * (1 - dt * 0.45));

        const scaleBoost = 1 + (isSel ? 0.34 : isHov ? 0.2 : isHot ? 0.14 : 0) + rec.burst * 0.28;
        rec.core.scale.setScalar(rec.baseRadius * scaleBoost);
        rec.shell.scale.setScalar(rec.baseRadius * (scaleBoost + 0.08));
        rec.ring.scale.setScalar(rec.baseRadius * (scaleBoost + 0.05));
        rec.ring.rotation.z += dt * (isHot || isSel ? 1.4 : 0.32);

        rec.coreMat.emissiveIntensity =
          (vis ? 0.32 : 0.05) + (isSel ? 0.95 : isHot ? 0.65 : 0) + rec.burst * 0.9;
        rec.coreMat.transparent = !vis;
        rec.coreMat.opacity = vis ? 1 : 0.14;
        rec.ringMat.opacity = vis ? (isSel || isHot ? 0.98 : 0.62) : 0.1;
      }

      // Highlight connected / selected axons
      for (const e of edgeRecords.values()) {
        const isFocus =
          e.source === selId ||
          e.target === selId ||
          e.source === hoveredId ||
          e.target === hoveredId ||
          (activeSet.has(e.source) && activeSet.has(e.target));
        const show =
          filt === 'all'
            ? true
            : filt === 'conflict'
              ? e.polarity === -1
              : filt === 'inferred'
                ? e.origin === 'cikarim' || e.origin === 'arastirma'
                : isFocus || (nodeRecords.get(e.source)?.visible && nodeRecords.get(e.target)?.visible);
        e.line.visible = Boolean(show);
        if (show) {
          e.lineMat.opacity = isFocus
            ? 0.95
            : e.polarity === -1
              ? 0.62
              : dark
                ? 0.26
                : 0.32;
        }
      }

      // Update pooled action-potential pulse spheres along exact 3D Bézier curves
      for (let i = 0; i < pulsePool.length; i++) {
        pulsePool[i].mesh.visible = false;
      }
      const nextQueue: ActivePulse3D[] = [];
      let usedIdx = 0;
      for (const p of pulsesQueueRef.current) {
        const effDur = Math.max(220, p.durationMs / spd);
        const prog = (now - p.localStart) / effDur;
        if (prog > 1.05) continue;
        nextQueue.push(p);
        if (prog < 0 || usedIdx >= maxPulses) continue;
        const edge = edgeRecords.get(p.edgeId);
        if (!edge || !edge.line.visible) continue;
        const clamped = Math.min(1, prog);
        edge.curve.getPoint(clamped, _vA);
        const slot = pulsePool[usedIdx++];
        slot.mesh.visible = true;
        slot.mesh.position.copy(_vA);
        const pulseScale = 0.7 + Math.sin(clamped * Math.PI) * 0.65;
        slot.mesh.scale.setScalar(pulseScale);
        if (p.kind === 'conflict') _col.setHex(0xf43f5e);
        else if (p.kind === 'growth') _col.setHex(0xf6c46d);
        else if (p.kind === 'ltp') _col.setHex(0x34d393);
        else if (p.kind === 'inferred') _col.setHex(0x818cf8);
        else _col.setHex(0x38bdf8);
        slot.mat.color.copy(_col);

        if (clamped > 0.94) {
          const targetRec = nodeRecords.get(p.target);
          if (targetRec) targetRec.burst = Math.max(targetRec.burst, 0.75);
        }
      }
      pulsesQueueRef.current = nextQueue;

      renderer.render(scene, camera);

      // Sync crisp semantic HTML labels at ~14Hz (zero DOM thrash)
      if (now - lastLabelSyncAt > 72) {
        lastLabelSyncAt = now;
        const w = container.clientWidth;
        const h = container.clientHeight;
        const projected: LabelProjection[] = [];
        for (const rec of nodeRecords.values()) {
          if (!rec.visible) continue;
          const isSel = rec.id === selId;
          const isHov = rec.id === hoveredId;
          const isHot = activeSet.has(rec.id) || st.lastSignalIds.includes(rec.id);
          const isConflict = rec.verificationStatus === 'celiskili';
          if (!isSel && !isHov && !isHot && !isConflict && rec.baseRadius < 0.56) continue;

          rec.group.getWorldPosition(_vProj);
          _vProj.y += rec.baseRadius + 0.55;
          _vProj.project(camera);
          if (_vProj.z > 1 || _vProj.z < -1) continue;
          const sx = (_vProj.x * 0.5 + 0.5) * w;
          const sy = (-_vProj.y * 0.5 + 0.5) * h;
          if (sx < 16 || sx > w - 16 || sy < 16 || sy > h - 16) continue;
          projected.push({
            id: rec.id,
            label: rec.label,
            x: sx,
            y: sy,
            active: isHot,
            selected: isSel || isHov,
            isConflict,
          });
        }
        setLabels(projected.slice(0, 18));
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      coreGeo.dispose();
      shellGeo.dispose();
      ringGeo.dispose();
      shellMatShared.dispose();
      pulseGeo.dispose();
      pulsePool.forEach((p) => p.mat.dispose());
      outerRingGeo.dispose();
      outerRingMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      envTex.dispose();
      for (const rec of nodeRecords.values()) {
        rec.coreMat.dispose();
        rec.ringMat.dispose();
      }
      for (const rec of edgeRecords.values()) {
        rec.line.geometry.dispose();
        rec.lineMat.dispose();
      }
      renderer.dispose();
    };
  }, []);

  if (contextLost) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-[#070A0F] text-sm text-slate-600 dark:text-slate-300 px-6 text-center">
        3D görünüm bağlamı yenileniyor. İsterseniz alttaki çubuktan 2D görünüme geçebilirsiniz.
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={mountRef} className="w-full h-full" aria-label="Koza 3D yaşayan nöral zihin" />
      {/* Crisp semantic HTML labels projected above active/selected 3D neurons */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labels.map((lbl) => (
          <div
            key={lbl.id}
            style={{
              transform: `translate(${lbl.x}px, ${lbl.y}px) translate(-50%, -100%)`,
            }}
            className={`absolute top-0 left-0 px-1.5 py-0.5 rounded text-[11px] font-medium whitespace-nowrap select-none transition-opacity ${
              lbl.selected
                ? 'bg-[#E8A849] text-[#090C11] font-semibold'
                : lbl.isConflict
                  ? 'bg-rose-600/90 text-white'
                  : lbl.active
                    ? isDark
                      ? 'bg-[#0D121A]/85 text-[#7DD3FC]'
                      : 'bg-white/90 text-[#0284C7]'
                    : isDark
                      ? 'text-slate-200/80'
                      : 'text-slate-700/85'
            }`}
          >
            {lbl.label}
          </div>
        ))}
      </div>
    </div>
  );
}
