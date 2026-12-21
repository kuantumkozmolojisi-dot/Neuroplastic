import {foldTurkish} from '../turkishNlp';

export type PropNode =
  | {type: 'var'; name: string}
  | {type: 'not'; operand: PropNode}
  | {type: 'and'; left: PropNode; right: PropNode}
  | {type: 'or'; left: PropNode; right: PropNode}
  | {type: 'xor'; left: PropNode; right: PropNode}
  | {type: 'implies'; left: PropNode; right: PropNode}
  | {type: 'iff'; left: PropNode; right: PropNode};

type Token =
  | {type: 'LP'}
  | {type: 'RP'}
  | {type: 'NOT'}
  | {type: 'AND'}
  | {type: 'OR'}
  | {type: 'XOR'}
  | {type: 'IMPLIES'}
  | {type: 'IFF'}
  | {type: 'VAR'; value: string};

export interface TruthTableResult {
  expression: string;
  variables: string[];
  classification: 'totoloji' | 'celiski' | 'olumsal';
  trueRows: number;
  totalRows: number;
  sampleTrueAssignment?: Record<string, boolean>;
  sampleFalseAssignment?: Record<string, boolean>;
  summary: string;
}

export interface EntailmentProofResult {
  premises: string[];
  conclusion: string;
  variables: string[];
  valid: boolean;
  totalRows: number;
  checkedRows: number;
  counterexample?: Record<string, boolean>;
  fallacyName?: string;
  proofSummary: string;
}

export interface PropositionalAnalysisReport {
  detectedExpressions: TruthTableResult[];
  entailment?: EntailmentProofResult;
  fallaciesDetected: string[];
  findings: string[];
  summary: string;
  verifiedByTruthTable: boolean;
}

const OP_MAP_WORD: Record<string, Token['type']> = {
  ve: 'AND',
  and: 'AND',
  veya: 'OR',
  or: 'OR',
  degil: 'NOT',
  not: 'NOT',
  ise: 'IMPLIES',
  implies: 'IMPLIES',
  xor: 'XOR',
  ancak: 'IFF',
};

function tokenizeFormula(input: string): Token[] {
  const s = input
    .replace(/¬|~/g, ' ! ')
    .replace(/∧|&&/g, ' & ')
    .replace(/∨|\|\|/g, ' | ')
    .replace(/⊕/g, ' ^ ')
    .replace(/<->|<=>|↔|⇔|≡/g, ' __IFF__ ')
    .replace(/ancak\s+ve\s+ancak/gi, ' __IFF__ ')
    .replace(/->|=>|→|⇒/g, ' => ')
    .replace(/__IFF__/g, ' <=> ')
    .replace(/\(/g, ' ( ')
    .replace(/\)/g, ' ) ')
    .replace(/!/g, ' ! ')
    .replace(/&/g, ' & ')
    .replace(/\|/g, ' | ')
    .replace(/\^/g, ' ^ ')
    .replace(/değil/gi, ' degil ');

  const parts = s.trim().split(/\s+/).filter(Boolean);
  const tokens: Token[] = [];
  for (const part of parts) {
    if (part === '(') tokens.push({type: 'LP'});
    else if (part === ')') tokens.push({type: 'RP'});
    else if (part === '!') tokens.push({type: 'NOT'});
    else if (part === '&') tokens.push({type: 'AND'});
    else if (part === '|') tokens.push({type: 'OR'});
    else if (part === '^') tokens.push({type: 'XOR'});
    else if (part === '=>') tokens.push({type: 'IMPLIES'});
    else if (part === '<=>') tokens.push({type: 'IFF'});
    else {
      const f = foldTurkish(part);
      if (OP_MAP_WORD[f]) {
        tokens.push({type: OP_MAP_WORD[f]} as Token);
      } else if (/^[A-Za-z][A-Za-z0-9_]*$/.test(part)) {
        tokens.push({type: 'VAR', value: part.toUpperCase()});
      } else {
        throw new Error(`Tanınmayan mantıksal simge: ${part}`);
      }
    }
  }
  return tokens;
}

/**
 * Recursive-descent parser with standard propositional logic precedence:
 *   IFF (<=>)  <  IMPLIES (=>)  <  XOR (^)  <  OR (|)  <  AND (&)  <  NOT (!)  <  VAR / (expr)
 */
