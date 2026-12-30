import { browser } from "../lib/compat";
import { collectSegments, Highlighter, MARK_SELECTOR } from "../lib/highlighter";
import { createMatcher, detectLanguage, type Match } from "../lib/matcher";
import { isContentRequest, type Stats } from "../lib/messages";
import type { Profile } from "../lib/profiles";
import { countAlerts, countHits } from "../lib/stats";
import { loadData, STORAGE_KEY } from "../lib/storage";
import { ScrollMarkers } from "./markers";

const DEBOUNCE_MS = 500;
const SLICE_MS = 4;
const MAX_ROOTS = 100;

const highlighter = new Highlighter();
const markers = new ScrollMarkers(document);
let profiles: Profile[] = [];
let match: (text: string) => Match[] = () => [];
let generation = 0;
let queue = Promise.resolve();
let scanMs = 0;
const pending = new Set<Node>();
let timer: ReturnType<typeof setTimeout> | undefined;
let reloadTimer: ReturnType<typeof setTimeout> | undefined;

const observer = new MutationObserver((records) => collect(records));

function collect(records: MutationRecord[]): void {
  for (const record of records) {
    if (record.type === "characterData") pending.add(record.target);
    else record.addedNodes.forEach((node) => pending.add(node));
  }
  // No restart of a running timer: a page that keeps changing would never be scanned.
  if (pending.size === 0 || timer !== undefined) return;
  timer = setTimeout(() => {
    timer = undefined;
    const roots = pending.size > MAX_ROOTS ? [document.body] : [...pending];
    pending.clear();
    schedule(roots);
  }, DEBOUNCE_MS);
}

/** Changes the page without reporting those changes back to the observer. */
function write(change: () => void): void {
  collect(observer.takeRecords());
  change();
  observer.takeRecords();
}

async function scan(roots: Node[], run: number): Promise<void> {
  const started = performance.now();
  let slice = started;
  const styles = new Map(profiles.map((profile) => [profile.id, profile]));
  highlighter.prune();
  for (const root of roots) {
    if (!root.isConnected) continue;
    for (const segment of collectSegments(root)) {
      if (run !== generation) return;
      const matches = match(segment.text);
      if (matches.length > 0) write(() => highlighter.apply(segment, matches, styles));
      if (performance.now() - slice > SLICE_MS) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        slice = performance.now();
      }
    }
  }
  scanMs = performance.now() - started;
  markers.update();
  report();
}

function schedule(roots: Node[]): void {
  const run = generation;
  queue = queue.then(() => scan(roots, run)).catch((error: unknown) => console.error(error));
}

async function reload(): Promise<void> {
  const run = ++generation;
  const data = await loadData(browser.storage.local);
  if (run !== generation) return;
  profiles = data.profiles;
  match = createMatcher(profiles, detectLanguage(document.documentElement.lang));
  write(() => highlighter.clear(document));
  schedule([document.body]);
}

function stats(): Stats {
  const texts = collectSegments(document.body, true).map((segment) => segment.text);
  return { counts: countHits(texts, match, profiles), scanMs };
}

/** Sends the number of fulfilled alerts to the toolbar icon. */
function report(): void {
  const wanted = profiles.some((profile) => profile.alert !== "off");
  const alerts = wanted ? countAlerts(stats().counts, profiles) : 0;
  void browser.runtime
    .sendMessage({ protocolVersion: 1, type: "badge", alerts })
    .catch(() => undefined);
}

browser.runtime.onMessage.addListener((message: unknown) =>
  isContentRequest(message) ? Promise.resolve(stats()) : undefined,
);
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !(STORAGE_KEY in changes)) return;
  // Typing in the popup saves on every key stroke.
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => void reload(), 150);
});
// Marks that survived an extension reload would otherwise stay forever.
document
  .querySelectorAll(MARK_SELECTOR)
  .forEach((mark) => mark.replaceWith(mark.textContent ?? ""));
observer.observe(document.body, { childList: true, characterData: true, subtree: true });
void reload();
