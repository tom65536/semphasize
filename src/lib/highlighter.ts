import { readableBackground } from "./color";
import { LEVELS, pieceKey, toPieces, type Piece, type Span } from "./layers";

export const MARK_SELECTOR = "mark[data-sh-id]";
const UI_SELECTOR = "[data-sh-ui]";
const SKIP_SELECTOR = [
  "script",
  "style",
  "noscript",
  "template",
  "textarea",
  "input",
  "select",
  "iframe",
  "canvas",
  "svg",
  "math",
  '[contenteditable]:not([contenteditable="false"])',
  UI_SELECTOR,
].join(",");

const BLOCK_TAGS = new Set(
  (
    "ADDRESS ARTICLE ASIDE BLOCKQUOTE BODY BUTTON CAPTION DD DETAILS DIALOG DIV DL DT FIELDSET " +
    "FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION " +
    "SUMMARY TABLE TBODY TD TFOOT TH THEAD TR UL"
  ).split(" "),
);

/** Text nodes of one block, searched as one string. */
export interface Segment {
  nodes: Text[];
  text: string;
}

export interface ProfileStyle {
  id: string;
  color: string;
}

export interface KeywordStyle {
  bold: boolean;
  caps: boolean;
}

function blockOf(node: Node): Element | null {
  let element = node.parentElement;
  while (element && !BLOCK_TAGS.has(element.tagName.toUpperCase())) {
    element = element.parentElement;
  }
  return element;
}

/**
 * Collects searchable text below `root`. Already marked text is left out unless
 * `includeMarked` is set (used for counting).
 */
export function collectSegments(root: Node, includeMarked = false): Segment[] {
  const skip = includeMarked ? SKIP_SELECTOR : `${SKIP_SELECTOR},${MARK_SELECTOR}`;
  const start = root instanceof Element ? root : root.parentElement;
  if (start?.closest(skip)) return [];

  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node instanceof Element) {
        if (node.matches(skip)) return NodeFilter.FILTER_REJECT;
        return node.tagName === "BR" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const segments: Segment[] = [];
  let current: Segment | null = null;
  let block: Element | null = null;
  const nodes: Node[] = root instanceof Text ? [root] : [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);

  for (const node of nodes) {
    if (!(node instanceof Text)) {
      current = null;
      continue;
    }
    const nodeBlock = blockOf(node);
    if (!current || nodeBlock !== block) {
      block = nodeBlock;
      current = { nodes: [], text: "" };
      segments.push(current);
    }
    current.nodes.push(node);
    current.text += node.data;
  }
  return segments.filter((segment) => segment.text.trim().length > 0);
}

interface Replacement {
  original: Text;
  nodes: Node[];
}

interface Range {
  start: number;
  end: number;
  key: string;
}

/** The ranges that are currently marked in a paragraph. */
function marked(segment: Segment): Range[] {
  const result: Range[] = [];
  let offset = 0;
  for (const node of segment.nodes) {
    const key = node.parentElement?.matches(MARK_SELECTOR)
      ? node.parentElement.dataset.shKey
      : undefined;
    if (key !== undefined) result.push({ start: offset, end: offset + node.data.length, key });
    offset += node.data.length;
  }
  return result;
}

/** Comparable form: touching ranges with the same look count as one. */
function signature(ranges: readonly Range[]): string {
  const merged: Range[] = [];
  for (const { start, end, key } of ranges) {
    const previous = merged[merged.length - 1];
    if (previous && previous.end === start && previous.key === key) previous.end = end;
    else merged.push({ start, end, key });
  }
  return merged.map((range) => `${range.start}:${range.end}:${range.key}`).join(" ");
}

export class Highlighter {
  private replacements: Replacement[] = [];
  private nextId = 0;

  constructor(public keywordStyle: KeywordStyle = { bold: true, caps: false }) {}

  /**
   * Brings the marks of a paragraph up to date. Paragraphs that are already
   * marked correctly stay untouched.
   */
  sync(segment: Segment, spans: readonly Span[], styles: ReadonlyMap<string, ProfileStyle>): void {
    // The page may have changed the text while the scan was yielding.
    if (segment.nodes.map((node) => node.data).join("") !== segment.text) return;
    const wanted = toPieces(spans).map((piece) => ({ ...piece, key: pieceKey(piece) }));
    if (signature(marked(segment)) === signature(wanted)) return;
    this.apply({ nodes: this.unmark(segment), text: segment.text }, spans, styles);
  }