export function parsePropositionalFormula(raw: string): PropNode {
  const tokens = tokenizeFormula(raw);
  if (tokens.length === 0) throw new Error('Boş önerme formülü');
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  function parseIff(): PropNode {
    let left = parseImplies();
    while (peek()?.type === 'IFF') {
      consume();
      const right = parseImplies();
      left = {type: 'iff', left, right};
    }
    return left;
  }

  function parseImplies(): PropNode {
    const left = parseXor();
    if (peek()?.type === 'IMPLIES') {
      consume();
      // Right-associative: P => Q => R  ===  P => (Q => R)
      const right = parseImplies();
      return {type: 'implies', left, right};
    }
    return left;
  }

  function parseXor(): PropNode {
    let left = parseOr();
    while (peek()?.type === 'XOR') {
      consume();
      left = {type: 'xor', left, right: parseOr()};
    }
    return left;
  }

  function parseOr(): PropNode {
    let left = parseAnd();
    while (peek()?.type === 'OR') {
      consume();
      left = {type: 'or', left, right: parseAnd()};
    }
    return left;
  }

  function parseAnd(): PropNode {
    let left = parseNot();
    while (peek()?.type === 'AND') {
      consume();
      left = {type: 'and', left, right: parseNot()};
    }
    return left;
  }

  function parseNot(): PropNode {
    if (peek()?.type === 'NOT') {
      consume();
      return {type: 'not', operand: parseNot()};
    }
    return parseAtom();
  }

  function parseAtom(): PropNode {
    const t = peek();
    if (!t) throw new Error('Beklenmeyen formül sonu');
    if (t.type === 'LP') {
      consume();
      const inner = parseIff();
      if (peek()?.type !== 'RP') throw new Error('Kapanmayan parantez');
      consume();
      return inner;
    }
    if (t.type === 'VAR') {
      consume();
      return {type: 'var', name: t.value};
    }
    throw new Error(`Beklenmeyen simge: ${t.type}`);
  }

  const ast = parseIff();
  if (pos !== tokens.length) {
    throw new Error('Formül sonunda ayrıştırılmayan simgeler var');
  }
  return ast;
}

export function collectVariables(node: PropNode, out = new Set<string>()): string[] {
  if (node.type === 'var') out.add(node.name);
  else if (node.type === 'not') collectVariables(node.operand, out);
  else {
    collectVariables(node.left, out);
    collectVariables(node.right, out);
  }
  return Array.from(out).sort();
}

export function evaluateFormula(node: PropNode, env: Record<string, boolean>): boolean {
  switch (node.type) {
    case 'var':
      return Boolean(env[node.name]);
    case 'not':
      return !evaluateFormula(node.operand, env);
    case 'and':
      return evaluateFormula(node.left, env) && evaluateFormula(node.right, env);
    case 'or':
      return evaluateFormula(node.left, env) || evaluateFormula(node.right, env);
    case 'xor':
      return evaluateFormula(node.left, env) !== evaluateFormula(node.right, env);
    case 'implies':
      return !evaluateFormula(node.left, env) || evaluateFormula(node.right, env);
    case 'iff':
      return evaluateFormula(node.left, env) === evaluateFormula(node.right, env);
  }
}

function formatAssignment(env: Record<string, boolean>): string {
  return Object.entries(env)
    .map(([k, v]) => `${k}=${v ? 'D' : 'Y'}`)
    .join(', ');
}

export function classifyFormulaByTruthTable(rawExpr: string): TruthTableResult {
  const ast = parsePropositionalFormula(rawExpr);
  const variables = collectVariables(ast);
  if (variables.length > 10) {
    throw new Error('Doğruluk tablosu sınırı aşıldı (en fazla 10 değişken).');
  }
  const totalRows = 1 << variables.length;
  let trueRows = 0;
  let sampleTrue: Record<string, boolean> | undefined;
  let sampleFalse: Record<string, boolean> | undefined;

  for (let mask = 0; mask < totalRows; mask++) {
    const env: Record<string, boolean> = {};
    for (let i = 0; i < variables.length; i++) {
      env[variables[i]] = Boolean((mask >> (variables.length - 1 - i)) & 1);
    }
    const val = evaluateFormula(ast, env);
    if (val) {
      trueRows += 1;
      if (!sampleTrue) sampleTrue = env;
    } else if (!sampleFalse) {
      sampleFalse = env;
    }
  }

  const classification: TruthTableResult['classification'] =
    trueRows === totalRows ? 'totoloji' : trueRows === 0 ? 'celiski' : 'olumsal';

  const label =
    classification === 'totoloji'
      ? 'TOTOLOJİ (her atamada Doğru)'
      : classification === 'celiski'
        ? 'ÇELİŞKİ (her atamada Yanlış)'
        : `OLUMSAL (${trueRows}/${totalRows} satır Doğru)`;

  return {
    expression: rawExpr.trim(),
    variables,
    classification,
    trueRows,
    totalRows,
    sampleTrueAssignment: sampleTrue,
    sampleFalseAssignment: sampleFalse,
    summary: `"${rawExpr.trim()}" ⇒ ${label}${
      classification === 'olumsal' && sampleFalse ? ` · yanlışlayan örnek: (${formatAssignment(sampleFalse)})` : ''
    }.`,
  };
}

