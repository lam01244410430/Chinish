import treeData from "@/data/hanzi-tree.json";
import { hanVietCharReading } from "@/lib/hanviet";

export type HanziTreeNode = {
  char: string;
  hanViet: string | null;
  isRadical: boolean;
  atomic?: boolean;
  op?: string;
  children?: HanziTreeNode[];
};

type SourceEntry = { d: string; r: string; atomic?: boolean };
type TreeIndex = Record<string, SourceEntry>;
type ParseState = { radical: string; radicalMarked: boolean };

const entries = treeData as TreeIndex;
const binaryOperators = new Set([..."⿰⿱⿴⿵⿶⿷⿸⿹⿺⿻"]);
const ternaryOperators = new Set([..."⿲⿳"]);
const atomicExtBLeaves = new Set(["𢀖", "𠬤"]);

function expression(
  symbols: string[],
  cursor: { index: number },
  depth: number,
  maxDepth: number,
  state: ParseState,
  path: Set<string>,
): HanziTreeNode | null {
  const symbol = symbols[cursor.index++];
  if (!symbol) return null;
  if (symbol === "？") return { char: "?", hanViet: null, isRadical: false };

  if (binaryOperators.has(symbol) || ternaryOperators.has(symbol)) {
    const arity = binaryOperators.has(symbol) ? 2 : 3;
    const children: HanziTreeNode[] = [];
    for (let index = 0; index < arity; index += 1) {
      const child = expression(symbols, cursor, depth, maxDepth, state, path);
      if (!child) return null;
      children.push(child);
    }
    return { char: "", hanViet: null, isRadical: false, op: symbol, children };
  }

  const entry = entries[symbol];
  const isRadical = symbol === state.radical && !state.radicalMarked;
  if (isRadical) state.radicalMarked = true;
  const node: HanziTreeNode = {
    char: symbol,
    hanViet: hanVietCharReading(symbol),
    isRadical,
    ...(entry?.atomic || atomicExtBLeaves.has(symbol) ? { atomic: true } : {}),
  };
  if (entry?.atomic || atomicExtBLeaves.has(symbol) || symbol === state.radical || depth >= maxDepth || path.has(symbol)) return node;

  if (!entry || entry.d === symbol || entry.d.startsWith("？")) return node;
  const nestedPath = new Set(path);
  nestedPath.add(symbol);
  const nestedSymbols = [...entry.d];
  const nestedCursor = { index: 0 };
  const nested = expression(nestedSymbols, nestedCursor, depth + 1, maxDepth, state, nestedPath);
  if (!nested || nestedCursor.index !== nestedSymbols.length) return node;
  if (nested.op) {
    node.op = nested.op;
    node.children = nested.children;
  } else {
    node.children = [nested];
  }
  return node;
}

export function hanziRadical(char: string): { char: string; hanViet: string | null } | null {
  const radical = entries[char]?.r;
  return radical ? { char: radical, hanViet: hanVietCharReading(radical) } : null;
}

export function hanziTree(char: string, maxDepth = 3): HanziTreeNode | null {
  if ([...char].length !== 1) return null;
  const entry = entries[char];
  if (!entry) return null;

  const root: HanziTreeNode = {
    char,
    hanViet: hanVietCharReading(char),
    isRadical: false,
    ...(entry.atomic || atomicExtBLeaves.has(char) ? { atomic: true } : {}),
  };
  if (entry.atomic || atomicExtBLeaves.has(char)) return root;
  const symbols = [...entry.d];
  const cursor = { index: 0 };
  const state: ParseState = { radical: entry.r, radicalMarked: false };
  const parsed = expression(symbols, cursor, 1, Math.max(0, Math.floor(maxDepth)), state, new Set([char]));
  if (!parsed || cursor.index !== symbols.length) return root;
  if (parsed.op) {
    root.op = parsed.op;
    root.children = parsed.children;
  } else {
    root.children = [parsed];
  }
  return root;
}

export function hanziWordTree(word: string, maxDepth = 3): HanziTreeNode | null {
  const characters = [...word].filter((char) => /\p{Script=Han}/u.test(char));
  if (characters.length === 0) return null;
  const nodes = characters.map((char) => hanziTree(char, maxDepth) ?? {
    char,
    hanViet: hanVietCharReading(char),
    isRadical: false,
    atomic: true,
  });
  if (nodes.length === 1) return nodes[0]!;
  return { char: word, hanViet: null, isRadical: false, children: nodes };
}
