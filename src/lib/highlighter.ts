import { resolveOverlaps, type Match } from "./matcher";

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

export class Highlighter {
  private replacements: Replacement[] = [];
  private nextId = 0;

  apply(
    segment: Segment,
    matches: readonly Match[],
    styles: ReadonlyMap<string, ProfileStyle>,
  ): void {
    const resolved = resolveOverlaps(matches);
    if (resolved.length === 0) return;
    let offset = 0;
    for (const node of segment.nodes) {
      const start = offset;
      const end = start + node.data.length;
      offset = end;
      // The page may have removed or changed the node while the scan was yielding.
      if (!node.parentNode || segment.text.slice(start, end) !== node.data) continue;
      const inside = resolved.filter((match) => match.start < end && match.end > start);
      if (inside.length === 0) continue;

      const doc = node.ownerDocument;
      const parts: Node[] = [];
      let done = 0;
      for (const match of inside) {
        const from = Math.max(match.start - start, 0);
        const to = Math.min(match.end - start, node.data.length);
        if (from > done) parts.push(doc.createTextNode(node.data.slice(done, from)));
        const mark = doc.createElement("mark");
        mark.dataset.shId = String(this.nextId++);
        mark.dataset.shTerm = match.term;
        mark.dataset.shProfile = match.profileId;
        mark.dataset.shKind = "literal";
        mark.style.setProperty("--sh-color", styles.get(match.profileId)?.color ?? "#e8590c");
        mark.append(doc.createTextNode(node.data.slice(from, to)));
        parts.push(mark);
        done = to;
      }
      if (done < node.data.length) parts.push(doc.createTextNode(node.data.slice(done)));

      node.replaceWith(...parts);
      this.replacements.push({ original: node, nodes: parts });
    }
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
