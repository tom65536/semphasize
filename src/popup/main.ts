import { browser, openSidebar } from "../lib/compat";
import { t } from "../lib/i18n";
import type { Stats } from "../lib/messages";
import { watchModel } from "../lib/model-status";
import {
  COLOR_PRESETS,
  createProfile,
  moveProfile,
  normalizeTerms,
  sortByPriority,
  type Profile,
  type ProfileAlert,
  DEFAULT_CATEGORY_THRESHOLD,
  DEFAULT_THRESHOLD,
  type ProfileMode,
  type SemanticMethod,
} from "../lib/profiles";
import { regexHints } from "../lib/query/migrate";
import { parseQuery, QueryError } from "../lib/query/parser";
import { LAST_QUERY_KEY, parseLastQuery, queryToTerms } from "../lib/serp";
import { loadData, saveProfiles } from "../lib/storage";

const app = document.querySelector<HTMLElement>("#app")!;
let profiles: Profile[] = [];
let saving = Promise.resolve();
/** Known before the click, which has to open the sidebar at once. */
let windowId = 0;
let statsTimer: ReturnType<typeof setTimeout> | undefined;
let stopWatching: (() => void) | undefined;
let pollTimer: ReturnType<typeof setTimeout> | undefined;
const modelStatus = element("p", { id: "model", role: "status" });

/** Thresholds of the cosine similarity: a higher value marks less. */
const PRESETS = [
  ["presetStrict", 0.55],
  ["presetBalanced", 0.45],
  ["presetBroad", 0.35],
] as const;
const CATEGORY_PRESETS = [
  ["presetStrict", 0.7],
  ["presetBalanced", DEFAULT_CATEGORY_THRESHOLD],
  ["presetBroad", 0.35],
] as const;

const categoryStatus = element("p", { id: "category-model", role: "status", hidden: true });
let stopCategory: (() => void) | undefined;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  properties: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function save(): void {
  const snapshot = profiles;
  saving = saving
    .then(() => saveProfiles(browser.storage.local, snapshot))
    .catch((error: unknown) => console.error(error));
  clearTimeout(statsTimer);
  showModel();
  // Give the page time to reload its highlights.
  statsTimer = setTimeout(() => void showStats(), 500);
}

function update(id: string, change: Partial<Profile>): void {
  profiles = profiles.map((profile) => (profile.id === id ? { ...profile, ...change } : profile));
  save();
}

/** Saves a change of the list itself and draws it again. */
function restructure(next: Profile[]): void {
  profiles = next;
  save();
  render();
}

function checkbox(label: string, checked: boolean, change: (value: boolean) => void): Node {
  const input = element("input", { type: "checkbox", checked });
  input.addEventListener("change", () => change(input.checked));
  return element("label", {}, input, ` ${label}`);
}

function button(label: string, title: string, click: () => void, disabled = false): Node {
  const node = element("button", { type: "button", title, disabled, ariaLabel: title }, label);
  node.addEventListener("click", click);
  return node;
}

/** Lists syntax errors and hints for the query lines of a profile. */
function showProblems(list: HTMLElement, text: string): void {
  const items = text.split("\n").flatMap((query, index) => {
    if (!query.trim()) return [];
    const line = t("line", index + 1);
    try {
      parseQuery(query);
    } catch (error) {
      if (!(error instanceof QueryError)) throw error;
      const position = t("position", error.position + 1);
      const message = `${line}, ${position}: ${t(`error_${error.code}`)}`;
      return [element("li", { className: "error" }, message)];
    }
    return regexHints(query).map((regex) => element("li", {}, `${line}: ${t("regexHint", regex)}`));
  });
  list.replaceChildren(...items);
}

const refineButton = element("button", { type: "button", id: "refine" });
const refineState = element("span", { id: "refine-state", role: "status" });
const refineRow = element("div", { className: "row", id: "refine-row" }, refineButton, refineState);

const uses = (method: SemanticMethod): boolean =>
  profiles.some(
    (profile) =>
      profile.enabled &&
      profile.mode === "semantic" &&
      profile.method === method &&
      profile.terms.length > 0,
  );
const needsModel = (): boolean => uses("similarity");

/** Refining is offered where hits by meaning exist. */
function showModel(): void {
  refineRow.hidden = !needsModel();
  if (!needsModel()) stopModel();
  categoryStatus.hidden = !uses("category");
  if (uses("category")) stopCategory ??= watchModel(categoryStatus, false, "category");
  else {
    stopCategory?.();
    stopCategory = undefined;
  }
}

function stopModel(): void {
  stopWatching?.();
  stopWatching = undefined;
  modelStatus.hidden = true;
}

