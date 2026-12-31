/** Parser for the DEPATISnet-like query syntax, see docs/plan/PLAN.md phase 1b. */

export type Piece = { kind: "term" | "regex"; value: string };
export type Scope = "word" | "sentence" | "paragraph";

export type Node =
  /** One token; several pieces are written together, as produced by `(D)`. */
  | { type: "leaf"; pieces: Piece[] }
  | { type: "or"; items: Node[] }
  | { type: "near"; left: Node; right: Node; max: number; ordered: boolean }
  | { type: "scope"; left: Node; right: Node; max: number; scope: "sentence" | "paragraph" }
  | { type: "not"; left: Node; right: Node; scope: Scope }
  | { type: "window"; items: Node[]; max: number; kind: "W" | "A" | "S" | "P" };

export type ErrorCode =
  | "empty"
  | "missingOperand"
  | "unbalanced"
  | "unterminatedRegex"
  | "invalidRegex"
  | "tooLong"
  | "invalidNumber"
  | "listExpected"
  | "joinOperand";

export class QueryError extends Error {
  constructor(
    readonly code: ErrorCode,
    /** Character position in the query, starting at 0. */
    readonly position: number,
  ) {
    super(`${code} at ${position}`);
  }
}

export const MAX_QUERY_LENGTH = 1000;
export const MAX_REGEX_LENGTH = 200;
const MAX_DISTANCE = 1000;
const MAX_JOINED = 6;

type Operator = "W" | "A" | "S" | "P" | "D" | "NOTW" | "NOTS" | "NOTP";

type Lexeme = { at: number } & (
  | { type: "leaf"; piece: Piece }
  | { type: "op"; op: Operator; max: number }
  | { type: "(" | ")" | "[" | "]" | "," | "-" | "end" }
);