  /** Removes the marks of one paragraph and returns its text nodes. */
  private unmark(segment: Segment): Text[] {
    const byPart = new Map<Node, Replacement>();
    for (const replacement of this.replacements) {
      for (const node of replacement.nodes) byPart.set(node, replacement);
    }
    const restored = new Set<Replacement>();
    const result: Text[] = [];
    for (const node of segment.nodes) {
      const mark = node.parentElement?.matches(MARK_SELECTOR) ? node.parentElement : null;
      const replacement = byPart.get(mark ?? node);
      if (replacement) {
        if (restored.has(replacement)) continue;
        const { original, nodes } = replacement;
        const intact =
          nodes.every((part) => part.isConnected) &&
          nodes.map((part) => part.textContent).join("") === original.data;
        if (intact) {
          nodes[0]!.parentNode!.insertBefore(original, nodes[0]!);
          for (const part of nodes) part.parentNode!.removeChild(part);
          restored.add(replacement);
          result.push(original);
          continue;
        }
      }
      mark?.replaceWith(node);
      result.push(node);
    }
    this.replacements = this.replacements.filter((replacement) => !restored.has(replacement));
    return result;
  }

  private apply(
    segment: Segment,
    spans: readonly Span[],
    styles: ReadonlyMap<string, ProfileStyle>,
  ): void {
    const pieces = toPieces(spans);
    if (pieces.length === 0) return;
    let offset = 0;
    for (const node of segment.nodes) {
      const start = offset;
      const end = start + node.data.length;
      offset = end;
      // The page may have removed or changed the node while the scan was yielding.
      if (!node.parentNode || segment.text.slice(start, end) !== node.data) continue;
      const inside = pieces.filter((piece) => piece.start < end && piece.end > start);
      if (inside.length === 0) continue;

      const doc = node.ownerDocument;
      // Read before the text is wrapped: the background depends on the text color.
      const textColor = inside.some((piece) => piece.semantic)
        ? (doc.defaultView?.getComputedStyle(node.parentElement!).color ?? "")
        : "";
      const parts: Node[] = [];
      let done = 0;
      for (const piece of inside) {
        const from = Math.max(piece.start - start, 0);
        const to = Math.min(piece.end - start, node.data.length);
        if (from > done) parts.push(doc.createTextNode(node.data.slice(done, from)));
        const mark = this.createMark(doc, piece, styles, textColor);
        mark.append(doc.createTextNode(node.data.slice(from, to)));
        parts.push(mark);
        done = to;
      }
      if (done < node.data.length) parts.push(doc.createTextNode(node.data.slice(done)));

      node.replaceWith(...parts);
      this.replacements.push({ original: node, nodes: parts });
    }
  }

  private createMark(
    doc: Document,
    piece: Piece,
    styles: ReadonlyMap<string, ProfileStyle>,
    textColor: string,
  ): HTMLElement {
    const { literal, semantic, keyword } = piece;
    const color = (span: Span): string => styles.get(span.profileId!)?.color ?? "#e8590c";
    const mark = doc.createElement("mark");
    mark.dataset.shId = String(this.nextId++);
    mark.dataset.shKey = pieceKey(piece);
    mark.dataset.shKind = [literal && "literal", semantic && "semantic", keyword && "keyword"]
      .filter(Boolean)
      .join(" ");
    const main = literal ?? semantic;
    if (main) {
      mark.dataset.shTerm = main.term ?? "";
      mark.style.setProperty("--sh-color", color(main));
    }
    if (literal) mark.dataset.shProfile = literal.profileId;
    if (semantic) {
      mark.dataset.shSemanticProfile = semantic.profileId;
      const level = semantic.level ?? LEVELS - 1;
      mark.dataset.shLevel = String(level);
      // The weakest level still has to be clearly visible.
      const intensity = 0.3 + (0.7 * level) / (LEVELS - 1);
      mark.style.setProperty("--sh-bg", readableBackground(color(semantic), textColor, intensity));
    }
    if (keyword) {
      if (this.keywordStyle.bold) mark.dataset.shBold = "";
      if (this.keywordStyle.caps) mark.dataset.shCaps = "";
    }
    return mark;
  }

  /** Forgets text that the page has removed, so that it can be garbage collected. */
  prune(): void {
    this.replacements = this.replacements.filter(({ nodes }) =>
      nodes.some((node) => node.isConnected),
    );
  }

  /** Removes all marks and puts the original text nodes back. */
  clear(doc: Document): void {
    // Newest first: a later replacement may sit inside an earlier one.
    for (const { original, nodes } of this.replacements.reverse()) {
      const anchor = nodes.find((node) => node.parentNode);
      if (!anchor) continue;
      anchor.parentNode!.insertBefore(original, anchor);
      for (const node of nodes) node.parentNode?.removeChild(node);
    }
    this.replacements = [];
    for (const mark of doc.querySelectorAll(MARK_SELECTOR)) {
      mark.replaceWith(doc.createTextNode(mark.textContent ?? ""));
    }
  }
}
