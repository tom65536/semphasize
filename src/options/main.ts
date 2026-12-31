import { browser } from "../lib/compat";
import { t } from "../lib/i18n";
import { loadData, saveProfiles } from "../lib/storage";
import { exportProfiles, importProfiles } from "../lib/transfer";

const exportButton = document.querySelector<HTMLButtonElement>("#export")!;
const input = document.querySelector<HTMLInputElement>("#import")!;
const status = document.querySelector<HTMLElement>("#status")!;

document.documentElement.lang = browser.i18n.getUILanguage();
document.querySelector("h1")!.textContent = t("transfer");
document.querySelector("label span")!.textContent = t("importJson");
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

input.addEventListener("change", () => {
  const file = input.files?.[0];
  if (!file) return;
  void file.text().then(async (text) => {
    input.value = "";
    const profiles = importProfiles(text);
    if (!profiles) {
      status.textContent = t("importFailed");
    } else if (confirm(t("importConfirm", profiles.length))) {
      await saveProfiles(browser.storage.local, profiles);
      status.textContent = t("importDone", profiles.length);
    }
  });
});
