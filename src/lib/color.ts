type Rgb = [number, number, number];

export function parseColor(color: string): Rgb | null {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (hex) return [1, 2, 3].map((i) => parseInt(hex[i]!, 16)) as Rgb;
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(color);
  return rgb ? ([1, 2, 3].map((i) => Number(rgb[i])) as Rgb) : null;
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast ratio. */
export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

/**
 * A tint of the profile color behind which the text of the page stays readable:
 * mixed towards white for dark text and towards black for light text until the
 * contrast reaches 4.5:1 (or as close as the text color allows).
 */
export function readableBackground(profileColor: string, textColor: string): string {
  const base = parseColor(profileColor) ?? [255, 200, 0];
  const text = parseColor(textColor) ?? [0, 0, 0];
  const white: Rgb = [255, 255, 255];
  const black: Rgb = [0, 0, 0];
  const target = contrast(text, white) >= contrast(text, black) ? white : black;
  let result = target;
  for (let share = 0.4; share >= 0; share -= 0.05) {
    result = base.map((value, i) => Math.round(value * share + target[i]! * (1 - share))) as Rgb;
    if (contrast(text, result) >= 4.5) break;
  }
  return `rgb(${result.join(", ")})`;
}
