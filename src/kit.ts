// Everything that decides how a sticker comes out: its colours, fonts, sizes
// and limits. Two phones that share stickers' recipes should share a kit.

/** How words are written on a sticker: plain and heavy, or by hand. */
export interface KitFont {
  /** The font's family, as the app loads it; the system's own when it isn't said. */
  family?: string;
  weight?: '400' | '500' | '600' | '700' | '800' | '900';
  italic?: boolean;
}

export interface Kit {
  /** Words' colour when none is said, light words' edge, and the shadows' colour. */
  readonly dark: string;
  /** What dark words turn to on a dark badge. */
  readonly light: string;
  /** The die-cut outline, and dark words' edge. */
  readonly outline: string;
  /** What a picture framed in a shape sits on. */
  readonly paper: string;
  /** The colours words can be. */
  readonly inks: readonly string[];
  /** The colours a badge can be. The first is a new one's. */
  readonly badges: readonly string[];
  /** The pen's colours. */
  readonly pens: readonly string[];
  /** The pen's widths, as shares of the canvas: thin, medium, thick. */
  readonly penWidths: readonly number[];
  readonly fonts: { readonly bold: KitFont; readonly hand: KitFont };
  /** A caption's longest, and that of words on top. */
  readonly captionMax: number;
  readonly textMax: number;
  /** The most layers baked into one sticker, linked pictures on top of it, and pen lines. */
  readonly layersMax: number;
  readonly topsMax: number;
  readonly strokesMax: number;
  /** A finished sticker's side, in pixels, and its most bytes. */
  readonly side: number;
  readonly maxBytes: number;
  /** The outline's width in a finished sticker's pixels: none, thin, thick. */
  readonly outlineRadii: readonly [number, number, number];
  /** The room left round the outline. */
  readonly air: number;
  /** Photos are cut at most this many pixels on their longest side. */
  readonly workingSide: number;
}

/** The kit a sticker is made with when none is given: plain colours and the system's fonts, 512 px and 100 kB. */
export const DEFAULT_KIT: Kit = Object.freeze<Kit>({
  dark: '#1C1C1E',
  light: '#FFFFFF',
  outline: '#FFFFFF',
  paper: '#FFFFFF',
  inks: ['#1C1C1E', '#FFFFFF', '#FFCC00', '#FF2D55', '#5856D6', '#FF3B30'],
  badges: ['#FFCC00', '#FFB3C7', '#C7C5F4', '#A8E6CF', '#FFB380', '#FFFFFF', '#1C1C1E'],
  pens: ['#1C1C1E', '#FFFFFF', '#FFCC00', '#FF2D55', '#5856D6', '#FF3B30', '#34C759', '#007AFF'],
  penWidths: [0.012, 0.026, 0.05],
  fonts: { bold: { weight: '800' }, hand: { weight: '600', italic: true } },
  captionMax: 24,
  textMax: 40,
  layersMax: 12,
  topsMax: 6,
  strokesMax: 120,
  side: 512,
  maxBytes: 100_000,
  outlineRadii: [0, 8, 14],
  air: 8,
  workingSide: 1024,
});

/** The default kit with some of it changed. */
export const makeKit = (changes: Partial<Kit> = {}): Kit => Object.freeze({ ...DEFAULT_KIT, ...changes });

/** Room round what shows, for an outline this wide and a little air. */
export const padFor = (radius: number, kit: Kit = DEFAULT_KIT): number => radius + kit.air;

/** Words at most `max` long, never ending in half an emoji. */
export function clipText(text: string, max: number): string {
  if (text.length <= max) return text;
  const code = text.charCodeAt(max - 1);
  return text.slice(0, code >= 0xd800 && code < 0xdc00 ? max - 1 : max);
}
