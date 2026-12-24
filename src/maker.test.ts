import { describe, expect, it, vi } from 'vitest';

import { StickerError, type CaptureArgs, type Cut, type CutHandle, type FinishOptions, type StickerEngine } from './engine.js';
import { stickerId } from './id.js';
import { makeKit } from './kit.js';
import { StickerMaker, type MakerOptions, type Notice } from './maker.js';

const CUT: Cut = {
  photo: 'photo', cut: 'cut-0', w: 100, h: 80, subjects: [], keep: [], mode: 'auto', box: { x: 0, y: 0, w: 50, h: 50 },
  canUndo: false, canRedo: false, how: 'model', labels: ['dog'],
};

/** An engine that notes what it's asked. */
function fake(changes: Partial<StickerEngine> = {}) {
  const handles: { close: ReturnType<typeof vi.fn>; steps: unknown[] }[] = [];
  const captures: CaptureArgs[] = [];
  const finishes: FinishOptions[] = [];
  const engine: StickerEngine = {
    available: () => true,
    prepare: async () => 'ready',
    open: async () => {
      const steps: unknown[] = [];
      const close = vi.fn();
      handles.push({ close, steps });
      const step = async (op: unknown) => {
        steps.push(op);
        return op === 'none' ? null : { ...CUT, cut: `cut-${steps.length}`, canUndo: true };
      };
      return { first: CUT, apply: step, undo: () => step('undo'), redo: () => step('none'), close } as CutHandle;
    },
    capture: async (args) => {
      captures.push(args);
      return 'shot';
    },
    finish: async (_, options) => {
      finishes.push(options);
      return { bytes: new Uint8Array([1, 2, 3]), data: 'AQID', w: 512, h: 512 };
    },
    ...changes,
  };
  return { engine, handles, captures, finishes };
}

function make(engine: StickerEngine, more: Partial<MakerOptions> = {}) {
  const notices: Notice[] = [];
  const maker = new StickerMaker({ engine, settle: async () => {}, onNotice: (n) => notices.push(n), ...more });
  return { maker, notices };
}

describe('a photo', () => {
  it('opens, is cut a step at a time, and is let go of', async () => {
    const { engine, handles } = fake();
    const { maker } = make(engine);
    expect(await maker.openPhoto('a.jpg')).toBe(true);
    expect(await maker.cut({ k: 'subject', x: 1, y: 2 })).toBe(true);
    expect(maker.getState().photo?.cut).toBe('cut-1');
    expect(await maker.cut('undo')).toBe(true);
    expect(await maker.cut('redo')).toBe(false);
    expect(maker.getState().busy).toBeNull();
    expect(handles[0].steps).toEqual([{ k: 'subject', x: 1, y: 2 }, 'undo', 'none']);
    maker.close();
    expect(handles[0].close).toHaveBeenCalledOnce();
  });

  it('is let go of when another, art or words take its place', async () => {
    const { engine, handles } = fake();
    const { maker } = make(engine);
    await maker.openPhoto('a.jpg');
    await maker.openPhoto('b.jpg');
    expect(handles[0].close).toHaveBeenCalledOnce();
    expect(handles[1].close).not.toHaveBeenCalled();
    maker.dispatch({ type: 'art', id: 'cup' });
    expect(handles[1].close).toHaveBeenCalledOnce();
    expect(await maker.cut('undo')).toBe(false);
  });

  it('that opens after the maker closed is let go of at once', async () => {
    const { engine, handles } = fake();
    const { maker } = make(engine);
    const opening = maker.openPhoto('a.jpg');
    maker.close();
    expect(await opening).toBe(false);
    expect(handles[0].close).toHaveBeenCalledOnce();
    expect(maker.getState().photo).toBeNull();
  });

  it('waits its turn: one thing at a time', async () => {
    const { engine, handles } = fake();
    const { maker } = make(engine);
    const [first, second] = await Promise.all([maker.openPhoto('a.jpg'), maker.openPhoto('b.jpg')]);
    expect([first, second, handles.length]).toEqual([true, false, 1]);
    const steps = await Promise.all([maker.cut('undo'), maker.cut('undo')]);
    expect(steps).toEqual([true, false]);
  });

  it('that cannot be opened says why, and leaves the sticker as it was', async () => {
    const bad = fake({ open: async () => Promise.reject(new StickerError('bad-image')) });
    const { maker, notices } = make(bad.engine);
    expect(await maker.openPhoto('a.txt')).toBe(false);
    expect(notices).toEqual([{ what: 'open', code: 'bad-image' }]);
    expect(maker.getState()).toMatchObject({ busy: null, opening: null });
    const none = make(fake({ available: () => false }).engine);
    await none.maker.openPhoto('a.jpg');
    expect(none.notices).toEqual([{ what: 'open', code: 'unavailable' }]);
  });
});