/** Shows how far the page is, including the download on first use. */
function showRefine(state: Stats["refine"]): void {
  refineButton.disabled = state === "running" || state === "done";
  refineState.textContent = state === "off" ? t("refineHint") : t(`refine_${state}`);
  if (state === "off" || state === "done") stopModel();
  else if (!stopWatching) {
    modelStatus.hidden = false;
    stopWatching = watchModel(modelStatus, false);
  }
  clearTimeout(pollTimer);
  if (state === "running") pollTimer = setTimeout(() => void showStats(), 1000);
}

async function tabMessage(type: "getStats" | "refine"): Promise<Stats> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return (await browser.tabs.sendMessage(tab!.id!, { protocolVersion: 1, type })) as Stats;
}

refineButton.textContent = t("refine");
refineButton.addEventListener("click", () => {
  refineButton.disabled = true;
  void tabMessage("refine")
    .then(() => showStats())
    .catch(() => showRefine("failed"));
});

function modeSelect(profile: Profile): Node {
  const select = element(
    "select",
    { className: "mode" },
    element("option", { value: "literal" }, t("modeLiteral")),
    element("option", { value: "semantic" }, t("modeSemantic")),
  );
  select.value = profile.mode;
  select.addEventListener("change", () =>
    restructure(
      profiles.map((other) =>
        other.id === profile.id ? { ...other, mode: select.value as ProfileMode } : other,
      ),
    ),
  );
  return element("label", {}, `${t("mode")} `, select);
}

/** Both methods score on their own scale, so the threshold starts over. */
function methodSelect(profile: Profile): Node {
  const select = element(
    "select",
    { className: "method" },
    element("option", { value: "similarity" }, t("methodSimilarity")),
    element("option", { value: "category" }, t("methodCategory")),
  );
  select.value = profile.method;
  select.addEventListener("change", () => {
    const method = select.value as SemanticMethod;
    const threshold = method === "category" ? DEFAULT_CATEGORY_THRESHOLD : DEFAULT_THRESHOLD;
    restructure(
      profiles.map((other) => (other.id === profile.id ? { ...other, method, threshold } : other)),
    );
  });
  return element("label", {}, `${t("method")} `, select);
}

/** Query options for literal profiles, method and threshold for semantic ones. */
function options(profile: Profile): Node {
  const { id } = profile;
  if (profile.mode === "literal") {
    return element(
      "div",
      { className: "row" },
      checkbox(t("stemming"), profile.stemming, (stemming) => update(id, { stemming })),
      checkbox(t("caseSensitive"), profile.caseSensitive, (caseSensitive) =>
        update(id, { caseSensitive }),
      ),
    );
  }
  const presets = profile.method === "category" ? CATEGORY_PRESETS : PRESETS;
  const select = element(
    "select",
    { className: "threshold" },
    ...presets.map(([label, value]) => element("option", { value: String(value) }, t(label))),
  );
  const nearest = [...presets].sort(
    (a, b) => Math.abs(a[1] - profile.threshold) - Math.abs(b[1] - profile.threshold),
  )[0]!;
  select.value = String(nearest[1]);
  select.addEventListener("change", () => update(id, { threshold: Number(select.value) }));
  return element(
    "div",
    { className: "row" },
    methodSelect(profile),
    element("label", {}, `${t("threshold")} `, select),
  );
}

