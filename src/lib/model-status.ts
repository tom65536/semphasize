import { browser } from "./compat";
import { t } from "./i18n";
import type { ModelStatus } from "./protocol";

const POLL_MS = 1000;

export type ModelKind = "precise" | "category";

/** Download sizes, as stated to the user. */
const MEGABYTES: Record<ModelKind, number> = { precise: 135, category: 205 };

async function ask(
  type: "ensureModel" | "modelStatus" | "clearCache",
  kind: ModelKind = "precise",
): Promise<ModelStatus> {
  const message = { protocolVersion: 1, target: "background", [kind]: true, type };
  return (await browser.runtime.sendMessage(message)) as ModelStatus;
}

export const clearModel = (): Promise<ModelStatus> => ask("clearCache");

/**
 * Shows the state of the model in `node` and keeps it up to date while the
 * model is loading. With `start`, a missing model is downloaded.
 */
export function watchModel(
  node: HTMLElement,
  start: boolean,
  kind: ModelKind = "precise",
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const show = async (type: "ensureModel" | "modelStatus"): Promise<void> => {
    let status: ModelStatus;
    try {
      status = await ask(type, kind);
    } catch (error) {
      status = { status: "error", message: String(error) };
    }
    if (stopped) return;
    node.dataset.status = status.status;
    if (status.status === "downloading") {
      node.replaceChildren(
        t("modelDownloading", MEGABYTES[kind], Math.round(status.progress * 100)),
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
      if (status.status === "idle" && kind === "category") {
        timer = setTimeout(() => void show("modelStatus"), POLL_MS);
      }
    }
  };
  void show(start ? "ensureModel" : "modelStatus");

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
