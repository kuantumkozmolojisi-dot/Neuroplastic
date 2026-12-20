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
  showCortex?: boolean;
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
  dendrites: THREE.LineSegments;
  coreMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshStandardMaterial;
  dendriteMat: THREE.LineBasicMaterial;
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
  mesh: THREE.Object3D;
  mat: THREE.Material;
  isTube: boolean;
  polarity: 1 | -1;
  verificationStatus: string;
  origin: string;
  baseOpacity: number;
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
  if (origin === 'cikarim' || origin === 'arastirma') return 0x818cf8; // indigo research/hypothesis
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

/**
 * Multi-octave domain-warped cortical gyri/sulci ridge field.
 * Produces organic winding folds resembling real cerebral cortex.
 */
function corticalFoldNoise(x: number, y: number, z: number): number {
  const wx = x + 0.32 * Math.sin(y * 3.1 + z * 2.4);
  const wy = y + 0.28 * Math.cos(z * 2.9 - x * 2.2);
  const wz = z + 0.34 * Math.sin(x * 2.7 + y * 3.2);
  const ridgeA = Math.sin(wx * 5.2 + Math.cos(wz * 4.4) * 1.4);
  const ridgeB = Math.cos(wy * 5.6 - Math.sin(wx * 4.1) * 1.2);
  const ridgeC = Math.sin((wx + wy + wz) * 3.6);
  const raw = (ridgeA * 0.48 + ridgeB * 0.34 + ridgeC * 0.18);
  // Sharpen sulci valleys and round gyri crowns
  return Math.tanh(raw * 1.55) * 0.55 + Math.abs(raw) * 0.12;
}

/**
 * Generates an anatomically sculpted left (-1) or right (+1) cerebral hemisphere
 * with longitudinal fissure flattening, frontal/temporal/occipital proportions,
 * Sylvian fissure indentation, and realistic gyri/sulci folds.
 */
function buildHemisphereGeometry(side: -1 | 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 56, 42);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    // Flatten medial wall cleanly so the two hemispheres form the longitudinal fissure
    let x = ux;
    if (ux * side < 0) {
      x = ux * 0.22;
    }

    // Anatomical lobe proportions (anterior=+Z, posterior=-Z, superior=+Y)
    let px = x * 4.25 + side * 0.58;
    let py = uy * 4.75 + 0.35;
    let pz = uz * 6.95;

    // Slight frontal pole narrowing & height drop anteriorly
    if (uz > 0.25) {
      const f = (uz - 0.25) / 0.75;
      px *= 1 - f * 0.14;
      py *= 1 - f * 0.12;
    }

    // Occipital lobe tuck inferiorly & slight narrowing posteriorly
    if (uz < -0.3) {
      const b = (-uz - 0.3) / 0.7;
      if (uy < 0) py += b * 1.45 * Math.abs(uy);
      px *= 1 - b * 0.18;
    }

    // Temporal lobe lateral/inferior bulge (classic human brain silhouette!)
    const tempWindow =
      Math.exp(-Math.pow((uz - 0.08) / 0.42, 2)) *
      Math.exp(-Math.pow((uy + 0.42) / 0.34, 2));
    if (ux * side > 0) {
      px += side * tempWindow * 1.15;
    }
    py -= tempWindow * 0.92;

    // Subtle Sylvian (lateral) fissure indentation above temporal lobe
    const sylvian =
      Math.exp(-Math.pow((uy + 0.1 + uz * 0.14) / 0.11, 2)) *
      Math.exp(-Math.pow((uz - 0.1) / 0.45, 2)) *
      Math.max(0, ux * side);

    // Apply cortical gyri & sulci folding more strongly on convex lateral/superior surface
    const medialMask = THREE.MathUtils.clamp(Math.abs(ux) * 1.45, 0.22, 1.0);
    const fold = corticalFoldNoise(ux * 1.15 + side * 0.4, uy * 1.05, uz * 1.25);
    const foldAmp = 0.28 * medialMask;

    const r = Math.max(0.1, Math.hypot(px - side * 0.58, py - 0.35, pz));
    const nx = (px - side * 0.58) / r;
    const ny = (py - 0.35) / r;
    const nz = pz / r;

    const disp = fold * foldAmp - sylvian * 0.48;
    pos.setXYZ(i, px + nx * disp, py + ny * disp, pz + nz * disp);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a finely ridged (foliated) cerebellar hemisphere nestled under the occipital lobe.
 */