const TERM = /^[\p{L}\p{M}\p{N}@#?!\u00ad]+/u;
const OPERATOR = /^\(\s*(\d*)\s*(notw|nots|notp|w|a|s|p|d)\s*\)/i;
const HYPHEN = /[-\u2010\u2011]/;

function lex(query: string): Lexeme[] {
  const result: Lexeme[] = [];
  let at = 0;
  const startsRegex = (): boolean =>
    at === 0 || /[\s([\],]/.test(query[at - 1]!) || query[at - 1] === ")";

  const regex = (open: number, close: string): void => {
    let end = at + open;
    while (end < query.length && !query.startsWith(close, end)) {
      end += query[end] === "\\" ? 2 : 1;
    }
    if (end >= query.length) throw new QueryError("unterminatedRegex", at);
    const source = query.slice(at + open, end);
    if (source.length > MAX_REGEX_LENGTH) throw new QueryError("tooLong", at);
    try {
      new RegExp(source, "u");
    } catch {
      throw new QueryError("invalidRegex", at);
    }
    result.push({ type: "leaf", piece: { kind: "regex", value: source }, at });
    at = end + close.length;
  };

  while (at < query.length) {
    const rest = query.slice(at);
    const char = query[at]!;
    const operator = OPERATOR.exec(rest);
    const term = TERM.exec(rest);
    if (operator) {
      const [text, digits, name] = operator;
      const op = name!.toUpperCase() as Operator;
      const max = Number(digits || 0);
      if (digits && (op === "D" || op.startsWith("NOT"))) throw new QueryError("invalidNumber", at);
      if (max > MAX_DISTANCE) throw new QueryError("invalidNumber", at);
      result.push({ type: "op", op, max, at });
      at += text.length;
    } else if (rest.startsWith("<<")) {
      regex(2, ">>");
    } else if (char === "/" && startsRegex()) {
      regex(1, "/");
    } else if (term) {
      result.push({ type: "leaf", piece: { kind: "term", value: term[0] }, at });
      at += term[0].length;
    } else if (char === "(" || char === ")" || char === "[" || char === "]" || char === ",") {
      result.push({ type: char, at });
      at++;
    } else {
      // A hyphen joins only when it stands directly between two operands.
      const before = query[at - 1] ?? " ";
      const after = query[at + 1] ?? " ";
      if (HYPHEN.test(char) && /[^\s([,-]/.test(before) && /[^\s)\],-]/.test(after)) {
        result.push({ type: "-", at });
      }
      at++; // Everything else separates words.
    }
  }
  result.push({ type: "end", at: query.length });
  return result;
}

/** The alternatives of a node that may be joined by `(D)`, or `null`. */
function alternatives(node: Node): Piece[][] | null {
  if (node.type === "leaf") return [node.pieces];
  if (node.type !== "or") return null;
  const parts = node.items.map(alternatives);
  return parts.every((part) => part !== null) ? parts.flat() : null;
}

function oneOf(items: Node[]): Node {
  return items.length === 1 ? items[0]! : { type: "or", items };
}

/** `a (D) b` is `ab , a (W) b`; alternatives and chains are multiplied out. */
function join(operands: Node[], at: number): Node {
  const choices = operands.map(alternatives);
  if (operands.length > MAX_JOINED) throw new QueryError("tooLong", at);
  if (!choices.every((choice) => choice !== null)) throw new QueryError("joinOperand", at);

  let combinations: Piece[][][] = [[]];
  for (const choice of choices) {
    combinations = combinations.flatMap((done) => choice.map((pieces) => [...done, pieces]));
    if (combinations.length > 64) throw new QueryError("tooLong", at);
  }

  const results = combinations.flatMap((parts) => {
    // Every gap is either written together or separated.
    let spellings: Piece[][][] = [[parts[0]!]];
    for (const part of parts.slice(1)) {
      spellings = spellings.flatMap((words) => [
        [...words.slice(0, -1), [...words[words.length - 1]!, ...part]],
        [...words, part],
      ]);
    }
    return spellings.map((words) =>
      words
        .map((pieces): Node => ({ type: "leaf", pieces }))
        .reduce((left, right) => ({ type: "near", left, right, max: 0, ordered: true })),
    );
  });
  return oneOf(results);
}

export function usesRegex(node: Node): boolean {
  switch (node.type) {
    case "leaf":
      return node.pieces.some((piece) => piece.kind === "regex");
    case "or":
    case "window":
      return node.items.some(usesRegex);
    default:
      return usesRegex(node.left) || usesRegex(node.right);
  }
}

export function parseQuery(query: string): Node {
  if (query.length > MAX_QUERY_LENGTH) throw new QueryError("tooLong", MAX_QUERY_LENGTH);
  const lexemes = lex(query);
  let index = 0;
  const peek = (): Lexeme => lexemes[index]!;
  const take = (): Lexeme => lexemes[index++]!;
  const isJoin = (lexeme: Lexeme): boolean =>
    lexeme.type === "-" || (lexeme.type === "op" && lexeme.op === "D");
  const startsOperand = (lexeme: Lexeme): boolean =>
    lexeme.type === "leaf" ||
    lexeme.type === "(" ||
    (lexeme.type === "op" && lexemes[index + 1]?.type === "[");

  function expression(): Node {
    const items = [sequence()];
    while (peek().type === ",") {
      take();
      items.push(sequence());
    }
    return oneOf(items);
  }

  function sequence(): Node {
    let left = unit();
    for (;;) {
      const next = peek();
      if (startsOperand(next)) {
        left = { type: "near", left, right: unit(), max: 0, ordered: true };
      } else if (next.type === "op" && next.op !== "D") {
        take();
        left = binary(next.op, next.max, left, unit());
      } else {
        return left;
      }
    }
  }

  function binary(op: Operator, max: number, left: Node, right: Node): Node {
    switch (op) {
      case "W":
      case "A":
        return { type: "near", left, right, max, ordered: op === "W" };
      case "S":
      case "P":
        return { type: "scope", left, right, max, scope: op === "S" ? "sentence" : "paragraph" };
      default:
        return {
          type: "not",
          left,
          right,
          scope: op === "NOTW" ? "word" : op === "NOTS" ? "sentence" : "paragraph",
        };
    }
  }

  function unit(): Node {
    const operands = [primary()];
    const at = peek().at;
    while (isJoin(peek()) && !(peek().type === "op" && lexemes[index + 1]?.type === "[")) {
      take();
      operands.push(primary());
    }
    return operands.length === 1 ? operands[0]! : join(operands, at);
  }

  function primary(): Node {
    const next = take();
    if (next.type === "leaf") return { type: "leaf", pieces: [next.piece] };
    if (next.type === "(") {
      const inner = expression();
      if (take().type !== ")") throw new QueryError("unbalanced", next.at);
      return inner;
    }
    if (next.type === "op") return list(next.op, next.max, next.at);
    throw new QueryError("missingOperand", next.at);
  }

  /** `(nW)[a b c]`: items are separated by blanks, a comma joins alternatives. */
  function list(op: Operator, max: number, at: number): Node {
    if (op.startsWith("NOT") || take().type !== "[") throw new QueryError("listExpected", at);
    const items: Node[] = [];
    while (peek().type !== "]") {
      if (peek().type === "end") throw new QueryError("unbalanced", at);
      const choices = [unit()];
      while (peek().type === ",") {
        take();
        choices.push(unit());
      }
      items.push(oneOf(choices));
    }
    take();
    if (items.length === 0) throw new QueryError("missingOperand", at);
    if (op === "D") return join(items, at);
    return { type: "window", items, max, kind: op as "W" | "A" | "S" | "P" };
  }

  if (peek().type === "end") throw new QueryError("empty", 0);
  const result = expression();
  const rest = peek();
  if (rest.type !== "end") {
    throw new QueryError(
      rest.type === ")" || rest.type === "]" ? "unbalanced" : "missingOperand",
      rest.at,
    );
  }
  return result;
}