function item(profile: Profile, index: number): Node {
  const { id } = profile;
  const color = element("input", { type: "color", value: profile.color, title: t("color") });
  // Choosing a color turns an eraser back into a highlighter.
  const paint = (value: string): void => {
    const wasEraser = profiles.some((other) => other.id === id && other.eraser);
    const change = { color: value, eraser: false };
    if (!wasEraser) return update(id, change);
    restructure(profiles.map((other) => (other.id === id ? { ...other, ...change } : other)));
  };
  color.addEventListener("change", () => paint(color.value));

  const presets = COLOR_PRESETS.map((preset) => {
    const swatch = element("button", { type: "button", className: "preset", title: preset });
    swatch.style.background = preset;
    swatch.addEventListener("click", () => {
      color.value = preset;
      paint(preset);
    });
    return swatch;
  });
  const eraser = element(
    "button",
    { type: "button", className: "preset eraser", title: t("eraser"), ariaLabel: t("eraser") },
    "⌫",
  );
  eraser.setAttribute("aria-pressed", String(profile.eraser));
  eraser.addEventListener("click", () =>
    restructure(profiles.map((other) => (other.id === id ? { ...other, eraser: true } : other))),
  );

  const literal = profile.mode === "literal";
  const problems = element("ul", { className: "problems", role: "status" });
  if (literal) showProblems(problems, profile.terms.join("\n"));
  const label = t(literal ? "terms" : profile.method === "category" ? "categories" : "phrases");

  const terms = element("textarea", {
    rows: 3,
    value: profile.terms.join("\n"),
    placeholder: label,
    ariaLabel: label,
  });
  terms.addEventListener("input", () => {
    if (literal) showProblems(problems, terms.value);
    update(id, { terms: normalizeTerms(terms.value.split("\n")) });
  });

  const alert = element(
    "select",
    {},
    element("option", { value: "off" }, t("alertOff")),
    element("option", { value: "hit" }, t("alertHit")),
    element("option", { value: "noHit" }, t("alertNoHit")),
  );
  alert.value = profile.alert;
  alert.addEventListener("change", () => update(id, { alert: alert.value as ProfileAlert }));

  const hits = element("span", { className: "hits end" });
  hits.dataset.profile = id;

  return element(
    "li",
    {},
    element(
      "div",
      { className: "row" },
      checkbox(t("enabled"), profile.enabled, (enabled) => update(id, { enabled })),
      color,
      ...presets,
      eraser,
    ),
    element("div", { className: "row" }, modeSelect(profile)),
    terms,
    problems,
    options(profile),
    element(
      "div",
      { className: "row" },
      profile.eraser
        ? element("span", {}, t("eraserHint"))
        : element("label", {}, `${t("alertLabel")} `, alert),
      hits,
    ),
    element(
      "div",
      { className: "row" },
      button("↑", t("moveUp"), () => restructure(moveProfile(profiles, id, -1)), index === 0),
      button(
        "↓",
        t("moveDown"),
        () => restructure(moveProfile(profiles, id, 1)),
        index === profiles.length - 1,
      ),
      element(
        "span",
        { className: "end" },
        button(t("deleteProfile"), t("deleteProfile"), () =>
          restructure(sortByPriority(profiles.filter((other) => other.id !== id))),
        ),
      ),
    ),
  );
}

function add(terms: string[] = []): void {
  const used = new Set(profiles.map((profile) => profile.color));
  const color = COLOR_PRESETS.find((preset) => !used.has(preset)) ?? COLOR_PRESETS[0]!;
  const profile = createProfile(crypto.randomUUID(), { color, terms, priority: profiles.length });
  restructure([...profiles, profile]);
}

const sidebarButton = element("button", { type: "button", id: "sidebar" }, t("openSidebar"));
sidebarButton.addEventListener("click", () => {
  void openSidebar(windowId)
    .then(() => window.close())
    .catch((error: unknown) => console.error(error));
});

const suggestion = element("div", { className: "row", id: "suggestion", hidden: true });

/** Offers the last web search as a profile; only a click creates it. */
async function suggestQuery(): Promise<void> {
  const stored = await browser.storage.local.get(LAST_QUERY_KEY);
  const last = parseLastQuery(stored[LAST_QUERY_KEY]);
  const terms = last && !last.handled ? queryToTerms(last.query) : [];
  const exists = profiles.some((profile) => terms.every((term) => profile.terms.includes(term)));
  suggestion.hidden = terms.length === 0 || exists;
  if (suggestion.hidden) return;
  const handled = (): void => {
    suggestion.hidden = true;
    void browser.storage.local.set({ [LAST_QUERY_KEY]: { ...last!, handled: true } });
  };
  suggestion.replaceChildren(
    button(t("adoptQuery", last!.query), t("adoptQuery", last!.query), () => {
      handled();
      add(terms);
    }),
    button("×", t("dismiss"), handled),
  );
}

function render(): void {
  app.replaceChildren(
    element("h1", {}, t("profiles")),
    suggestion,
    element("div", { className: "row" }, sidebarButton),
    refineRow,
    modelStatus,
    categoryStatus,
    element("ol", {}, ...profiles.map(item)),
    element(
      "footer",
      {},
      button(t("addProfile"), t("addProfile"), () => add()),
      button(t("settings"), t("settings"), () => void browser.runtime.openOptionsPage()),
    ),
  );
  showModel();
  void showStats();
  void suggestQuery();
}

async function showStats(): Promise<void> {
  let stats: Stats | undefined;
  try {
    stats = await tabMessage("getStats");
  } catch {
    // Browser pages have no content script.
  }
  showRefine(stats?.refine ?? "off");
  for (const node of app.querySelectorAll<HTMLElement>(".hits")) {
    const count = stats?.counts[node.dataset.profile ?? ""];
    node.textContent = count === undefined ? t("hitsUnavailable") : t("hits", count);
  }
}

document.documentElement.lang = browser.i18n.getUILanguage();
modelStatus.hidden = true;
void browser.windows.getCurrent().then((current) => (windowId = current.id!));
void loadData(browser.storage.local).then((data) => {
  profiles = data.profiles;
  render();
});
