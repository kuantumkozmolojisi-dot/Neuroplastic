import {foldTurkish, stemTurkish} from '../turkishNlp';
import {AcraRule} from './types';

export interface CausalGraphEdge {
  from: string;
  to: string;
  polarity: 1 | -1;
  ruleId: string;
  rawText: string;
}

export interface CausalPathResult {
  from: string;
  to: string;
  nodes: string[];
  edges: CausalGraphEdge[];
  proofText: string;
}

export interface CounterfactualResult {
  removedNode: string;
  affectedDownstream: string[];
  unaffectedNodes: string[];
  summary: string;
}

export interface CausalGraphReport {
  nodeCount: number;
  edgeCount: number;
  cyclesDetected: string[][];
  longestChain: string[];
  missingBridges: Array<{from: string; to: string; reason: string}>;
  counterfactual?: CounterfactualResult;
  proofPaths: CausalPathResult[];
  findings: string[];
  summary: string;
}

function normNode(raw: string): string {
  return foldTurkish(raw).replace(/\s+/g, ' ').trim();
}

function nodeStemSet(raw: string): Set<string> {
  return new Set(
    normNode(raw)
      .split(' ')
      .filter((t) => t.length >= 2)
      .map((t) => stemTurkish(t)),
  );
}

export function nodesMatch(a: string, b: string): boolean {
  const na = normNode(a);
  const nb = normNode(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const sa = nodeStemSet(na);
  const sb = nodeStemSet(nb);
  if (sa.size === 0 || sb.size === 0) return false;
  let shared = 0;
  for (const s of sa) {
    if (sb.has(s)) shared += 1;
  }
  return shared >= Math.min(sa.size, sb.size);
}

export function buildCausalGraph(rules: AcraRule[]): {
  nodes: string[];
  edges: CausalGraphEdge[];
  adjacency: Map<string, CausalGraphEdge[]>;
} {
  const nodeSet = new Set<string>();
  const edges: CausalGraphEdge[] = [];
  const adjacency = new Map<string, CausalGraphEdge[]>();

  for (const r of rules) {
    if (r.kind !== 'kosul' && r.kind !== 'nedensellik' && r.kind !== 'taksonomi') continue;
    const from = normNode(r.antecedent.object);
    const to = normNode(r.consequent.object);
    if (!from || !to) continue;
    nodeSet.add(from);
    nodeSet.add(to);
    const edge: CausalGraphEdge = {
      from,
      to,
      polarity: r.consequent.polarity,
      ruleId: r.id,
      rawText: r.rawText,
    };
    edges.push(edge);
    const list = adjacency.get(from) || [];
    list.push(edge);
    adjacency.set(from, list);
  }

  return {nodes: Array.from(nodeSet), edges, adjacency};
}

function getFuzzyNeighbors(
  node: string,
  allNodes: string[],
  adjacency: Map<string, CausalGraphEdge[]>,
): CausalGraphEdge[] {
  const out: CausalGraphEdge[] = [];
  const seen = new Set<string>();
  for (const candidate of allNodes) {
    if (candidate === node || nodesMatch(candidate, node)) {
      const es = adjacency.get(candidate) || [];
      for (const e of es) {
        const key = `${e.from}->${e.to}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push(e);
        }
      }
    }
  }
  return out;
}

export function areNodesReachable(
  start: string,
  target: string,
  allNodes: string[],
  adjacency: Map<string, CausalGraphEdge[]>,
): boolean {
  return findShortestCausalPath(start, target, allNodes, adjacency) !== null;
}

export function findShortestCausalPath(
  start: string,
  target: string,
  allNodes: string[],
  adjacency: Map<string, CausalGraphEdge[]>,
): CausalPathResult | null {
  if (nodesMatch(start, target)) return null;
  const visited = new Set<string>([normNode(start)]);
  const queue: Array<{node: string; pathNodes: string[]; pathEdges: CausalGraphEdge[]}> = [
    {node: normNode(start), pathNodes: [normNode(start)], pathEdges: []},
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const neighbors = getFuzzyNeighbors(cur.node, allNodes, adjacency);
    for (const edge of neighbors) {
      if (nodesMatch(edge.to, target)) {
        const nodes = [...cur.pathNodes, edge.to];
        const edges = [...cur.pathEdges, edge];
        return {
          from: normNode(start),
          to: edge.to,
          nodes,
          edges,
          proofText: `${nodes.join(' → ')} (${edges.length} adım)`,
        };
      }
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        queue.push({
          node: edge.to,
          pathNodes: [...cur.pathNodes, edge.to],
          pathEdges: [...cur.pathEdges, edge],
        });
      }
    }
  }
  return null;
}

function detectCycles(nodes: string[], adjacency: Map<string, CausalGraphEdge[]>): string[][] {
  const cycles: string[][] = [];
  const state = new Map<string, 0 | 1 | 2>(); // 0 unvisited, 1 visiting, 2 done
  const stack: string[] = [];

  function dfs(u: string): void {
    state.set(u, 1);
    stack.push(u);
    for (const e of adjacency.get(u) || []) {
      const v = e.to;
      const st = state.get(v) || 0;
      if (st === 1) {
        const idx = stack.indexOf(v);
        if (idx >= 0) cycles.push([...stack.slice(idx), v]);
      } else if (st === 0) {
        dfs(v);
      }
    }
    stack.pop();
    state.set(u, 2);
  }

  for (const n of nodes) {
    if ((state.get(n) || 0) === 0) dfs(n);
  }
  return cycles;
}

/**
 * Counterfactual simulation: "X olmasaydı ne olurdu?"
 * Removes node X and finds every downstream effect reachable ONLY through X.
 */
export function simulateCounterfactualRemoval(
  removedQuery: string,
  nodes: string[],
  edges: CausalGraphEdge[],
): CounterfactualResult {
  const targetNorm = normNode(removedQuery);
  const removed = nodes.find((n) => nodesMatch(n, targetNorm)) || targetNorm;

  const fullAdj = new Map<string, CausalGraphEdge[]>();
  const reducedAdj = new Map<string, CausalGraphEdge[]>();
  for (const e of edges) {
    const fl = fullAdj.get(e.from) || [];
    fl.push(e);
    fullAdj.set(e.from, fl);
    if (!nodesMatch(e.from, removed) && !nodesMatch(e.to, removed)) {
      const rl = reducedAdj.get(e.from) || [];
      rl.push(e);
      reducedAdj.set(e.from, rl);
    }
  }

  // Downstream nodes originally reachable from `removed`
  const affected = new Set<string>();
  const q = [removed];
  while (q.length > 0) {
    const cur = q.shift()!;
    for (const e of getFuzzyNeighbors(cur, nodes, fullAdj)) {
      if (!affected.has(e.to) && !nodesMatch(e.to, removed)) {
        affected.add(e.to);
        q.push(e.to);
      }
    }
  }

  // Nodes still reachable from other roots WITHOUT passing through `removed`
  const alternativeSources = nodes.filter(
    (n) => !nodesMatch(n, removed) && !affected.has(n) && (reducedAdj.get(n)?.length || 0) > 0,
  );
  const stillReachable = new Set<string>();
  for (const src of alternativeSources) {
    const rQueue = [src];
    while (rQueue.length > 0) {
      const cur = rQueue.shift()!;
      for (const e of getFuzzyNeighbors(cur, nodes, reducedAdj)) {
        if (!stillReachable.has(e.to)) {
          stillReachable.add(e.to);
          rQueue.push(e.to);
        }
      }
    }
  }

  const uniquelyAffected = Array.from(affected).filter((a) => !stillReachable.has(a));
  const cushioned = Array.from(affected).filter((a) => stillReachable.has(a));

  const summary =
    uniquelyAffected.length > 0
      ? `Karşı-olgusal analiz: "${removed}" olmasaydı şu sonuçlar kesintiye uğrardı: ${uniquelyAffected.join(', ')}${cushioned.length > 0 ? ` (alternatif yolu kalanlar: ${cushioned.join(', ')})` : ''}.`
      : affected.size > 0
        ? `Karşı-olgusal analiz: "${removed}" kaldırılsa bile alternatif yollar nedeniyle [${cushioned.join(', ')}] hâlâ ulaşılabilir.`
        : `Karşı-olgusal analiz: "${removed}" düğümünden çıkan doğrudan bir nedensellik etkisi bulunmadı.`;

  return {
    removedNode: removed,
    affectedDownstream: uniquelyAffected,
    unaffectedNodes: cushioned,
    summary,
  };
}

/**
 * Resolves Turkish anaphora in consecutive sentences from the same topic paragraph:
 * e.g. "Bu meyve C vitamini içerir." / "O, gülgiller familyasındandır." / "Ayrıca lif açısından zengindir."
 */
export function hasTurkishAnaphoraToTopic(sentence: string, prevSentence?: string): boolean {
  const f = foldTurkish(sentence.trim());
  const startsWithAnaphora =
    /^(bu\s+(meyve|bitki|agac|sebze|hayvan|organ|madde|element|gezegen|yontem|sistem|kavram|tur|cins|yaprak|cicek|tohum|urun|durum|olay|kural)|o\b|onun\b|ona\b|onu\b|onda\b|ondan\b|bunlar|bunun|buna|bunu|bunda|bundan|ayrica|bunun yaninda|aynizamanda|ayni zamanda|buna ek olarak|sonuc olarak|dolayisiyla|ozellikle|genellikle|cogunlukla)\b/.test(
      f,
    );
  if (startsWithAnaphora) return true;
  if (prevSentence && prevSentence.length >= 18) {
    // Implicit Turkish pro-drop continuation mentioning a property/benefit verb right after a definitional sentence
    if (/(icerir|zengindir|saglar|tuketilir|yetisir|kullanilir|bulunur|olabilir|yardimci olur|katki saglar|korur|destekler)/.test(f)) {
      return true;
    }
  }
  return false;
}

/**
 * ZİNCİRCİ v1.0 — Multi-Hop Causal Graph, Shortest Proof Path, Cycle & Counterfactual Engine.
 */
export function runCausalGraphAnalysis(params: {
  input: string;
  inputRules: AcraRule[];
  allRules: AcraRule[];
}): CausalGraphReport | null {
  const {input, inputRules, allRules} = params;
  const relevantRules = allRules.filter(
    (r) => r.kind === 'kosul' || r.kind === 'nedensellik' || r.kind === 'taksonomi',
  );
  if (relevantRules.length === 0) return null;

  const {nodes, edges, adjacency} = buildCausalGraph(relevantRules);
  if (edges.length === 0) return null;

  const cycles = detectCycles(nodes, adjacency);
  const findings: string[] = [];

  // Longest chain among input-seeded rules (or all rules when small)
  const searchSpace = inputRules.length >= 2 ? inputRules : relevantRules;
  const gInput = buildCausalGraph(searchSpace);
  let longestChain: string[] = [];
  const proofPaths: CausalPathResult[] = [];

  for (const s of gInput.nodes) {
    for (const t of gInput.nodes) {
      if (s === t) continue;
      const p = findShortestCausalPath(s, t, gInput.nodes, gInput.adjacency);
      if (p) {
        if (p.nodes.length >= 3) proofPaths.push(p);
        if (p.nodes.length > longestChain.length) longestChain = p.nodes;
      }
    }
  }

  // Real missing-bridge check: only flag disconnected pairs from inputRules that are NOT transitively reachable!
  const missingBridges: Array<{from: string; to: string; reason: string}> = [];
  const inputCond = inputRules.filter((r) => r.kind === 'kosul' || r.kind === 'nedensellik');
  for (let i = 0; i < inputCond.length; i++) {
    for (let j = i + 1; j < inputCond.length; j++) {
      const a = inputCond[i];
      const b = inputCond[j];
      const aToB =
        nodesMatch(a.consequent.object, b.antecedent.object) ||
        areNodesReachable(a.consequent.object, b.antecedent.object, nodes, adjacency);
      const bToA =
        nodesMatch(b.consequent.object, a.antecedent.object) ||
        areNodesReachable(b.consequent.object, a.antecedent.object, nodes, adjacency);
      if (!aToB && !bToA) {
        missingBridges.push({
          from: a.consequent.object,
          to: b.antecedent.object,
          reason: `"${a.consequent.object}" ile "${b.antecedent.object}" arasında geçişli grafikte dahi bağlantı yok.`,
        });
      }
    }
  }

  if (longestChain.length >= 3) {
    findings.push(`Çok adımlı nedensellik zinciri (${longestChain.length - 1} sıçrama): ${longestChain.join(' → ')}`);
  }
  if (cycles.length > 0) {
    findings.push(`Döngüsel bağımlılık saptandı: ${cycles.map((c) => c.join(' → ')).join(' | ')}`);
  }
  if (missingBridges.length > 0) {
    findings.push(`Grafik doğrulamalı eksik köprü: ${missingBridges[0].reason}`);
  }

  // Counterfactual trigger: "X olmasaydı ne olurdu?" / "X olmasa ne olur?"
  let counterfactual: CounterfactualResult | undefined;
  const cfM = input.match(/([^.,;?\n]+?)\s+(?:olmasaydı|olmasaydi|olmasa|kalksa|dursaydı|dursaydi|kesilmeseydi)\s+(?:ne olur|ne olurdu|hangi)/i);
  if (cfM) {
    const removedRaw = cfM[1].replace(/^(?:eğer|eger|peki)\s+/i, '').trim();
    counterfactual = simulateCounterfactualRemoval(removedRaw, nodes, edges);
    findings.push(counterfactual.summary);
  }

  if (findings.length === 0 && inputRules.length === 0) return null;

  return {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    cyclesDetected: cycles,
    longestChain,
    missingBridges,
    counterfactual,
    proofPaths: proofPaths.slice(0, 4),
    findings,
    summary:
      counterfactual?.summary ||
      (longestChain.length >= 3
        ? `Çok adımlı zincir: ${longestChain.join(' → ')}.`
        : `${nodes.length} düğüm ve ${edges.length} yönlü kenardan oluşan nedensellik grafiği doğrulandı.`),
  };
}
