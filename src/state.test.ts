import { describe, expect, it } from 'vitest';

import type { Cut } from './engine.js';
import { makeKit } from './kit.js';
import { BRUSH_MAX, reduce, startState, viewOf, wordsOn, type MakerAction, type MakerState } from './state.js';

const cut = (more: Partial<Cut> = {}): Cut => ({
  photo: 'photo', cut: 'cut-1', w: 100, h: 80, subjects: [], keep: [], mode: 'auto', box: { x: 10, y: 10, w: 40, h: 40 },
  canUndo: false, canRedo: false, how: 'model', labels: ['dog'], ...more,
});
const run = (s: MakerState, ...actions: MakerAction[]) => actions.reduce((now, a) => reduce(now, a), s);
const START = startState();

describe('starting', () => {
  it('is a new sticker with nothing on it', () => {
    expect(viewOf(START)).toMatchObject({ words: true, base: false, any: false, canSave: false, hint: 'empty' });
  });

  it('takes a recipe, free unless it says otherwise', () => {
    expect(startState(undefined, { art: 'cup' }).look).toMatchObject({ art: 'cup', sh: 'free', ol: 2 });
    expect(startState(undefined, { art: 'cup', sh: 'blob' }).look.sh).toBe('blob');
  });

  it('cuts a photo out when a subject was found, and frames it otherwise', () => {
    const found = run(START, { type: 'opening', uri: 'x' }, { type: 'opened', cut: cut() });
    expect(found).toMatchObject({ busy: null, opening: null, labels: ['dog'], photo: { cut: 'cut-1', w: 100 }, look: { sh: 'free' } });
    expect(run(START, { type: 'opened', cut: cut({ how: 'colour' }) }).look.sh).toBe('circle');
    expect(run(START, { type: 'opened', cut: cut({ box: null }) }).look.sh).toBe('circle');
  });

  it('swaps a photo for art or words, with its cut and labels', () => {
    const photo = run(START, { type: 'opened', cut: cut() }, { type: 'tab', tab: 'cut' });
    expect(photo.tab).toBe('cut');
    expect(run(photo, { type: 'art', id: 'cup' })).toMatchObject({ photo: null, cut: null, labels: [], tab: 'start', look: { art: 'cup', sh: 'free' } });
    expect(run(photo, { type: 'words', text: 'hello' })).toMatchObject({ photo: null, tab: 'text', look: { cap: 'hello' } });
    expect(run(photo, { type: 'look', set: { cap: 'mine' } }, { type: 'words', text: 'hello' }).look.cap).toBe('mine');
  });

  it('takes a picture that is cut out already as it is, with no second outline', () => {
    const s = run(START, { type: 'picture', photo: { cut: 'a', photo: 'a', w: 9, h: 9, box: null }, labels: ['cat'] });
    expect(s).toMatchObject({ cut: null, labels: ['cat'], look: { sh: 'free', ol: 0 } });
    expect(run(s, { type: 'tab', tab: 'cut' }).tab).toBe('start');
  });
});

describe('the recipe', () => {
  it('stays in range', () => {
    const art = run(START, { type: 'art', id: 'cup' });
    expect(run(art, { type: 'look', set: { z: 99, r: -99, x: 999, y: -999, cap: 'x'.repeat(99) } }).look).toMatchObject({ z: 2.5, r: -15, x: 70, y: -70, cap: 'x'.repeat(24) });
    expect(run(art, { type: 'zoom', by: 2 }).look.z).toBe(2);
    expect(run(art, { type: 'zoom', by: Number.NaN }, { type: 'zoom', by: 0 }).look.z).toBe(1);
    expect(run(art, { type: 'pan', dx: 0.1, dy: -0.1 }).look).toMatchObject({ x: 12, y: -12 });
  });

  it('has nothing to pan or zoom with words alone', () => {
    expect(run(START, { type: 'pan', dx: 1, dy: 1 }, { type: 'zoom', by: 2 })).toBe(START);
  });

  it('shows the cut after a step of it', () => {
    const framed = run(START, { type: 'opened', cut: cut({ how: 'colour' }) }, { type: 'cutting' });
    expect(viewOf(framed).canSave).toBe(false);
    expect(run(framed, { type: 'cut', cut: null })).toMatchObject({ busy: null, look: { sh: 'circle' } });
    expect(run(framed, { type: 'cut', cut: cut({ cut: 'cut-2' }) })).toMatchObject({ photo: { cut: 'cut-2' }, look: { sh: 'free' } });
  });
});