describe('finishing', () => {
  it('draws it bare, outlines it, and says all about it', async () => {
    const { engine, captures, finishes } = fake();
    const { maker } = make(engine, { art: [{ id: 'cup', label: 'Cup', source: 1 }] });
    maker.dispatch({ type: 'art', id: 'cup' });
    maker.dispatch({ type: 'look', set: { cap: 'hi', ol: 1 } });
    const seen: boolean[] = [];
    maker.subscribe(() => seen.push(maker.getState().bare));
    const made = await maker.finish(() => 'the view');
    expect(captures[0]).toMatchObject({ view: 'the view', side: 268, size: 232, base: true, pins: null, layers: [] });
    expect(finishes).toEqual([{ side: 512, pad: 16, outline: { colour: '#FFFFFF', radius: 8 }, maxBytes: 100_000 }]);
    expect(made).toMatchObject({ id: stickerId(new Uint8Array([1, 2, 3])), size: 3, data: 'AQID', w: 512, words: ['hi', 'Cup'], labels: [], tops: [], look: { art: 'cup' } });
    expect(seen).toEqual([true, false]);
  });

  it('keeps links out of the picture and pins its edges for them', async () => {
    const { engine, captures, finishes } = fake();
    const { maker } = make(engine);
    maker.add({ kind: 'emoji', e: '🔥' });
    maker.add({ kind: 'link', u: 'https://a.example/x.gif' });
    maker.dispatch({ type: 'look', set: { ol: 0 } });
    const made = await maker.finish();
    expect(captures[0].layers.map((l) => l.kind)).toEqual(['emoji']);
    expect(captures[0].pins).toMatch(/^rgba\(\d+,\d+,\d+,0\.07\)$/);
    expect(finishes[0].outline).toBeNull();
    expect(made?.tops).toMatchObject([{ u: 'https://a.example/x.gif' }]);
  });

  it('does nothing with nothing on it, or while a photo is opening', async () => {
    const { engine, captures } = fake();
    const { maker } = make(engine);
    expect(await maker.finish()).toBeNull();
    maker.dispatch({ type: 'words', text: 'hi' });
    const opening = maker.openPhoto('a.jpg');
    expect(await maker.finish()).toBeNull();
    await opening;
    expect(captures).toEqual([]);
  });

  it('that fails says why, whichever engine failed, and can be tried again', async () => {
    const native = Object.assign(new Error('Nothing shows in the sticker.'), { code: 'empty' });
    const { maker, notices } = make(fake({ finish: async () => Promise.reject(native) }).engine);
    maker.dispatch({ type: 'words', text: 'hi' });
    expect(await maker.finish()).toBeNull();
    expect(notices).toEqual([{ what: 'save', code: 'empty' }]);
    expect(maker.getState()).toMatchObject({ busy: null, bare: false });
  });
});

describe('starting and leaving', () => {
  it('has nothing to lose until something changes', async () => {
    const { engine } = fake();
    expect(make(engine).maker.isDirty()).toBe(false);
    const { maker } = make(engine, { picture: { uri: 's.webp', w: 512, h: 512, labels: ['cat'], tops: [{ u: 'https://a.example/x.gif', x: 0.5, y: 0.5, s: 1, r: 0 }] } });
    expect(maker.isDirty()).toBe(false);
    expect(maker.getState().layers[0]).toMatchObject({ kind: 'link', x: 0.5, s: 0.779 });
    expect(maker.getState().labels).toEqual(['cat']);
    maker.dispatch({ type: 'tab', tab: 'text' });
    expect(maker.isDirty()).toBe(false);
    maker.dispatch({ type: 'look', set: { cap: 'hi' } });
    expect(maker.isDirty()).toBe(true);
  });

  it('works again after it is closed and opened', async () => {
    const { maker } = make(fake().engine);
    maker.close();
    expect(await maker.openPhoto('a.jpg')).toBe(false);
    maker.open();
    expect(await maker.openPhoto('a.jpg')).toBe(true);
  });

  it('says when there is no more room', () => {
    const { maker, notices } = make(fake().engine, { kit: makeKit({ layersMax: 1, topsMax: 0, strokesMax: 0 }) });
    expect(maker.add({ kind: 'emoji', e: 'a' })).toBe(true);
    expect(maker.add({ kind: 'emoji', e: 'b' })).toBe(false);
    expect(maker.add({ kind: 'link', u: 'https://a.example/x' })).toBe(false);
    maker.dispatch({ type: 'penDown', x: 0, y: 0 });
    expect(notices).toEqual([{ what: 'full', kind: 'layer' }, { what: 'full', kind: 'link' }, { what: 'full', kind: 'stroke' }]);
  });
});
