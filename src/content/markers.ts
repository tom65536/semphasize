import { MARK_SELECTOR } from "../lib/highlighter";

const MAX_MARKERS = 1000;
const MARKER_HEIGHT = 4;

/** Hit positions in a narrow bar next to the scroll bar. */
export class ScrollMarkers {
  private readonly bar: HTMLElement;
  private frame = 0;

  constructor(private readonly doc: Document) {
    // Outside of <body>, so it is neither scanned nor observed.
    this.bar = doc.createElement("semphasize-markers");
    this.bar.dataset.shUi = "markers";
    this.bar.setAttribute("aria-hidden", "true");
    this.bar.style.cssText =
      "all:initial;position:fixed;top:0;right:0;width:10px;height:100vh;" +
      "pointer-events:none;z-index:2147483647";
    const schedule = (): void => this.update();
    doc.defaultView?.addEventListener("resize", schedule);
    new ResizeObserver(schedule).observe(doc.body);
  }

  update(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.render());
  }

  private render(): void {
    const view = this.doc.defaultView!;
    const height = this.doc.documentElement.scrollHeight;
    const barHeight = view.innerHeight;
    const seen = new Set<string>();
    const ticks: HTMLElement[] = [];
    for (const mark of this.doc.querySelectorAll<HTMLElement>(MARK_SELECTOR)) {
      if (ticks.length >= MAX_MARKERS) break;
      const rect = mark.getClientRects()[0];
      if (!rect) continue;
      const top = Math.round(((rect.top + view.scrollY) / height) * (barHeight - MARKER_HEIGHT));
      const color = mark.style.getPropertyValue("--sh-color");
      // Keywords belong to no profile and get no marker.
      if (!color) continue;
      // One marker per position and color.
      if (seen.has(`${top} ${color}`)) continue;
      seen.add(`${top} ${color}`);

      const tick = this.doc.createElement("div");
      tick.dataset.shMarker = mark.dataset.shId;
      tick.style.cssText =
        `all:initial;position:absolute;right:0;width:10px;height:${MARKER_HEIGHT}px;` +
        "cursor:pointer;pointer-events:auto";
      tick.style.top = `${top}px`;
      tick.style.background = color;
      tick.addEventListener("click", () => mark.scrollIntoView({ block: "center" }));
      ticks.push(tick);
    }
    this.bar.replaceChildren(...ticks);
    if (ticks.length === 0) this.bar.remove();
    else if (!this.bar.isConnected) this.doc.documentElement.append(this.bar);
  }
}
