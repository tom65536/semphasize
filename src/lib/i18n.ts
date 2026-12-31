import { browser } from "./compat";

export function t(key: string, value?: string | number): string {
  return browser.i18n.getMessage(key, value === undefined ? undefined : String(value));
}
