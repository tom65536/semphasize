import { browser } from "../lib/compat";
import { t } from "../lib/i18n";
import { clearModel, watchModel } from "../lib/model-status";
import type { Profile } from "../lib/profiles";
import { parseQuery, usesRegex } from "../lib/query/parser";
import { loadData, saveKeywords, saveProfiles, type KeywordSettings } from "../lib/storage";
import { exportProfiles, importProfiles } from "../lib/transfer";

const exportButton = document.querySelector<HTMLButtonElement>("#export")!;
const input = document.querySelector<HTMLInputElement>("#import")!;
const status = document.querySelector<HTMLElement>("#status")!;

document.documentElement.lang = browser.i18n.getUILanguage();
const text = (selector: string, key: string): void => {
  document.querySelector(selector)!.textContent = t(key);
};
text("h1", "settings");
text("legend", "keywords");
text("#model-title", "model");
text("#clear", "clearModel");
text("#transfer-title", "transfer");
text("#license", "license");
text("label:has(#import) span", "importJson");
exportButton.textContent = t("exportJson");

exportButton.addEventListener("click", () => {
  void loadData(browser.storage.local).then(({ profiles }) => {
    const blob = new Blob([exportProfiles(profiles)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "semphasize-profiles.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 0);
  });
});

/** Imported regular expressions come from someone else, so point them out. */
function question(profiles: readonly Profile[]): string {
  const regexes = profiles.flatMap((profile) => profile.terms).filter(hasRegex).length;
  const confirmation = t("importConfirm", profiles.length);
  return regexes > 0 ? `${t("importRegex", regexes)}\n\n${confirmation}` : confirmation;
}

function hasRegex(query: string): boolean {
  try {
    return usesRegex(parseQuery(query));
  } catch {
    return false;
  }
}

input.addEventListener("change", () => {
  const file = input.files?.[0];
  if (!file) return;
  void file.text().then(async (text) => {
    input.value = "";
    const profiles = importProfiles(text);
    if (!profiles) {
      status.textContent = t("importFailed");
    } else if (confirm(question(profiles))) {
      await saveProfiles(browser.storage.local, profiles);
      status.textContent = t("importDone", profiles.length);
    }
  });
});

const boxes = [...document.querySelectorAll<HTMLInputElement>("#keywords input")];
const labels = { enabled: "keywordsEnabled", bold: "keywordsBold", caps: "keywordsCaps" };

void loadData(browser.storage.local).then(({ keywords }) => {
  for (const box of boxes) {
    const key = box.name as keyof KeywordSettings;
    box.checked = keywords[key];
    box.nextElementSibling!.textContent = t(labels[key]);
    box.addEventListener("change", () => {
      const settings = Object.fromEntries(boxes.map((other) => [other.name, other.checked]));
      void saveKeywords(browser.storage.local, settings as unknown as KeywordSettings);
    });
  }
});

const model = document.querySelector<HTMLElement>("#model")!;
let stopWatching = watchModel(model, false);
document.querySelector("#clear")!.addEventListener("click", () => {
  stopWatching();
  void clearModel().then(() => (stopWatching = watchModel(model, false)));
});
