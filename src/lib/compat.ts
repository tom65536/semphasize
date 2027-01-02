import browser from "webextension-polyfill";

export { browser };

interface Sidebars {
  sidePanel?: { open(options: { windowId: number }): Promise<void> };
  sidebarAction?: { open(): Promise<void> };
}

/**
 * Opens the side panel (Chrome) or the sidebar (Firefox). Both browsers only
 * allow this directly from a click, so call it without awaiting anything first.
 */
export function openSidebar(windowId: number): Promise<void> {
  const api = (globalThis as unknown as { browser?: Sidebars }).browser;
  if (api?.sidebarAction) return api.sidebarAction.open();
  return (globalThis as unknown as { chrome: Sidebars }).chrome.sidePanel!.open({ windowId });
}
