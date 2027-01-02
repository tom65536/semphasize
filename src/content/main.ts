import { browser } from "../lib/compat";
import { analyze } from "../lib/erase";
import { collectSegments, Highlighter, MARK_SELECTOR } from "../lib/highlighter";
import type { Span } from "../lib/layers";
import { createMatcher, detectLanguage, type Matcher } from "../lib/matcher";
import { isContentRequest, type Stats } from "../lib/messages";
import type { Profile } from "../lib/profiles";
import { extractKeywords, findKeywords } from "../lib/rake";
import { countAlerts } from "../lib/stats";
import { DEFAULT_KEYWORDS, loadData, STORAGE_KEY, type KeywordSettings } from "../lib/storage";
import { ScrollMarkers } from "./markers";
import { SearchCapture } from "./search-capture";
import { SidebarSource } from "./snippets";
import { SemanticSearch } from "./semantic";

const DEBOUNCE_MS = 500;
const SLICE_MS = 4;

const highlighter = new Highlighter();
const searchCapture = new SearchCapture(browser.storage.local);
const markers = new ScrollMarkers(document);
const sidebar = new SidebarSource((message) => browser.runtime.sendMessage(message));
let profiles: Profile[] = [];
let matcher: Matcher = createMatcher([], "en");
let keywords: KeywordSettings = DEFAULT_KEYWORDS;
const semantic = new SemanticSearch(
  (message) => browser.runtime.sendMessage(message),
  () => schedule(),
);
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
  // Result pages can change their address without being loaded again.
  void searchCapture.capture(location.href);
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
  const texts = segments.map((segment) => segment.text);
  const { spans: hits, counts } = analyze(texts, matcher, semantic.search(texts), profiles);
  const extracted = keywords.enabled ? extractKeywords(texts, language()) : [];
  for (const [index, segment] of segments.entries()) {
    if (!(await pause())) return;
    const spans: Span[] = [
      ...hits[index]!,
      ...findKeywords(segment.text, extracted).map((hit) => ({
        ...hit,
        layer: "keyword" as const,
        priority: 0,
      })),
    ];
    write(() => highlighter.sync(segment, spans, styles));
  }
  scanMs = performance.now() - started;
  markers.update();
  report(counts);
  // Only now, so that literal hits never wait for the model.
  semantic.request();
  void browser.runtime.sendMessage({ protocolVersion: 1, type: "scanned" }).catch(() => undefined);
}

const language = () => detectLanguage(document.documentElement.lang);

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

function analyzePage() {
  const segments = collectSegments(document.body, true);
  const texts = segments.map((segment) => segment.text);
  return { segments, ...analyze(texts, matcher, semantic.search(texts), profiles) };
}

function stats(): Stats {
  return {
    counts: analyzePage().counts,
    scanMs,
    refine: semantic.state,
  };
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
  keywords = data.keywords;
  highlighter.keywordStyle = keywords;
  matcher = createMatcher(profiles, language());
  semantic.configure(profiles);
  write(() => highlighter.clear(document));
  schedule();
}

browser.runtime.onMessage.addListener((message: unknown) => {
  if (!isContentRequest(message)) return undefined;
  if (message.type === "getStats") return Promise.resolve(stats());
  if (message.type === "getSnippets") return sidebar.snippets(analyzePage(), profiles);
  if (message.type === "reveal") return Promise.resolve(sidebar.reveal(message.index));
  // The state is read after the next scan knows what has to be refined.
  return semantic.refine().then(stats);
});
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !(STORAGE_KEY in changes)) return;
  // Typing in the popup saves on every key stroke.
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => void reload(), 150);
});
// Nothing is computed for hidden tabs; continue when the tab is visible again.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) schedule();
});
// Marks that survived an extension reload would otherwise stay forever.
document
  .querySelectorAll(MARK_SELECTOR)
  .forEach((mark) => mark.replaceWith(mark.textContent ?? ""));
observer.observe(document.body, { childList: true, characterData: true, subtree: true });
void reload();
