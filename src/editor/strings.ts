import type { StickerErrorCode } from '../engine.js';
import type { Notice } from '../maker.js';
import type { LookShape } from '../look.js';
import type { CutMode } from '../session.js';
import type { CutTool, Hint, Tab } from '../state.js';

/** Everything the editor says, to put in another language or an app's own words. */
export interface EditorStrings {
  title: string;
  /** Under the title: where the sticker goes, say. Nothing when it's empty. */
  subtitle: string;
  close: string;
  done: string;
  tabs: Record<Tab, string>;
  hints: Record<Hint, string>;
  finding: string;
  empty: string;
  takeOff: string;
  gallery: string;
  camera: string;
  textOnly: string;
  /** What Text only starts with. */
  firstWords: string;
  zoom: string;
  art: string;
  cutModes: Record<CutMode, string>;
  cutTools: Record<CutTool, string>;
  cutNotes: Record<CutTool, string>;
  brush: string;
  undo: string;
  redo: string;
  clear: string;
  shapes: Record<LookShape, string>;
  /** Free, for words alone. */
  pill: string;
  shapeNotes: { words: string; art: string; picture: string; photo: string };
  caption: string;
  stickerWords: string;
  inks: string;
  badge: string;
  bold: string;
  hand: string;
  captionTop: string;
  captionBottom: string;
  moreWords: string;
  layerWords: string;
  layerHint: string;
  /** What a new layer of words says. */
  newWords: string;
  back: string;
  emoji: string;
  pen: string;
  penWidths: readonly string[];
  drawNote: string;
  outline: string;
  outlines: readonly [string, string, string];
  tilt: string;
  handle: string;
  layerNames: { picture: string; art: string; sticker: string };
  discardTitle: string;
  discardNote: string;
  keep: string;
  discard: string;
  notice: (notice: Notice) => string;
}

const OPEN: Partial<Record<StickerErrorCode, string>> = {
  unavailable: 'Photos can’t be cut out in this version of the app',
  memory: 'That photo is too big for this phone',
};
const SAVE: Partial<Record<StickerErrorCode, string>> = {
  unavailable: 'Stickers can’t be made in this version of the app',
  empty: 'There’s nothing on the sticker yet',
  'too-big': 'That sticker can’t be made small enough',
};

export const ENGLISH: EditorStrings = {
  title: 'Sticker maker',
  subtitle: '',
  close: 'Close',
  done: 'Save',
  tabs: { start: 'Start', cut: 'Cut out', shape: 'Shape', text: 'Text', layers: 'Add', draw: 'Draw', outline: 'Outline' },
  hints: {
    opening: 'Cutting it out',
    cut: 'Touch the photo to cut it',
    draw: 'Draw with your finger',
    layer: 'Drag, pinch or twist',
    empty: 'Nothing here yet',
    layers: 'Touch a layer to move it',
    words: 'Style it in Text and Shape',
    art: 'Drag to move, pinch to zoom',
  },
  finding: 'Finding the subject…',
  empty: 'Start with a photo, some words or a drawing',
  takeOff: 'Take it off',
  gallery: 'Photo',
  camera: 'Camera',
  textOnly: 'Text only',
  firstWords: 'hello',
  zoom: 'Zoom',
  art: 'Art',
  cutModes: { auto: 'Subject', whole: 'Whole photo', circle: 'Circle', square: 'Square', heart: 'Heart', star: 'Star' },
  cutTools: { subject: 'Tap', lasso: 'Lasso', erase: 'Erase', restore: 'Restore', wand: 'Wand' },
  cutNotes: {
    subject: 'Tap someone or something in the photo to leave it out or put it back.',
    lasso: 'Draw round what you want to keep.',
    erase: 'Rub out what you don’t want.',
    restore: 'Rub over the photo to bring it back.',
    wand: 'Tap a colour to cut away all of it that’s joined together.',
  },
  brush: 'Size',
  undo: 'Undo',
  redo: 'Redo',
  clear: 'Clear',
  shapes: { free: 'Free', circle: 'Circle', soft: 'Soft', blob: 'Blob', square: 'Square' },
  pill: 'Pill',
  shapeNotes: {
    words: 'Shapes the badge behind your words.',
    art: 'This is already cut out, so Free keeps its edges. Pick a shape to frame it instead.',
    picture: 'This is already cut out, so Free keeps its edges. Pick a shape to frame it instead.',
    photo: 'Free keeps what was cut out. The other shapes frame the whole photo.',
  },
  caption: 'Add a caption',
  stickerWords: 'Type your sticker',
  inks: 'Text',
  badge: 'Badge',
  bold: 'Bold',
  hand: 'Handwritten',
  captionTop: 'Caption on top',
  captionBottom: 'Caption below',
  moreWords: '+ Add more words on top',
  layerWords: 'Words on top',
  layerHint: 'Drag the words on the sticker to move them. Pinch, twist or use their corner to turn and size them.',
  newWords: 'Hello',
  back: 'Done',
  emoji: 'Emoji',
  pen: 'Pen',
  penWidths: ['Thin', 'Medium', 'Thick'],
  drawNote: 'Draw on the sticker with your finger. Lines go over everything else in the picture.',
  outline: 'Outline',
  outlines: ['None', 'Thin', 'Thick'],
  tilt: 'Tilt',
  handle: 'Drag to turn and resize',
  layerNames: { picture: 'Picture', art: 'Art', sticker: 'Sticker' },
  discardTitle: 'Discard this sticker?',
  discardNote: 'It isn’t saved yet, and it won’t be kept.',
  keep: 'Keep making it',
  discard: 'Discard',
  notice: (n) =>
    n.what === 'full' ? 'That’s as many as one sticker takes'
    : n.what === 'open' ? (OPEN[n.code] ?? 'Couldn’t open that photo')
    : n.what === 'cut' ? 'Couldn’t change the cut-out'
    : (SAVE[n.code] ?? 'Couldn’t make the sticker'),
};

/** English with some of it changed. Groups such as `tabs` can be given in part. */
export function makeStrings(changes: EditorStringChanges = {}): EditorStrings {
  const out: Record<string, unknown> = { ...ENGLISH };
  for (const [key, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    const was = out[key];
    out[key] = typeof v === 'object' && !Array.isArray(v) ? { ...(was as object), ...v } : v;
  }
  return out as unknown as EditorStrings;
}

export type EditorStringChanges = {
  [K in keyof EditorStrings]?: EditorStrings[K] extends Record<string, string> ? Partial<EditorStrings[K]> : EditorStrings[K];
};