function buildCerebellumGeometry(side: -1 | 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 32, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    const folia = Math.sin(uy * 26 + uz * 6) * 0.085;
    const x = ux * 1.85 + side * 1.28;
    const y = uy * 1.25 - 3.35;
    const z = uz * 1.65 - 3.45;
    pos.setXYZ(i, x + ux * folia * 0.6, y + uy * folia * 0.5, z + uz * folia);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a tapering brainstem (midbrain -> pons bulge -> medulla oblongata).
 */
function buildBrainstemGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.05, -6.9),
    new THREE.Vector2(0.62, -6.65),
    new THREE.Vector2(0.76, -5.6),
    new THREE.Vector2(0.95, -4.6),
    new THREE.Vector2(1.22, -3.75), // pons anterior bulge
    new THREE.Vector2(1.16, -3.05),
    new THREE.Vector2(1.38, -2.2),
    new THREE.Vector2(1.05, -1.65),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  // Subtle natural anterior tilt toward bottom
  geo.rotateX(0.24);
  geo.translate(0, 0.25, -1.35);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates radiating organic dendritic arbor branches around a single soma.
 */
function buildDendriteGeometry(seed: string): THREE.BufferGeometry {
  const verts: number[] = [];
  const branchCount = 6;
  for (let i = 0; i < branchCount; i++) {
    const theta = (i / branchCount) * Math.PI * 2 + hash3D(`${seed}dt${i}`) * 0.7;
    const phi = Math.acos(2 * hash3D(`${seed}dp${i}`) - 1);
    const dx = Math.sin(phi) * Math.cos(theta);
    const dy = Math.cos(phi);
    const dz = Math.sin(phi) * Math.sin(theta);

    const startR = 0.95;
    const midR = 1.9 + hash3D(`${seed}dm${i}`) * 0.65;
    const endR = midR + 0.9 + hash3D(`${seed}de${i}`) * 0.6;

    // Slight organic bend at mid segment
    const jx = (hash3D(`${seed}jx${i}`) - 0.5) * 0.6;
    const jy = (hash3D(`${seed}jy${i}`) - 0.5) * 0.6;
    const jz = (hash3D(`${seed}jz${i}`) - 0.5) * 0.6;

    const mx = dx * midR + jx;
    const my = dy * midR + jy;
    const mz = dz * midR + jz;

    verts.push(dx * startR, dy * startR, dz * startR, mx, my, mz);

    // Bifurcating secondary dendrite twigs
    for (let twig = -1; twig <= 1; twig += 2) {
      const tx = mx + dx * (endR - midR) * 0.75 + twig * 0.55 * (-dz);
      const ty = my + dy * (endR - midR) * 0.75 + twig * 0.35;
      const tz = mz + dz * (endR - midR) * 0.75 + twig * 0.55 * dx;
      verts.push(mx, my, mz, tx, ty, tz);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  return geo;
}

/**
 * Computes a deterministic anatomical coordinate inside left or right cerebral cortex volume.
 */
function computeCorticalPosition(c: ConceptNode, idx: number, count: number): THREE.Vector3 {
  const phi = Math.acos(1 - (2 * (idx + 0.5)) / Math.max(1, count));
  const theta = Math.PI * (1 + Math.sqrt(5)) * idx;
  const side = hash3D(c.id + 'hemi') >= 0.5 ? 1 : -1;

  // Keep neurons tucked nicely inside the translucent cortical lobes
  const shellR = c.origin === 'cekirdek' ? 0.55 : 0.72 + hash3D(c.id) * 0.22;
  const rawX = Math.abs(Math.sin(phi) * Math.cos(theta));
  const x = side * (0.95 + rawX * 2.95 * shellR);
  const y = Math.cos(phi) * 3.15 * shellR + 0.35;
  const z = Math.sin(phi) * Math.sin(theta) * 5.25 * shellR;

  // Gently lift posterior nodes above cerebellum
  const yAdj = z < -1.8 && y < -1.5 ? y + 1.35 : y;
  return new THREE.Vector3(x, yAdj, z);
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
  showCortex = true,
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
  const showCortexRef = useRef(showCortex);

  const rebuildGraphRef = useRef<(() => void) | null>(null);
  const focusCameraRef = useRef<((nodeId: string | null) => void) | null>(null);
  const updateThemeRef = useRef<((dark: boolean) => void) | null>(null);
  const updateCortexVisRef = useRef<((show: boolean) => void) | null>(null);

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
    showCortexRef.current = showCortex;
    updateCortexVisRef.current?.(showCortex);
  }, [showCortex]);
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
    renderer.toneMappingExposure = 1.12;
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
    const initialBg = isDarkRef.current ? 0x06090e : 0xf1f5fa;
    scene.background = new THREE.Color(initialBg);
    scene.fog = new THREE.FogExp2(initialBg, 0.02);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // 3/4 lateral establishing view immediately showcasing both lobes, cerebellum & brainstem
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 180);
    camera.position.set(16.5, 5.2, 14.5);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 7;
    controls.maxDistance = 42;
    controls.enablePan = true;
    controls.target.set(0, -0.3, -0.3);

    // 3-point warm/cool studio biological lighting
    const hemiLight = new THREE.HemisphereLight(0xd4e6ff, isDarkRef.current ? 0x0d1526 : 0xd5dfed, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe9ce, 1.55);
    keyLight.position.set(14, 18, 16);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.2);
    rimLight.position.set(-15, 4, -14);
    scene.add(rimLight);

    const underFill = new THREE.DirectionalLight(0x818cf8, 0.45);
    underFill.position.set(0, -14, 6);
    scene.add(underFill);

    // Ambient distant neural dust cloud for spatial depth
    const dustCount = 110;
    const dustGeo = new THREE.SphereGeometry(0.055, 6, 6);
    const dustMat = new THREE.MeshBasicMaterial({
      color: isDarkRef.current ? 0x64748b : 0x94a3b8,
      transparent: true,
      opacity: 0.36,
    });
    const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dustCount; i++) {
      const r = 10.5 + hash3D(`dr-${i}`) * 14;
      const theta = hash3D(`dt-${i}`) * Math.PI * 2;
      const phi = Math.acos(2 * hash3D(`dp-${i}`) - 1);
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.72,
        r * Math.sin(phi) * Math.sin(theta),
      );
      const s = 0.55 + hash3D(`ds-${i}`) * 0.95;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      dustMesh.setMatrixAt(i, dummy.matrix);
    }
    dustMesh.computeBoundingSphere();
    scene.add(dustMesh);

    const mindGroup = new THREE.Group();
    scene.add(mindGroup);

    // === ULTRA-REALISTIC ANATOMICAL CORTEX SHELL GROUP ===
    const cortexGroup = new THREE.Group();
    cortexGroup.visible = showCortexRef.current;
    mindGroup.add(cortexGroup);

    const cortexMat = new THREE.MeshPhysicalMaterial({
      color: isDarkRef.current ? 0x9cc7f5 : 0x64748b,
      emissive: isDarkRef.current ? 0x0c2d4d : 0x94a3b8,
      emissiveIntensity: isDarkRef.current ? 0.35 : 0.08,
      roughness: 0.24,
      metalness: 0.06,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
      transparent: true,
      opacity: isDarkRef.current ? 0.16 : 0.14,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const sulciTraceMat = new THREE.MeshBasicMaterial({
      color: isDarkRef.current ? 0x7dd3fc : 0x334155,
      wireframe: true,
      transparent: true,
      opacity: isDarkRef.current ? 0.042 : 0.032,
      depthWrite: false,
    });

    const leftHemiGeo = buildHemisphereGeometry(-1);
    const rightHemiGeo = buildHemisphereGeometry(1);
    const leftHemi = new THREE.Mesh(leftHemiGeo, cortexMat);
    const rightHemi = new THREE.Mesh(rightHemiGeo, cortexMat);
    leftHemi.renderOrder = 3;
    rightHemi.renderOrder = 3;
    cortexGroup.add(leftHemi, rightHemi);

    // Subtle delicate cortical mesh trace accentuating gyri ridges
    const leftWire = new THREE.Mesh(leftHemiGeo, sulciTraceMat);
    const rightWire = new THREE.Mesh(rightHemiGeo, sulciTraceMat);
    cortexGroup.add(leftWire, rightWire);

    // Foliated Cerebellum (Left & Right cerebellar hemispheres)
    const cerebMat = new THREE.MeshPhysicalMaterial({
      color: isDarkRef.current ? 0x93b4dc : 0x64748b,
      emissive: isDarkRef.current ? 0x102a46 : 0x94a3b8,
      emissiveIntensity: isDarkRef.current ? 0.28 : 0.06,
      roughness: 0.3,
      metalness: 0.05,
      clearcoat: 0.65,
      transparent: true,
      opacity: isDarkRef.current ? 0.22 : 0.18,
      depthWrite: false,
    });
    const leftCerebGeo = buildCerebellumGeometry(-1);
    const rightCerebGeo = buildCerebellumGeometry(1);
    const leftCereb = new THREE.Mesh(leftCerebGeo, cerebMat);
    const rightCereb = new THREE.Mesh(rightCerebGeo, cerebMat);
    leftCereb.renderOrder = 2;
    rightCereb.renderOrder = 2;
    cortexGroup.add(leftCereb, rightCereb);

    // Sculpted Brainstem (pons + medulla)
    const stemGeo = buildBrainstemGeometry();
    const stemMesh = new THREE.Mesh(stemGeo, cerebMat);
    stemMesh.renderOrder = 2;
    cortexGroup.add(stemMesh);

    // Corpus Callosum arched white-matter commissural bridge fibers (Left <-> Right)
    const callosumGeos: THREE.TubeGeometry[] = [];
    const callosumMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0xdbeafe : 0x94a3b8,
      emissive: isDarkRef.current ? 0x38bdf8 : 0x64748b,
      emissiveIntensity: isDarkRef.current ? 0.18 : 0.05,
      roughness: 0.35,
      transparent: true,
      opacity: isDarkRef.current ? 0.28 : 0.24,
      depthWrite: false,
    });
    for (let i = 0; i < 9; i++) {
      const zOff = (i - 4) * 0.62;
      const archH = 1.45 - Math.abs(i - 4) * 0.1;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.1, 0.05, zOff),
        new THREE.Vector3(-0.9, archH, zOff),
        new THREE.Vector3(0, archH + 0.18, zOff),
        new THREE.Vector3(0.9, archH, zOff),
        new THREE.Vector3(2.1, 0.05, zOff),
      ]);
      const tg = new THREE.TubeGeometry(curve, 16, 0.055, 6, false);
      callosumGeos.push(tg);
      const fiber = new THREE.Mesh(tg, callosumMat);
      cortexGroup.add(fiber);
    }

    const edgesGroup = new THREE.Group();
    mindGroup.add(edgesGroup);
    const myelinGroup = new THREE.Group();
    mindGroup.add(myelinGroup);
    const nodesGroup = new THREE.Group();
    mindGroup.add(nodesGroup);

    // Shared reusable geometries for multi-part composite biological neurons
    const coreGeo = new THREE.SphereGeometry(1, 18, 16);
    const shellGeo = new THREE.SphereGeometry(1.42, 16, 14);
    const ringGeo = new THREE.TorusGeometry(1.62, 0.075, 8, 32);
    const myelinNodeGeo = new THREE.SphereGeometry(0.085, 8, 8);
    const myelinMatShared = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0xe0f2fe : 0x475569,
      emissive: isDarkRef.current ? 0x38bdf8 : 0x0284c7,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.25,
      transparent: true,
      opacity: 0.72,
    });
    const shellMatShared = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.15,
      metalness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });

    // Pooled traveling action-potential comet spikes (Head + 2 glowing tail nodes each!)
    const maxPulses = 20;
    const headGeo = new THREE.SphereGeometry(0.16, 10, 10);
    const tailGeo = new THREE.SphereGeometry(0.1, 8, 8);
    const pulsePool: Array<{
      head: THREE.Mesh;
      headMat: THREE.MeshBasicMaterial;
      tail1: THREE.Mesh;
      tailMat1: THREE.MeshBasicMaterial;
      tail2: THREE.Mesh;
      tailMat2: THREE.MeshBasicMaterial;
    }> = [];
    for (let i = 0; i < maxPulses; i++) {
      const headMat = new THREE.MeshBasicMaterial({color: 0x38bdf8, transparent: true, opacity: 0.98});
      const tailMat1 = new THREE.MeshBasicMaterial({color: 0x38bdf8, transparent: true, opacity: 0.58});
      const tailMat2 = new THREE.MeshBasicMaterial({color: 0x38bdf8, transparent: true, opacity: 0.28});
      const head = new THREE.Mesh(headGeo, headMat);
      const tail1 = new THREE.Mesh(tailGeo, tailMat1);
      const tail2 = new THREE.Mesh(tailGeo, tailMat2);
      head.visible = false;
      tail1.visible = false;
      tail2.visible = false;
      mindGroup.add(head, tail1, tail2);
      pulsePool.push({head, headMat, tail1, tailMat1, tail2, tailMat2});
    }

    const nodeRecords = new Map<string, Node3DRecord>();
    const edgeRecords = new Map<string, Edge3DRecord>();
    const pickables: THREE.Object3D[] = [];
    let myelinInstanced: THREE.InstancedMesh | null = null;

    let transitionActive = false;
    controls.addEventListener('start', () => {
      transitionActive = false;
    });

    focusCameraRef.current = (nodeId: string | null) => {
      if (!nodeId) {
        _vCamTarget.set(0, -0.3, -0.3);
        _vCamDesired.set(16.5, 5.2, 14.5);
        transitionActive = true;
        return;
      }
      const rec = nodeRecords.get(nodeId);
      if (!rec) return;
      _vCamTarget.copy(rec.targetPos);
      _vDir.copy(rec.targetPos).normalize();
      if (_vDir.lengthSq() < 0.01) _vDir.set(0.6, 0.2, 0.8);
      _vCamDesired.copy(rec.targetPos).addScaledVector(_vDir, 8.5);
      _vCamDesired.y += 1.4;
      transitionActive = true;
    };

    updateThemeRef.current = (dark: boolean) => {
      const bg = dark ? 0x06090e : 0xf1f5fa;
      scene.background = new THREE.Color(bg);
      scene.fog = new THREE.FogExp2(bg, 0.02);
      cortexMat.color.setHex(dark ? 0x9cc7f5 : 0x64748b);
      cortexMat.emissive.setHex(dark ? 0x0c2d4d : 0x94a3b8);
      cortexMat.emissiveIntensity = dark ? 0.35 : 0.08;
      cortexMat.opacity = dark ? 0.16 : 0.14;
      sulciTraceMat.color.setHex(dark ? 0x7dd3fc : 0x334155);
      sulciTraceMat.opacity = dark ? 0.042 : 0.032;
      cerebMat.color.setHex(dark ? 0x93b4dc : 0x64748b);
      cerebMat.emissive.setHex(dark ? 0x102a46 : 0x94a3b8);
      callosumMat.color.setHex(dark ? 0xdbeafe : 0x94a3b8);
      callosumMat.emissive.setHex(dark ? 0x38bdf8 : 0x64748b);
      myelinMatShared.color.setHex(dark ? 0xe0f2fe : 0x475569);
      dustMat.color.setHex(dark ? 0x64748b : 0x94a3b8);
      hemiLight.groundColor.setHex(dark ? 0x0d1526 : 0xd5dfed);
    };

    updateCortexVisRef.current = (show: boolean) => {
      cortexGroup.visible = show;
    };

    const rebuildGraph = () => {
      const st = stateRef.current;
      const dark = isDarkRef.current;
      const concepts = Object.values(st.concepts)
        .sort((a, b) => b.frequency + b.activation * 4 - (a.frequency + a.activation * 4))
        .slice(0, 72);

      const keepIds = new Set(concepts.map((c) => c.id));

      for (const [id, rec] of nodeRecords.entries()) {
        if (!keepIds.has(id)) {
          nodesGroup.remove(rec.group);
          rec.dendrites.geometry.dispose();
          rec.dendriteMat.dispose();
          rec.coreMat.dispose();
          rec.ringMat.dispose();
          nodeRecords.delete(id);
        }
      }

      const count = Math.max(1, concepts.length);
      concepts.forEach((c, idx) => {
        const pos = computeCorticalPosition(c, idx, count);
        const radius = Math.min(0.46, 0.2 + Math.sqrt(c.frequency) * 0.05);
        const colorHex = getNodeColorHex(c.origin, c.verificationStatus, dark);

        const existing = nodeRecords.get(c.id);
        if (existing) {
          existing.label = c.label;
          existing.origin = c.origin;
          existing.verificationStatus = c.verificationStatus;
          existing.targetPos.copy(pos);
          existing.baseRadius = radius;
          existing.energy = Math.max(existing.energy, c.activation);
          existing.coreMat.color.setHex(colorHex);
          existing.coreMat.emissive.setHex(colorHex);
          existing.ringMat.color.setHex(colorHex);
          existing.dendriteMat.color.setHex(colorHex);
          return;
        }

        const group = new THREE.Group();
        group.position.copy(pos).multiplyScalar(0.5);

        const coreMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.48,
          roughness: 0.28,
          metalness: 0.22,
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
          metalness: 0.72,
          transparent: true,
          opacity: 0.85,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.scale.setScalar(radius);
        ring.rotation.set(hash3D(c.id + 'rx') * Math.PI, hash3D(c.id + 'ry') * Math.PI, 0);
        group.add(ring);

        // Organic radiating dendritic arbor branches around every neuron soma
        const dendriteGeo = buildDendriteGeometry(c.id);
        const dendriteMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.45,
        });
        const dendrites = new THREE.LineSegments(dendriteGeo, dendriteMat);
        dendrites.scale.setScalar(radius * 0.92);
        group.add(dendrites);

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
          dendrites,
          coreMat,
          ringMat,
          dendriteMat,
          targetPos: pos,
          baseRadius: radius,
          phase: hash3D(c.id + 'p') * Math.PI * 2,
          burst: 0.9,
          energy: Math.max(0.45, c.activation),
          visible: true,
        });
      });

      pickables.length = 0;
      for (const rec of nodeRecords.values()) pickables.push(rec.core);

      // Clear previous axons & myelin beads
      for (const rec of edgeRecords.values()) {
        edgesGroup.remove(rec.mesh);
        if (rec.mesh instanceof THREE.Mesh || rec.mesh instanceof THREE.Line) {
          rec.mesh.geometry.dispose();
        }
        rec.mat.dispose();
      }
      edgeRecords.clear();
      if (myelinInstanced) {
        myelinGroup.remove(myelinInstanced);
        myelinInstanced.dispose();
        myelinInstanced = null;
      }

      const sortedEdges = [...st.edges].sort((a, b) => b.weight - a.weight);
      const myelinPositions: THREE.Vector3[] = [];
      let tubeCount = 0;

      for (const e of sortedEdges) {
        const a = nodeRecords.get(e.source);
        const b = nodeRecords.get(e.target);
        if (!a || !b) continue;
        _vA.copy(a.targetPos);
        _vB.copy(b.targetPos);
        _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);

        // Arch inter-hemispheric axons smoothly through corpus callosum ridge
        const crossesMidline = Math.sign(_vA.x) !== Math.sign(_vB.x);
        const bend = (hash3D(e.id) - 0.5) * 1.9;
        _vCtrl.copy(_vMid).addScaledVector(_vUp, crossesMidline ? Math.max(0.95, Math.abs(bend)) : bend);

        const curve = new THREE.QuadraticBezierCurve3(_vA.clone(), _vCtrl.clone(), _vB.clone());
        const polarity: 1 | -1 =
          e.polarity === -1 ||
          e.relation === 'opposite' ||
          e.relation === 'contradicts' ||
          e.verificationStatus === 'celiskili'
            ? -1
            : 1;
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

        const useTube =
          tubeCount < 38 &&
          (polarity === -1 || e.verificationStatus === 'dogrulandi' || e.weight >= 0.58 || crossesMidline);

        if (useTube) {
          tubeCount += 1;
          const tubeRadius = Math.max(0.018, 0.016 + e.myelination * 0.022);
          const geo = new THREE.TubeGeometry(curve, 14, tubeRadius, 6, false);
          const baseOpacity = polarity === -1 ? 0.85 : Math.min(0.78, 0.34 + e.weight * 0.4);
          const mat = new THREE.MeshStandardMaterial({
            color: edgeColor,
            emissive: edgeColor,
            emissiveIntensity: polarity === -1 ? 0.45 : e.verificationStatus === 'dogrulandi' ? 0.25 : 0.12,
            roughness: 0.35,
            metalness: 0.15,
            transparent: true,
            opacity: baseOpacity,
          });
          const mesh = new THREE.Mesh(geo, mat);
          edgesGroup.add(mesh);
          edgeRecords.set(e.id, {
            id: e.id,
            source: e.source,
            target: e.target,
            curve,
            mesh,
            mat,
            isTube: true,
            polarity,
            verificationStatus: e.verificationStatus,
            origin: e.origin,
            baseOpacity,
          });

          // Place subtle myelin beads along major axons (Nodes of Ranvier cadence)
          if (e.myelination >= 0.45) {
            myelinPositions.push(curve.getPoint(0.28), curve.getPoint(0.5), curve.getPoint(0.72));
          }
        } else {
          const pts = curve.getPoints(16);
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          const baseOpacity = polarity === -1 ? 0.72 : Math.min(0.52, 0.16 + e.weight * 0.32);
          const mat = new THREE.LineBasicMaterial({
            color: edgeColor,
            transparent: true,
            opacity: baseOpacity,
          });
          const line = new THREE.Line(geo, mat);
          edgesGroup.add(line);
          edgeRecords.set(e.id, {
            id: e.id,
            source: e.source,
            target: e.target,
            curve,
            mesh: line,
            mat,
            isTube: false,
            polarity,
            verificationStatus: e.verificationStatus,
            origin: e.origin,
            baseOpacity,
          });
        }
      }

      if (myelinPositions.length > 0) {
        myelinInstanced = new THREE.InstancedMesh(myelinNodeGeo, myelinMatShared, myelinPositions.length);
        const mDummy = new THREE.Object3D();
        myelinPositions.forEach((p, idx) => {
          mDummy.position.copy(p);
          mDummy.scale.setScalar(0.55);
          mDummy.updateMatrix();
          myelinInstanced!.setMatrixAt(idx, mDummy.matrix);
        });
        myelinInstanced.computeBoundingSphere();
        myelinGroup.add(myelinInstanced);
      }
    };

    rebuildGraphRef.current = rebuildGraph;
    rebuildGraph();

    // Raycasting strictly on layer 1 (neuron cores)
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
      if (moveDist > 6) return;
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

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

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

      // Gentle slow rotation showcasing anatomical hemispheres + subtle biological breathing pulse
      if (!selId) {
        mindGroup.rotation.y += dt * 0.065;
      }
      const breathe = 1 + Math.sin(t * 1.15) * 0.012;
      cortexGroup.scale.setScalar(breathe);
      dustMesh.rotation.y += dt * 0.009;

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

      // Gentle resting-state neural firing
      const edgeArr = Array.from(edgeRecords.values());
      if (edgeArr.length > 0 && now - lastAmbientAt > 1450 / spd) {
        lastAmbientAt = now;
        const pick = edgeArr[Math.floor(Math.random() * edgeArr.length)];
        pulsesQueueRef.current.push({
          id: `amb3d-${now}`,
          edgeId: pick.id,
          source: pick.source,
          target: pick.target,
          localStart: now,
          durationMs: Math.round(980 / spd),
          kind: pick.polarity === -1 ? 'conflict' : pick.origin === 'cikarim' ? 'inferred' : 'spike',
          strength: 0.78,
        });
      }

      // Animate neurons inside cortical volume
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

        const driftY = Math.sin(t * 0.9 + rec.phase) * 0.08;
        rec.group.position.x = THREE.MathUtils.damp(rec.group.position.x, rec.targetPos.x, 3.2, dt);
        rec.group.position.y = THREE.MathUtils.damp(rec.group.position.y, rec.targetPos.y + driftY, 3.2, dt);
        rec.group.position.z = THREE.MathUtils.damp(rec.group.position.z, rec.targetPos.z, 3.2, dt);

        rec.burst = Math.max(0, rec.burst - dt * 1.1);
        rec.energy = Math.max(0.15, rec.energy * (1 - dt * 0.45));

        const scaleBoost = 1 + (isSel ? 0.42 : isHov ? 0.24 : isHot ? 0.16 : 0) + rec.burst * 0.34;
        rec.core.scale.setScalar(rec.baseRadius * scaleBoost);
        rec.shell.scale.setScalar(rec.baseRadius * (scaleBoost + 0.08));
        rec.ring.scale.setScalar(rec.baseRadius * (scaleBoost + 0.06));
        rec.ring.rotation.z += dt * (isHot || isSel ? 1.5 : 0.35);
        rec.dendrites.scale.setScalar(rec.baseRadius * (0.95 + (isSel || isHot ? 0.25 : 0)));

        rec.coreMat.emissiveIntensity =
          (vis ? 0.42 : 0.05) + (isSel ? 1.15 : isHot ? 0.78 : 0) + rec.burst * 1.05;
        rec.coreMat.transparent = !vis;
        rec.coreMat.opacity = vis ? 1 : 0.12;
        rec.ringMat.opacity = vis ? (isSel || isHot ? 0.98 : 0.62) : 0.08;
        rec.dendriteMat.opacity = vis ? (isSel || isHot ? 0.85 : 0.38) : 0.05;
      }

      // Update axon visibility & highlight active pathways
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
        e.mesh.visible = Boolean(show);
        if (show) {
          const op = isFocus ? 0.96 : e.baseOpacity * (dark ? 0.92 : 1.0);
          (e.mat as THREE.Material & {opacity: number}).opacity = op;
        }
      }

      // Update pooled comet-tail action potentials streaking along 3D curves
      for (let i = 0; i < pulsePool.length; i++) {
        pulsePool[i].head.visible = false;
        pulsePool[i].tail1.visible = false;
        pulsePool[i].tail2.visible = false;
      }
      const nextQueue: ActivePulse3D[] = [];
      let usedIdx = 0;
      for (const p of pulsesQueueRef.current) {
        const effDur = Math.max(220, p.durationMs / spd);
        const prog = (now - p.localStart) / effDur;
        if (prog > 1.08) continue;
        nextQueue.push(p);
        if (prog < 0 || usedIdx >= maxPulses) continue;
        const edge = edgeRecords.get(p.edgeId);
        if (!edge || !edge.mesh.visible) continue;

        const slot = pulsePool[usedIdx++];
        if (p.kind === 'conflict') _col.setHex(0xf43f5e);
        else if (p.kind === 'growth') _col.setHex(0xf6c46d);
        else if (p.kind === 'ltp') _col.setHex(0x34d393);
        else if (p.kind === 'inferred') _col.setHex(0x818cf8);
        else _col.setHex(0x38bdf8);

        const clamped = Math.min(1, prog);
        edge.curve.getPoint(clamped, _vA);
        slot.head.visible = true;
        slot.head.position.copy(_vA);
        slot.head.scale.setScalar(0.68 + Math.sin(clamped * Math.PI) * 0.65);
        slot.headMat.color.copy(_col);

        if (clamped > 0.05) {
          edge.curve.getPoint(Math.max(0, clamped - 0.045), _vA);
          slot.tail1.visible = true;
          slot.tail1.position.copy(_vA);
          slot.tail1.scale.setScalar(0.65);
          slot.tailMat1.color.copy(_col);
        }
        if (clamped > 0.1) {
          edge.curve.getPoint(Math.max(0, clamped - 0.095), _vA);
          slot.tail2.visible = true;
          slot.tail2.position.copy(_vA);
          slot.tail2.scale.setScalar(0.45);
          slot.tailMat2.color.copy(_col);
        }

        if (clamped > 0.94) {
          const targetRec = nodeRecords.get(p.target);
          if (targetRec) targetRec.burst = Math.max(targetRec.burst, 0.85);
        }
      }
      pulsesQueueRef.current = nextQueue;

      renderer.render(scene, camera);

      // Sync crisp semantic HTML labels at ~14Hz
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
          if (!isSel && !isHov && !isHot && !isConflict && rec.baseRadius < 0.34) continue;

          rec.group.getWorldPosition(_vProj);
          _vProj.y += rec.baseRadius + 0.42;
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
      leftHemiGeo.dispose();
      rightHemiGeo.dispose();
      leftCerebGeo.dispose();
      rightCerebGeo.dispose();
      stemGeo.dispose();
      cortexMat.dispose();
      sulciTraceMat.dispose();
      cerebMat.dispose();
      callosumGeos.forEach((g) => g.dispose());
      callosumMat.dispose();
      coreGeo.dispose();
      shellGeo.dispose();
      ringGeo.dispose();
      myelinNodeGeo.dispose();
      myelinMatShared.dispose();
      shellMatShared.dispose();
      headGeo.dispose();
      tailGeo.dispose();
      pulsePool.forEach((p) => {
        p.headMat.dispose();
        p.tailMat1.dispose();
        p.tailMat2.dispose();
      });
      dustGeo.dispose();
      dustMat.dispose();
      envTex.dispose();
      for (const rec of nodeRecords.values()) {
        rec.dendrites.geometry.dispose();
        rec.dendriteMat.dispose();
        rec.coreMat.dispose();
        rec.ringMat.dispose();
      }
      for (const rec of edgeRecords.values()) {
        if (rec.mesh instanceof THREE.Mesh || rec.mesh instanceof THREE.Line) {
          rec.mesh.geometry.dispose();
        }
        rec.mat.dispose();
      }
      if (myelinInstanced) myelinInstanced.dispose();
      renderer.dispose();
    };
  }, []);

  if (contextLost) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-[#06090E] text-sm text-slate-600 dark:text-slate-300 px-6 text-center">
        3D görünüm bağlamı yenileniyor. İsterseniz alttaki çubuktan 2D görünüme geçebilirsiniz.
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={mountRef} className="w-full h-full" aria-label="Koza gerçekçi 3D biyolojik beyin ve nöral ağ" />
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
