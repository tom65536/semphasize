import { browser } from "../lib/compat";
import { t } from "../lib/i18n";
import type { Snippets } from "../lib/messages";
import { isRecord } from "../lib/profiles";

const DEBOUNCE_MS = 500;

const app = document.querySelector<HTMLElement>("#app")!;
let tabId: number | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let run = 0;
let shown = "";

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  properties: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function note(text: string): void {
  shown = text;
  app.replaceChildren(element("p", { role: "status" }, text));
}

function render({ profiles, snippets }: Snippets, tab: number): void {
  // Unchanged lists keep the scroll position and the focus.
  const state = JSON.stringify([tab, profiles, snippets]);
  if (state === shown) return;
  shown = state;
  if (profiles.length === 0) return void app.replaceChildren(element("p", {}, t("noProfiles")));

  app.replaceChildren(
    ...profiles.map(({ id, color, terms, overall }) => {
      const swatch = element("span", { className: "swatch" });
      swatch.style.background = color;
      const items = snippets.flatMap((snippet, index) => {
        if (snippet.profileId !== id) return [];
        const button = element("button", { type: "button", className: "snippet" }, snippet.text);
        button.style.borderLeftColor = color;
        button.addEventListener("click", () => {
          void browser.tabs
            .sendMessage(tab, { protocolVersion: 1, type: "reveal", index })
            .catch(() => refresh());
        });
        return [element("li", {}, button)];
      });
      const section = element(
        "section",
        {},
        element(
          "h2",
          {},
          swatch,
          element("span", { className: "terms" }, terms.join(", ")),
          element(
            "span",
            { className: "overall" },
            t("relevance", Math.round(overall * 100).toString()),
          ),
        ),
        items.length > 0 ? element("ol", {}, ...items) : element("p", {}, t("noSnippets")),
      );
      section.dataset.profile = id;
      return section;
    }),
  );
}

async function load(): Promise<void> {
  const current = ++run;
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  try {
    const result = (await browser.tabs.sendMessage(tabId!, {
      protocolVersion: 1,
      type: "getSnippets",
    })) as Snippets;
    if (current === run) render(result, tabId!);
  } catch {
    // Browser pages have no content script.
    if (current === run) note(t("sidebarUnavailable"));
  }
}

/** Re-ranks shortly after the last change of the page. */
function refresh(): void {
  clearTimeout(timer);
  timer = setTimeout(() => void load(), DEBOUNCE_MS);
}

browser.runtime.onMessage.addListener((message: unknown, sender) => {
  if (isRecord(message) && message.type === "scanned" && sender.tab?.id === tabId) refresh();
  return undefined;
});
browser.tabs.onActivated.addListener(() => {
  // The tab the sidebar belongs to may have changed.
  tabId = undefined;
  refresh();
});
browser.tabs.onUpdated.addListener((id, change) => {
  if (id === tabId && change.status === "complete") refresh();
});

document.documentElement.lang = browser.i18n.getUILanguage();
void load();