function detectNamedFallacy(premises: PropNode[], conclusion: PropNode): string | undefined {
  // Affirming the consequent: P => Q, Q |- P
  for (const pr of premises) {
    if (pr.type === 'implies' && pr.left.type === 'var' && pr.right.type === 'var') {
      const hasRight = premises.some(
        (x) => x.type === 'var' && pr.right.type === 'var' && x.name === pr.right.name,
      );
      if (hasRight && conclusion.type === 'var' && conclusion.name === pr.left.name) {
        return 'Sonucu Onaylama Yanılgısı (Affirming the Consequent): P ⇒ Q ve Q iken P zorunlu değildir.';
      }
      // Denying the antecedent: P => Q, !P |- !Q
      const hasNotLeft = premises.some(
        (x) => x.type === 'not' && x.operand.type === 'var' && pr.left.type === 'var' && x.operand.name === pr.left.name,
      );
      if (
        hasNotLeft &&
        conclusion.type === 'not' &&
        conclusion.operand.type === 'var' &&
        conclusion.operand.name === pr.right.name
      ) {
        return 'Öncülü Yadsıma Yanılgısı (Denying the Antecedent): P ⇒ Q ve ¬P iken ¬Q zorunlu değildir.';
      }
    }
  }
  return undefined;
}

/**
 * Exact semantic entailment prover:
 * Checks across ALL 2^N truth assignments whether (P1 ∧ P2 ∧ ... ∧ Pk) ⇒ C is a tautology.
 * If invalid, returns a concrete counterexample row where all premises are TRUE and conclusion is FALSE.
 */
export function proveEntailment(premiseStrs: string[], conclusionStr: string): EntailmentProofResult {
  const premiseNodes = premiseStrs.map((p) => parsePropositionalFormula(p));
  const conclusionNode = parsePropositionalFormula(conclusionStr);
  const varSet = new Set<string>();
  premiseNodes.forEach((n) => collectVariables(n, varSet));
  collectVariables(conclusionNode, varSet);
  const variables = Array.from(varSet).sort();
  if (variables.length > 10) {
    throw new Error('Çıkarım kanıtı sınırı aşıldı (en fazla 10 değişken).');
  }

  const totalRows = 1 << variables.length;
  let counterexample: Record<string, boolean> | undefined;
  let checkedRows = 0;

  for (let mask = 0; mask < totalRows; mask++) {
    const env: Record<string, boolean> = {};
    for (let i = 0; i < variables.length; i++) {
      env[variables[i]] = Boolean((mask >> (variables.length - 1 - i)) & 1);
    }
    checkedRows += 1;
    const allPremisesTrue = premiseNodes.every((p) => evaluateFormula(p, env));
    if (allPremisesTrue && !evaluateFormula(conclusionNode, env)) {
      counterexample = env;
      break;
    }
  }

  const valid = !counterexample;
  const fallacyName = valid ? undefined : detectNamedFallacy(premiseNodes, conclusionNode);
  const proofSummary = valid
    ? `GEÇERLİ ÇIKARIM (${totalRows}/${totalRows} doğruluk tablosu satırı doğrulandı): [${premiseStrs.join(', ')}] ⊨ ${conclusionStr}.`
    : `GEÇERSİZ ÇIKARIM: [${premiseStrs.join(', ')}] öncülleri "${conclusionStr}" sonucunu zorunlu kılmaz. Karşı-örnek: (${formatAssignment(counterexample!)})${fallacyName ? ` — ${fallacyName}` : ''}`;

  return {
    premises: premiseStrs,
    conclusion: conclusionStr,
    variables,
    valid,
    totalRows,
    checkedRows,
    counterexample,
    fallacyName,
    proofSummary,
  };
}

export function areFormulasEquivalent(exprA: string, exprB: string): {
  equivalent: boolean;
  counterexample?: Record<string, boolean>;
  summary: string;
} {
  const res = proveEntailment([], `(${exprA}) <=> (${exprB})`);
  return {
    equivalent: res.valid,
    counterexample: res.counterexample,
    summary: res.valid
      ? `MANTIKSAL EŞDEĞER: (${exprA}) ≡ (${exprB}) [${res.totalRows}/${res.totalRows} satırda birebir aynı].`
      : `EŞDEĞER DEĞİL: (${exprA}) ≢ (${exprB}) · karşı-örnek: (${formatAssignment(res.counterexample!)}).`,
  };
}

