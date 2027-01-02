import { browser } from "./compat";

export function t(key: string, ...values: (string | number)[]): string {
  return browser.i18n.getMessage(key, values.map(String));
}
