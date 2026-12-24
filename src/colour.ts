/** "#FFFFFF" as [255, 255, 255]; null when it isn't a colour like that. */
export function hexColour(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** A colour like "#1A2B3C" with `alpha`, as CSS writes it; any other colour comes back as it is. */
export function fade(hex: string, alpha: number): string {
  const rgb = hexColour(hex);
  return rgb ? `rgba(${rgb.join(',')},${alpha})` : hex;
}

/** How light a colour looks, 0 for black to 1 for white; black for anything that isn't a colour. */
export function lightness(hex: string): number {
  const [r, g, b] = (hexColour(hex) ?? [0, 0, 0]).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