describe('layers', () => {
  const two = run(START, { type: 'add', layer: { kind: 'emoji', e: '🔥' } }, { type: 'add', layer: { kind: 'text', text: 'hi', cc: '#000000', f: 'bold' } });
  const [fire, words] = two.layers.map((l) => l.id);

  it('are picked as they are put on, and change by themselves', () => {
    expect(two.picked).toBe(words);
    expect(viewOf(two)).toMatchObject({ any: true, base: false, hint: 'layer', text: { text: 'hi' } });
    const s = run(two, { type: 'layerText', set: { text: 'y'.repeat(60) } }, { type: 'layer', id: fire, change: (l) => ({ ...l, x: 1 }) });
    expect(s.layers).toMatchObject([{ kind: 'emoji', x: 1 }, { text: 'y'.repeat(40) }]);
    expect(viewOf(run(two, { type: 'pick', id: null })).hint).toBe('layers');
  });

  it('come to the front, and change nothing when they are there', () => {
    expect(run(two, { type: 'front', id: fire }).layers.map((l) => l.id)).toEqual([words, fire]);
    expect(run(two, { type: 'front', id: words })).toBe(two);
  });

  it('come off, letting go of the one picked', () => {
    expect(run(two, { type: 'remove', id: words })).toMatchObject({ picked: null, layers: [{ id: fire }] });
    expect(run(two, { type: 'remove', id: fire }).picked).toBe(words);
  });

  it('are left as they are when there is no room', () => {
    expect(reduce(two, { type: 'add', layer: { kind: 'emoji', e: 'x' } }, makeKit({ layersMax: 2 }))).toBe(two);
  });
});

describe('the pen', () => {
  const line = (s: MakerState, y: number) => run(s, { type: 'penDown', x: 0.1, y }, { type: 'penMove', x: 0.5, y }, { type: 'penUp' });

  it('draws lines, which undo and redo', () => {
    const s = line(line(START, 0.1), 0.2);
    expect(s.strokes.map((l) => l.pts)).toEqual([[0.1, 0.1, 0.5, 0.1], [0.1, 0.2, 0.5, 0.2]]);
    const back = run(s, { type: 'undoStroke' });
    expect(back.strokes).toHaveLength(1);
    expect(run(back, { type: 'redoStroke' }).strokes).toEqual(s.strokes);
    expect(line(back, 0.9).future).toEqual([]);
  });

  it('clears, which undoes too', () => {
    const s = run(line(START, 0.1), { type: 'clearStrokes' });
    expect(s.strokes).toEqual([]);
    expect(run(s, { type: 'undoStroke' }).strokes).toHaveLength(1);
    expect(run(START, { type: 'clearStrokes' }, { type: 'undoStroke' }, { type: 'redoStroke' }, { type: 'penUp' })).toBe(START);
  });

  it('stops at the most lines', () => {
    const kit = makeKit({ strokesMax: 0 });
    expect(reduce(START, { type: 'penDown', x: 0, y: 0 }, kit)).toBe(START);
  });
});

describe('the rest', () => {
  it('keeps the brush in range', () => {
    expect(run(START, { type: 'brush', brush: 9 }).brush).toBe(BRUSH_MAX);
  });

  it('is bare while it is saved, and itself after', () => {
    const s = run(START, { type: 'words', text: 'hi' }, { type: 'saving', pins: 'red' });
    expect(s).toMatchObject({ bare: true, pins: 'red', busy: 'saving' });
    expect(run(s, { type: 'idle' })).toMatchObject({ bare: false, pins: null, busy: null });
  });

  it('says the words on it', () => {
    const s = run(START, { type: 'art', id: 'cup' }, { type: 'look', set: { cap: ' good morning ' } }, { type: 'add', layer: { kind: 'emoji', e: '🔥' } }, { type: 'add', layer: { kind: 'art', art: 'nope' } });
    expect(wordsOn(s, (id) => (id === 'cup' ? 'Cup' : undefined))).toEqual(['good morning', 'Cup', '🔥']);
  });
});
