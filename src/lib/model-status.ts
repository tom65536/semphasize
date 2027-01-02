import { MODEL } from "../models";
import { browser } from "./compat";
import { t } from "./i18n";
import type { ModelStatus } from "./protocol";

const POLL_MS = 1000;

async function ask(type: "ensureModel" | "modelStatus" | "clearCache"): Promise<ModelStatus> {
  const message = { protocolVersion: 1, target: "background", precise: true, type };
  return (await browser.runtime.sendMessage(message)) as ModelStatus;
}

export const clearModel = (): Promise<ModelStatus> => ask("clearCache");

/**
 * Shows the state of the model in `node` and keeps it up to date while the
 * model is loading. With `start`, a missing model is downloaded.
 */
export function watchModel(node: HTMLElement, start: boolean): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const show = async (type: "ensureModel" | "modelStatus"): Promise<void> => {
    let status: ModelStatus;
    try {
      status = await ask(type);
    } catch (error) {
      status = { status: "error", message: String(error) };
    }
    if (stopped) return;
    node.dataset.status = status.status;
    if (status.status === "downloading") {
      node.replaceChildren(
        MODEL.bundled
          ? t("modelLoading")
          : t("modelDownloading", Math.round(status.progress * 100)),
      );
      timer = setTimeout(() => void show("modelStatus"), POLL_MS);
    } else if (status.status === "error") {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = t("retry");
      retry.addEventListener("click", () => void show("ensureModel"));
      node.replaceChildren(t("modelError"), " ", retry);
      node.title = status.message;
    } else {
      node.replaceChildren(t(status.status === "ready" ? "modelReady" : "modelIdle"));
    }
  };
  void show(start ? "ensureModel" : "modelStatus");

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
