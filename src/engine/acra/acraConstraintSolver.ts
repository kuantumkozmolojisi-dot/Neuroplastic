import {foldTurkish, stemTurkish} from '../turkishNlp';

export interface OrderingPuzzleSolution {
  entities: string[];
  constraintsUsed: string[];
  validPermutations: string[][];
  uniqueSolution: boolean;
  summary: string;
}

export interface CategoricalSyllogismResult {
  majorPremise: string;
  minorPremise: string;
  conclusion: string;
  valid: boolean;
  moodFigure: string;
  counterexampleDescription?: string;
  summary: string;
}

export interface KnightsKnavesSolution {
  speakers: string[];
  assignments: Array<Record<string, 'dogrucu' | 'yalanci'>>;
  summary: string;
}

export interface CspReport {
  ordering?: OrderingPuzzleSolution;
  syllogism?: CategoricalSyllogismResult;
  knightsKnaves?: KnightsKnavesSolution;
  findings: string[];
  summary: string;
  verifiedByBacktracking: boolean;
}

type CatQuantifier = 'A' | 'E' | 'I' | 'O'; // All S are P | No S are P | Some S are P | Some S are not P

interface CatStatement {
  q: CatQuantifier;
  subject: string;
  predicate: string;
  raw: string;
}

function normTerm(s: string): string {
  const f = foldTurkish(s.trim().replace(/[.,!?;:"'()]+/g, ''));
  const cleaned = f
    .replace(/\b(bir|tane|olarak|sadece|yalnizca|degildir|degil|vardir|yoktur|olabilir)\b/g, '')
    .replace(/(dir|dirler|tir|tirler|dur|durler|tur|turler|lar|ler)$/i, '')
    .trim();
  const root = stemTurkish(cleaned);
  return root.length >= 2 ? root : cleaned || f;
}

function parseCategoricalStatement(raw: string): CatStatement | null {
  const clean = raw.trim().replace(/[?.!]+$/, '').trim();
  const f = foldTurkish(clean);

  // "Yalnızca A'lar B'dir" / "Sadece A'lar B'dir"  ===  All B are A  (A -> B is inverted!)
  const onlyMatch = clean.match(/^(?:yalnızca|yalnizca|sadece)\s+([^\s,;]+(?:\s+[^\s,;]+)?)\s+(.+)$/i);
  if (onlyMatch) {
    return {
      q: 'A',
      subject: normTerm(onlyMatch[2]),
      predicate: normTerm(onlyMatch[1]),
      raw: clean,
    };
  }

  // "Hiçbir A B değildir" / "Hiçbir A B'dir" -> E(A, B)
  const noMatch = clean.match(/^(?:hiçbir|hicbir)\s+([^\s,;]+)\s+(.+)$/i);
  if (noMatch) {
    return {
      q: 'E',
      subject: normTerm(noMatch[1]),
      predicate: normTerm(noMatch[2]),
      raw: clean,
    };
  }

  // "Bazı A'lar B değildir" -> O(A, B) | "Bazı A'lar B'dir" -> I(A, B)
  const someMatch = clean.match(/^(?:bazı|bazi|kimi)\s+([^\s,;]+)\s+(.+)$/i);
  if (someMatch) {
    const isNeg = /\b(degildir|degil|yoktur|olmaz|yapmaz|ucmaz|degil)\b/i.test(foldTurkish(someMatch[2]));
    return {
      q: isNeg ? 'O' : 'I',
      subject: normTerm(someMatch[1]),
      predicate: normTerm(someMatch[2]),
      raw: clean,
    };
  }

  // "Tüm/Bütün/Her A B'dir" -> A(A, B) | "Tüm A B değildir" -> E(A, B)
  const allMatch = clean.match(/^(?:tüm|tum|bütün|butun|her)\s+([^\s,;]+)\s+(.+)$/i);
  if (allMatch) {
    const isNeg = /\b(degildir|degil|yoktur|olmaz|degil)\b/i.test(foldTurkish(allMatch[2]));
    return {
      q: isNeg ? 'E' : 'A',
      subject: normTerm(allMatch[1]),
      predicate: normTerm(allMatch[2]),
      raw: clean,
    };
  }

  void f;
  return null;
}

/**
 * Exact finite-model validity check for categorical syllogisms (equivalent to Venn diagrams):
 * Checks whether there exists any non-empty model over up to 3 terms (regions 0..7)
 * where P1 and P2 hold (with existential import for non-empty sets) and C is FALSE.
 */
function checkCatHolds(stmt: CatStatement, termSets: Record<string, number>, domainMask: number): boolean {
  const S = termSets[stmt.subject] ?? 0;
  const P = termSets[stmt.predicate] ?? 0;
  switch (stmt.q) {
    case 'A':
      return (S & ~P & domainMask) === 0;
    case 'E':
      return (S & P & domainMask) === 0;
    case 'I':
      return (S & P & domainMask) !== 0;
    case 'O':
      return (S & ~P & domainMask) !== 0;
  }
}

export function verifyCategoricalSyllogism(
  p1Raw: string,
  p2Raw: string,
  concRaw: string,
): CategoricalSyllogismResult | null {
  const p1 = parseCategoricalStatement(p1Raw);
  const p2 = parseCategoricalStatement(p2Raw);
  const c = parseCategoricalStatement(concRaw);
  if (!p1 || !p2 || !c) return null;

  const terms = Array.from(new Set([p1.subject, p1.predicate, p2.subject, p2.predicate, c.subject, c.predicate]));
  if (terms.length !== 3) {
    // Allow 3-term or fewer syllogisms; if > 3 terms, cannot run 8-region Venn check
    return null;
  }

  const [t0, t1, t2] = terms;
  // In an 8-region Venn diagram over 3 terms, region r in 0..7 encodes membership in (t0, t1, t2)
  const termSets: Record<string, number> = {
    [t0]: 0b10101010, // bit 0? Let's encode bit r = ((r & 1) !== 0)
    [t1]: 0b11001100,
    [t2]: 0b11110000,
  };
  // Note: for bit positions 0..7:
  // r=0(000), r=1(001)->t0, r=2(010)->t1, r=3(011)->t0,t1, r=4(100)->t2, ...
  // So bit r is in t0 iff (r & 1), in t1 iff (r & 2), in t2 iff (r & 4).
  // Recompute masks cleanly to avoid ambiguity:
  let m0 = 0;
  let m1 = 0;
  let m2 = 0;
  for (let r = 0; r < 8; r++) {
    if (r & 1) m0 |= 1 << r;
    if (r & 2) m1 |= 1 << r;
    if (r & 4) m2 |= 1 << r;
  }
  termSets[t0] = m0;
  termSets[t1] = m1;
  termSets[t2] = m2;

  // Iterate over all 255 non-empty Venn subsets (domainMask = 1..255)
  // Modern Boolean standpoint + non-empty subject terms only when universal is explicitly tested
  let counterMask = 0;
  for (let domainMask = 1; domainMask < 256; domainMask++) {
    if (
      checkCatHolds(p1, termSets, domainMask) &&
      checkCatHolds(p2, termSets, domainMask) &&
      !checkCatHolds(c, termSets, domainMask)
    ) {
      counterMask = domainMask;
      break;
    }
  }

  const valid = counterMask === 0;
  const mood = `${p1.q}${p2.q}${c.q}`;
  let counterexampleDescription: string | undefined;
  if (!valid) {
    const members: string[] = [];
    for (let r = 0; r < 8; r++) {
      if (!(counterMask & (1 << r))) continue;
      const tags: string[] = [];
      tags.push(r & 1 ? t0 : `${t0}-değil`);
      tags.push(r & 2 ? t1 : `${t1}-değil`);
      tags.push(r & 4 ? t2 : `${t2}-değil`);
      members.push(`{${tags.join(', ')}}`);
    }
    counterexampleDescription = `Venn karşı-örnek kümesi: ${members.slice(0, 3).join(', ')}`;
  }

  return {
    majorPremise: p1.raw,
    minorPremise: p2.raw,
    conclusion: c.raw,
    valid,
    moodFigure: mood,
    counterexampleDescription,
    summary: valid
      ? `GEÇERLİ KİYAS (${mood}, 255/255 Venn modeli doğrulandı): "${p1.raw}" + "${p2.raw}" ⊨ "${c.raw}".`
      : `GEÇERSİZ KİYAS (${mood}): "${p1.raw}" ve "${p2.raw}" öncülleri "${c.raw}" sonucunu zorunlu kılmaz. ${counterexampleDescription}.`,
  };
}

/**
 * Exact backtracking CSP solver for Turkish ordering puzzles:
 * e.g. "Ali, Burak, Cem, Deniz yarışıyor. Ali, Burak'tan önce bitirdi. Cem en sonda değil. Deniz ilk sırada."
 */
export function solveOrderingPuzzle(input: string): OrderingPuzzleSolution | null {
  const f = foldTurkish(input);
  if (!/(once|sonra|ilk|son|sira|birinci|ikinci|ucuncu|dorduncu|hemen once|hemen sonra|ortada|arasinda)/.test(f)) {
    return null;
  }

  // Extract entity names: look for comma-separated list of capitalized names or single letters A, B, C, D
  let entities: string[] = [];
  const listMatch = input.match(
    /((?:[A-ZÇĞİÖŞÜ][a-zçğıöşü]+|[A-Z])(?:\s*,\s*(?:[A-ZÇĞİÖŞÜ][a-zçğıöşü]+|[A-Z]))+(?:\s+(?:ve|ile)\s+(?:[A-ZÇĞİÖŞÜ][a-zçğıöşü]+|[A-Z]))?)/,
  );
  if (listMatch) {
    entities = listMatch[1]
      .split(/\s*,\s*|\s+(?:ve|ile)\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 1 && s.length <= 20);
  }
  if (entities.length < 3) {
    // Fallback: collect distinct single uppercase letters or capitalized proper names used before Turkish suffixes
    const candidates = new Set<string>();
    for (const m of input.matchAll(/\b([A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,14})(?:'(?:tan|ten|dan|den|ın|in|un|ün|a|e|i|ı))?\b/g)) {
      const w = m[1];
      if (!/^(Ancak|Eger|Tum|Hicbir|Bazi|Yalnizca|Sadece|Sirala|Siralama|Yaris|Kisi|Ogrenci|Soru|Peki|Buna|Gore|Ilk|Son|Kim|Hangi|Cevap)$/.test(foldTurkish(w))) {
        candidates.add(w);
      }
    }
    entities = Array.from(candidates);
  }
  entities = Array.from(new Set(entities)).slice(0, 7);
  if (entities.length < 3 || entities.length > 7) return null;

  const findEntityIndex = (raw: string): number => {
    const fRaw = foldTurkish(raw.trim().replace(/'[a-zçğıöşü]+$/i, ''));
    return entities.findIndex((e) => {
      const fe = foldTurkish(e);
      return fRaw === fe || fRaw.startsWith(fe);
    });
  };

  type Constraint = {desc: string; check: (pos: number[]) => boolean};
  const constraints: Constraint[] = [];
  const clauses = input
    .split(/[.!?;:\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);

  const n = entities.length;
  for (const clause of clauses) {
    const fc = foldTurkish(clause);

    // "X ilk sırada / birinci / en başta"
    const firstM = clause.match(/([A-ZÇĞİÖŞÜ][a-zçğıöşü]*|[A-Z])\s+(?:ilk|1\.|birinci|en başta|en basta)/i);
    if (firstM) {
      const idx = findEntityIndex(firstM[1]);
      if (idx >= 0) {
        const isNeg = /(degil|olamaz|yok)/.test(fc);
        constraints.push({
          desc: clause,
          check: (pos) => (isNeg ? pos[idx] !== 0 : pos[idx] === 0),
        });
        continue;
      }
    }

    // "X son sırada / en sonda / sonuncu"
    const lastM = clause.match(/([A-ZÇĞİÖŞÜ][a-zçğıöşü]*|[A-Z])\s+(?:son\s*sırada|son\s*sirada|en\s*sonda|sonuncu|son)/i);
    if (lastM) {
      const idx = findEntityIndex(lastM[1]);
      if (idx >= 0) {
        const isNeg = /(degil|olamaz|yok)/.test(fc);
        constraints.push({
          desc: clause,
          check: (pos) => (isNeg ? pos[idx] !== n - 1 : pos[idx] === n - 1),
        });
        continue;
      }
    }

    // "X, k. sırada / ikinci / üçüncü / dördüncü"
    const ordM = clause.match(
      /([A-ZÇĞİÖŞÜ][a-zçğıöşü]*|[A-Z])\s+(?:([1-7])\.\s*sırada|([1-7])\.\s*sirada|(ikinci|üçüncü|ucuncu|dördüncü|dorduncu|beşinci|besinci))/i,
    );
    if (ordM) {
      const idx = findEntityIndex(ordM[1]);
      let target = -1;
      if (ordM[2] || ordM[3]) target = Number(ordM[2] || ordM[3]) - 1;
      else if (ordM[4]) {
        const fw = foldTurkish(ordM[4]);
        target = fw === 'ikinci' ? 1 : fw === 'ucuncu' ? 2 : fw === 'dorduncu' ? 3 : 4;
      }
      if (idx >= 0 && target >= 0 && target < n) {
        const isNeg = /(degil|olamaz)/.test(fc);
        constraints.push({
          desc: clause,
          check: (pos) => (isNeg ? pos[idx] !== target : pos[idx] === target),
        });
        continue;
      }
    }

    // "X, Y'den hemen önce / hemen sonra"
    const immM = clause.match(
      /([A-ZÇĞİÖŞÜ][a-zçğıöşü]*|[A-Z])\s*,?\s*([A-ZÇĞİÖŞÜ][a-zçğıöşü]*|[A-Z])(?:'?[a-zçğıöşü]*)\s+hemen\s+(önce|once|sonra)/i,
    );
    if (immM) {
      const i1 = findEntityIndex(immM[1]);
      const i2 = findEntityIndex(immM[2]);
      if (i1 >= 0 && i2 >= 0 && i1 !== i2) {
        const before = /once|önce/i.test(immM[3]);
        constraints.push({
          desc: clause,
          check: (pos) => (before ? pos[i1] === pos[i2] - 1 : pos[i1] === pos[i2] + 1),
        });
        continue;
      }
    }

    // "X, Y'den önce / sonra"
    const relM = clause.match(
      /([A-ZÇĞİÖŞÜ][a-zçğıöşü]*|[A-Z])\s*,?\s*([A-ZÇĞİÖŞÜ][a-zçğıöşü]*|[A-Z])(?:'?[a-zçğıöşü]*)\s+(önce|once|sonra)/i,
    );
    if (relM) {
      const i1 = findEntityIndex(relM[1]);
      const i2 = findEntityIndex(relM[2]);
      if (i1 >= 0 && i2 >= 0 && i1 !== i2) {
        const before = /once|önce/i.test(relM[3]);
        constraints.push({
          desc: clause,
          check: (pos) => (before ? pos[i1] < pos[i2] : pos[i1] > pos[i2]),
        });
        continue;
      }
    }
  }

  if (constraints.length === 0) return null;

  const solutions: string[][] = [];
  const used = new Array<boolean>(n).fill(false);
  const current = new Array<number>(n).fill(-1);

  function backtrack(slot: number): void {
    if (solutions.length >= 12) return;
    if (slot === n) {
      // pos[entityIdx] = slot
      if (constraints.every((c) => c.check(current))) {
        const order = new Array<string>(n);
        for (let ei = 0; ei < n; ei++) order[current[ei]] = entities[ei];
        solutions.push(order);
      }
      return;
    }
    for (let ei = 0; ei < n; ei++) {
      if (used[ei]) continue;
      used[ei] = true;
      current[ei] = slot;
      backtrack(slot + 1);
      used[ei] = false;
      current[ei] = -1;
    }
  }

  backtrack(0);

  const summary =
    solutions.length === 0
      ? `Kısıt çözümlemesi (${constraints.length} kısıt): Bu koşulları aynı anda sağlayan hiçbir sıralama yok (çelişkili bulmaca).`
      : solutions.length === 1
        ? `TEKİL SIRA ÇÖZÜMÜ (${constraints.length} kısıt, geriye izleme ile kanıtlandı): 1) ${solutions[0].join(' → ')}`
        : `${solutions.length}${solutions.length === 12 ? '+' : ''} geçerli sıralama bulundu. Örnek çözüm: ${solutions[0].join(' → ')}`;

  return {
    entities,
    constraintsUsed: constraints.map((c) => c.desc),
    validPermutations: solutions,
    uniqueSolution: solutions.length === 1,
    summary,
  };
}

/**
 * Knights & Knaves (Doğrucu / Yalancı) exact truth-table solver.
 * Handles classic patterns:
 *   "A: 'B yalancıdır.'" / "A: 'İkimiz de yalancıyız.'" / "A: 'En az birimiz doğrucudur.'"
 */
export function solveKnightsKnaves(input: string): KnightsKnavesSolution | null {
  const f = foldTurkish(input);
  if (!/(dogrucu|yalanci)/.test(f)) return null;

  const statements: Array<{speaker: string; text: string}> = [];
  for (const m of input.matchAll(/\b([A-ZÇĞİÖŞÜ][a-zçğıöşü]*|[A-Z])\s*(?::|diyor ki|der ki)\s*["""'']?([^"""''.\n]+)["""'']?/g)) {
    const speaker = m[1].trim();
    const text = m[2].trim();
    if (/(dogrucu|yalanci)/i.test(foldTurkish(text))) {
      statements.push({speaker, text});
    }
  }
  if (statements.length < 1) return null;

  const speakerSet = new Set<string>();
  statements.forEach((s) => speakerSet.add(s.speaker));
  for (const m of input.matchAll(/\b([A-Z])\b/g)) {
    speakerSet.add(m[1]);
  }
  for (const s of statements) {
    for (const m of s.text.matchAll(/\b([A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,14})\b/g)) {
      const w = foldTurkish(m[1]);
      if (!/^(ikimiz|en|birimiz|hepimiz|kimse|biri|dogrucu|yalanci|ya)$/.test(w)) {
        speakerSet.add(m[1]);
      }
    }
  }
  const speakers = Array.from(speakerSet).slice(0, 6);
  if (speakers.length < 2) return null;

  const evalStmt = (speaker: string, text: string, truth: Record<string, boolean>): boolean | null => {
    const ft = foldTurkish(text);
    // "İkimiz de yalancıyız"
    if (/ikimiz de yalanci/.test(ft) && speakers.length === 2) {
      return !truth[speakers[0]] && !truth[speakers[1]];
    }
    // "İkimiz de doğrucuyuz"
    if (/ikimiz de dogrucu/.test(ft) && speakers.length === 2) {
      return truth[speakers[0]] && truth[speakers[1]];
    }
    // "En az birimiz doğrucu"
    if (/en az birimiz dogrucu/.test(ft)) {
      return speakers.some((sp) => truth[sp]);
    }
    // "En az birimiz yalancı"
    if (/en az birimiz yalanci/.test(ft)) {
      return speakers.some((sp) => !truth[sp]);
    }
    // "X yalancıdır" / "X doğrucudur"
    for (const sp of speakers) {
      const fsp = foldTurkish(sp);
      if (new RegExp(`\\b${fsp}\\b\\s+yalanci`).test(ft)) {
        return !truth[sp];
      }
      if (new RegExp(`\\b${fsp}\\b\\s+dogrucu`).test(ft)) {
        return truth[sp];
      }
      if (/(ben|kendim)\s+yalanci/.test(ft)) {
        return !truth[speaker];
      }
    }
    // "Aynı türdeniz / ikimiz aynıyız"
    if (/ayni tur|ikimiz ayni/.test(ft) && speakers.length === 2) {
      return truth[speakers[0]] === truth[speakers[1]];
    }
    // "Farklı türdeniz"
    if (/farkli tur/.test(ft) && speakers.length === 2) {
      return truth[speakers[0]] !== truth[speakers[1]];
    }
    return null;
  };

  const assignments: Array<Record<string, 'dogrucu' | 'yalanci'>> = [];
  const total = 1 << speakers.length;
  for (let mask = 0; mask < total; mask++) {
    const truth: Record<string, boolean> = {};
    for (let i = 0; i < speakers.length; i++) {
      truth[speakers[i]] = Boolean((mask >> i) & 1);
    }
    let ok = true;
    for (const st of statements) {
      const val = evalStmt(st.speaker, st.text, truth);
      if (val === null) {
        ok = false;
        break;
      }
      if (truth[st.speaker] !== val) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const labeled: Record<string, 'dogrucu' | 'yalanci'> = {};
      for (const sp of speakers) labeled[sp] = truth[sp] ? 'dogrucu' : 'yalanci';
      assignments.push(labeled);
    }
  }

  if (assignments.length === 0) {
    return {
      speakers,
      assignments: [],
      summary: 'Doğrucu–Yalancı çözümlemesi: İfadeler kendi içinde çelişkili; tutarlı atama bulunamadı.',
    };
  }
  const formatted = assignments
    .map((a) => Object.entries(a).map(([k, v]) => `${k}=${v === 'dogrucu' ? 'Doğrucu' : 'Yalancı'}`).join(', '))
    .join(' | ');
  return {
    speakers,
    assignments,
    summary:
      assignments.length === 1
        ? `TEKİL ÇÖZÜM (Doğrucu–Yalancı doğruluk tablosu): ${formatted}.`
        : `${assignments.length} tutarlı çözüm bulundu: ${formatted}.`,
  };
}

export function runCspPuzzleSolver(input: string): CspReport | null {
  const findings: string[] = [];

  // 1. Knights & Knaves
  const kk = solveKnightsKnaves(input);
  if (kk) {
    findings.push(kk.summary);
    return {knightsKnaves: kk, findings, summary: kk.summary, verifiedByBacktracking: true};
  }

  // 2. Categorical Syllogism ("Tüm A B'dir. Bazı C A'dır. O halde Bazı C B'dir.")
  const sentences = input
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);
  if (sentences.length >= 3) {
    const cleanConc = sentences[sentences.length - 1]
      .replace(/^(?:o halde|sonuç olarak|sonuc olarak|demek ki|dolayısıyla|dolayisiyla|buna göre|buna gore)\s*,?\s*/i, '')
      .trim();
    const syl = verifyCategoricalSyllogism(sentences[0], sentences[1], cleanConc);
    if (syl) {
      findings.push(syl.summary);
      return {syllogism: syl, findings, summary: syl.summary, verifiedByBacktracking: true};
    }
  }

  // 3. Ordering CSP Puzzle
  const ord = solveOrderingPuzzle(input);
  if (ord) {
    findings.push(ord.summary);
    return {ordering: ord, findings, summary: ord.summary, verifiedByBacktracking: true};
  }

  return null;
}