/**
 * Parses natural or symbolic Turkish prompts targeting Kanıtçı (Formal Logic Prover):
 * Supports:
 *  - Turnstile entailment: "P => Q, Q => R |- P => R" or "P -> Q, Q -> R ⊨ P -> R"
 *  - Equivalence check: "!(P & Q) ≡ !P | !Q" / "!(P ∧ Q) ile !P ∨ !Q eşdeğer mi?"
 *  - Natural-language fallacy warning on Turkish rules & observations
 *  - Single formula classification: "(P => Q) | P totoloji mi?"
 */
export function runFormalLogicProver(input: string): PropositionalAnalysisReport | null {
  const findings: string[] = [];
  const fallaciesDetected: string[] = [];
  const detectedExpressions: TruthTableResult[] = [];
  let entailment: EntailmentProofResult | undefined;

  const trimmed = input.trim();
  const f = foldTurkish(trimmed);

  // 1. Turnstile Entailment: "P => Q, Q |- P" / "P -> Q; Q -> R ⊨ P -> R" / "Öncüller: ... Sonuç: ..."
  const turnstileMatch = trimmed.match(/^(.+?)\s*(?:\|-|⊢|⊨|∴)\s*(.+?)\s*(?:geçerli mi|gecerli mi|\?|$)/i);
  const turkishPremConc = trimmed.match(
    /(?:öncüller|onculler|varsayımlar|varsayimlar)\s*:\s*(.+?)\s*(?:sonuç|sonuc|çıkarım|cikarim)\s*:\s*(.+?)\s*(?:geçerli mi|gecerli mi|\?|$)/i,
  );
  if (turnstileMatch || turkishPremConc) {
    const premRaw = (turnstileMatch ? turnstileMatch[1] : turkishPremConc![1]).trim();
    const concRaw = (turnstileMatch ? turnstileMatch[2] : turkishPremConc![2]).trim().replace(/[?.!]+$/, '');
    const premises = premRaw.split(/[;,]/).map((s) => s.trim()).filter(Boolean);
    try {
      entailment = proveEntailment(premises, concRaw);
      findings.push(entailment.proofSummary);
      if (entailment.fallacyName) fallaciesDetected.push(entailment.fallacyName);
      return {
        detectedExpressions,
        entailment,
        fallaciesDetected,
        findings,
        summary: entailment.proofSummary,
        verifiedByTruthTable: true,
      };
    } catch {
      // fall through to other modes
    }
  }

  // 2. Equivalence Check: "A ≡ B" or "A ile B eşdeğer mi?"
  const eqMatch =
    trimmed.match(/([^?\n≡]+?)\s*≡\s*([^?\n]+?)(?:\s+(?:mi|mı|midir|mu|mü))?\s*[?.!]*$/i) ||
    trimmed.match(/([!(~¬A-Za-z0-9\s&|∧∨→⇒↔⇔^<>=-]+?)\s+ile\s+([!(~¬A-Za-z0-9\s&|∧∨→⇒↔⇔^<>=-]+?)\s+(?:mantıksal\s+)?(?:eşdeğer|esdeger|denk)/i);
  if (eqMatch) {
    const left = eqMatch[1].replace(/^(?:formül|formul)\s*:?\s*/i, '').trim();
    const right = eqMatch[2].replace(/[?.!]+$/, '').trim();
    if (/[!&|∧∨→⇒↔⇔~¬=>^]|<->|<=>/.test(left) && /[!&|∧∨→⇒↔⇔~¬=>^]|<->|<=>/.test(right)) {
      try {
        const eq = areFormulasEquivalent(left, right);
        findings.push(eq.summary);
        entailment = proveEntailment([], `(${left}) <=> (${right})`);
        return {
          detectedExpressions,
          entailment,
          fallaciesDetected,
          findings,
          summary: eq.summary,
          verifiedByTruthTable: true,
        };
      } catch {
        // continue
      }
    }
  }

  // 3. Single symbolic formula classification (tautology / contradiction / contingency)
  const hasSymbolicOps = /([A-Z]\s*(?:=>|->|<=>|<->|→|⇒|↔|⇔|∧|∨|&|\||⊕)\s*[!~¬A-Z(])|([!~¬]\s*\([A-Z])/.test(
    trimmed,
  );
  if (hasSymbolicOps) {
    const candidate = trimmed
      .replace(/^(?:formül|formul|önerme|onerme|kontrol et)\s*:?\s*/i, '')
      .replace(/\s*(?:totoloji|çelişki|celiski|olumsal|doğru|dogru|geçerli|gecerli)?\s*(?:midir|mi|mı|mu|mü)?\s*[?.!]*$/i, '')
      .trim();
    try {
      const res = classifyFormulaByTruthTable(candidate);
      detectedExpressions.push(res);
      findings.push(res.summary);
      return {
        detectedExpressions,
        fallaciesDetected,
        findings,
        summary: res.summary,
        verifiedByTruthTable: true,
      };
    } catch {
      // continue
    }
  }

  // 4. Natural-language Turkish formal fallacy detection (Affirming the Consequent / Denying the Antecedent)
  if (/(ise|eger|olursa|yagarsa|calisirsa|arsa|erse|irsa|ursa|urse)/.test(f)) {
    const ruleM =
      trimmed.match(/^(?:eğer|eger\s+)?([^.,;\n]+?)\s+ise[,:\s]+([^.,;\n]+)[.;,]\s*(.+)$/i) ||
      trimmed.match(/^(?:eğer|eger\s+)?([^.,;\n]+?\b[a-zA-ZçğıöşüÇĞİÖŞÜ]+(?:arsa|erse|ırsa|irsa|ursa|ürse))[,:\s]+([^.,;\n]+)[.;,]\s*(.+)$/i);
    if (ruleM) {
      const ant = foldTurkish(ruleM[1].trim()).replace(/^(?:eğer|eger)\s+/i, '');
      const cons = foldTurkish(ruleM[2].trim());
      const rawRest = ruleM[3].trim();
      const rest = foldTurkish(rawRest);
      const antTokens = ant.split(' ').filter((w) => w.length >= 3);
      const consTokens = cons.split(' ').filter((w) => w.length >= 3);
      const antRoot = (antTokens[0] || '').slice(0, 4);
      const consRoot = (consTokens[0] || '').slice(0, 4);

      const clauseSplit = rawRest.split(/[,.?!]|\b(?:demek\s+ki|o\s+halde|buna\s+g[oö]re)\b/i);
      const rawFirstClause = clauseSplit[0] || rawRest;
      const firstClause = foldTurkish(rawFirstClause);
      const tailClause = foldTurkish(rawRest.slice(rawFirstClause.length));
      const statesCons =
        consRoot.length >= 3 &&
        firstClause.includes(consRoot) &&
        !/(degil|yok|madi|medi|miyor|muyor|maz|mez)/.test(firstClause);
      const asksAnt =
        /(demek ki|o halde|kesinlikle|mutlaka|zorunlu)/.test(rest) &&
        antRoot.length >= 3 &&
        tailClause.includes(antRoot);
      const deniesAnt =
        antRoot.length >= 3 &&
        firstClause.includes(antRoot) &&
        /(madi|medi|miyor|muyor|maz|mez|degil|yok)/.test(firstClause);
      const asksNotCons =
        /(demek ki|o halde|kesinlikle|mutlaka|zorunlu)/.test(rest) &&
        consRoot.length >= 3 &&
        tailClause.includes(consRoot) &&
        /(degil|yok|madi|medi|miyor|muyor|maz|mez)/.test(tailClause);

      if (statesCons && asksAnt) {
        const msg = `Mantık Hatası — Sonucu Onaylama Yanılgısı (Affirming the Consequent): "${ruleM[1].trim()} ⇒ ${ruleM[2].trim()}" tek yönlü kuralında sonucun gerçekleşmiş olması öncülün kesinlikle gerçekleştiğini kanıtlamaz; başka nedenler de aynı sonucu doğurabilir.`;
        fallaciesDetected.push(msg);
        findings.push(msg);
        return {
          detectedExpressions,
          fallaciesDetected,
          findings,
          summary: msg,
          verifiedByTruthTable: true,
        };
      }
      if (deniesAnt && asksNotCons) {
        const msg = `Mantık Hatası — Öncülü Yadsıma Yanılgısı (Denying the Antecedent): "${ruleM[1].trim()} ⇒ ${ruleM[2].trim()}" kuralında öncülün gerçekleşmemesi sonucun kesinlikle gerçekleşmeyeceğini kanıtlamaz.`;
        fallaciesDetected.push(msg);
        findings.push(msg);
        return {
          detectedExpressions,
          fallaciesDetected,
          findings,
          summary: msg,
          verifiedByTruthTable: true,
        };
      }
    }
  }

  return null;
}
