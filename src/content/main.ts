import { browser } from "../lib/compat";
import { collectSegments, Highlighter, MARK_SELECTOR } from "../lib/highlighter";
import { createMatcher, detectLanguage, type Matcher } from "../lib/matcher";
import { isContentRequest, type Stats } from "../lib/messages";
import type { Profile } from "../lib/profiles";
import { countAlerts } from "../lib/stats";
import { loadData, STORAGE_KEY } from "../lib/storage";
import { ScrollMarkers } from "./markers";

const DEBOUNCE_MS = 500;
const SLICE_MS = 4;

const highlighter = new Highlighter();
const markers = new ScrollMarkers(document);
let profiles: Profile[] = [];
let matcher: Matcher = createMatcher([], "en");
let generation = 0;
let queue = Promise.resolve();
/** A scan that has not started yet covers all changes made until then. */
let waiting = false;
let scanMs = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let reloadTimer: ReturnType<typeof setTimeout> | undefined;

const observer = new MutationObserver((records) => collect(records));

/**
 * Text that appears or disappears can change hits elsewhere (sentence,
 * paragraph and NOT operators), so every change leads to a full scan.
 */
function collect(records: MutationRecord[]): void {
  // No restart of a running timer: a page that keeps changing would never be scanned.
  if (records.length === 0 || timer !== undefined) return;
  timer = setTimeout(() => {
    timer = undefined;
    schedule();
  }, DEBOUNCE_MS);
}

/** Changes the page without reporting those changes back to the observer. */
function write(change: () => void): void {
  collect(observer.takeRecords());
  change();
  observer.takeRecords();
}

async function scan(run: number): Promise<void> {
  const started = performance.now();
  let slice = started;
  const pause = async (): Promise<boolean> => {
    if (performance.now() - slice > SLICE_MS) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      slice = performance.now();
    }
    return run === generation;
  };

  highlighter.prune();
  const styles = new Map(profiles.map((profile) => [profile.id, profile]));
  const segments = collectSegments(document.body, true);
  for (const segment of segments) {
    matcher.prepare(segment.text);
    if (!(await pause())) return;
  }
  const { matches, counts } = matcher.search(segments.map((segment) => segment.text));
  for (const [index, segment] of segments.entries()) {
    if (!(await pause())) return;
    write(() => highlighter.sync(segment, matches[index]!, styles));
  }
  scanMs = performance.now() - started;
  markers.update();
  report(counts);
}

function schedule(): void {
  if (waiting) return;
  waiting = true;
  queue = queue
    .then(() => {
      waiting = false;
      return scan(generation);
    })
    .catch((error: unknown) => console.error(error));
}

function stats(): Stats {
  const texts = collectSegments(document.body, true).map((segment) => segment.text);
  return { counts: matcher.search(texts).counts, scanMs };
}

/** Sends the number of fulfilled alerts to the toolbar icon. */
function report(counts: Record<string, number>): void {
  const alerts = countAlerts(counts, profiles);
  void browser.runtime
    .sendMessage({ protocolVersion: 1, type: "badge", alerts })
    .catch(() => undefined);
}

async function reload(): Promise<void> {
  const run = ++generation;
  const data = await loadData(browser.storage.local);
  if (run !== generation) return;
  profiles = data.profiles;
  matcher = createMatcher(profiles, detectLanguage(document.documentElement.lang));
  write(() => highlighter.clear(document));
  schedule();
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
