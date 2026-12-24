import { describe, expect, it } from 'vitest';

import { photo } from '../test/images.js';
import { colourCut } from './pixels.js';
import { CutSession, HISTORY, isCutMode, subjectsFromMask } from './session.js';

const kept = (mask: Uint8Array) => mask.reduce((n, v) => n + (v >= 128 ? 1 : 0), 0);

describe('CutSession', () => {
  const img = photo(60, 40, [245, 245, 245], [
    { x: 5, y: 5, w: 20, h: 30, c: [200, 30, 30] },
    { x: 35, y: 10, w: 20, h: 20, c: [30, 30, 200] },
  ]);
  const subjects = () => subjectsFromMask(colourCut(img, 60, 40), 60, 40);

  it('starts with every subject kept', () => {
    const s = new CutSession(img, 60, 40, subjects(), 'colour');
    const st = s.state();
    expect(st.subjects).toHaveLength(2);
    expect(st.keep).toEqual([true, true]);
    expect(st.mode).toBe('auto');
    expect(st.how).toBe('colour');
    expect(st.canUndo).toBe(false);
  });

  it('drops a subject that is tapped, and undo brings it back', () => {
    const s = new CutSession(img, 60, 40, subjects(), 'colour');
    expect(s.apply({ k: 'subject', x: 45, y: 20 })).toBe(true);
    expect(s.state().keep).toEqual([true, false]);
    expect(s.mask[20 * 60 + 45]).toBe(0);
    expect(s.mask[20 * 60 + 15]).toBe(255);
    expect(s.state().box).toEqual({ x: 4, y: 4, w: 22, h: 32 });
    expect(s.apply({ k: 'subject', x: 2, y: 2 })).toBe(false);
    expect(s.undo()).toBe(true);
    expect(s.state().keep).toEqual([true, true]);
    expect(s.redo()).toBe(true);
    expect(s.state().keep).toEqual([true, false]);
  });

  it('switches to the whole photo or a shape, and back to the subjects', () => {
    const s = new CutSession(img, 60, 40, subjects(), 'colour');
    s.apply({ k: 'mode', mode: 'whole' });
    expect(kept(s.mask)).toBe(2400);
    expect(s.apply({ k: 'mode', mode: 'whole' })).toBe(false);
    s.apply({ k: 'mode', mode: 'circle' });
    expect(s.state().mode).toBe('circle');
    expect(s.mask[0]).toBe(0);
    s.apply({ k: 'mode', mode: 'auto' });
    expect(s.state().keep).toEqual([true, true]);
  });

  it('brushes and wands as steps, and forgets the redo after a new step', () => {
    const s = new CutSession(img, 60, 40, subjects(), 'colour');
    expect(s.apply({ k: 'brush', pts: [15, 20], r: 3, restore: false })).toBe(true);
    expect(s.mask[20 * 60 + 15]).toBe(0);
    expect(s.apply({ k: 'wand', x: 45, y: 20 })).toBe(true);
    expect(s.mask[20 * 60 + 45]).toBe(0);
    s.undo();
    expect(s.state().canRedo).toBe(true);
    s.apply({ k: 'brush', pts: [10, 10], r: 2, restore: false });
    expect(s.state().canRedo).toBe(false);
  });

  it('keeps the whole photo when nothing was found', () => {
    const s = new CutSession(photo(10, 10, [0, 0, 0]), 10, 10, [], 'model');
    expect(s.state()).toMatchObject({ mode: 'whole', how: 'none', subjects: [] });
    expect(s.apply({ k: 'subject', x: 5, y: 5 })).toBe(false);
  });

  it('gives the cut-out with the mask as its alpha', () => {
    const s = new CutSession(img, 60, 40, subjects(), 'colour');
    const out = new Uint8Array(60 * 40 * 4);
    s.cutout(out);
    expect(out[3]).toBe(0);
    expect([...out.slice((20 * 60 + 15) * 4, (20 * 60 + 15) * 4 + 4)]).toEqual([200, 30, 30, 255]);
  });

  it('lassos as a step', () => {
    const s = new CutSession(img, 60, 40, subjects(), 'colour');
    expect(s.apply({ k: 'lasso', pts: [30, 0, 60, 0, 60, 40, 30, 40], how: 'keep' })).toBe(true);
    expect(s.state().box).toEqual({ x: 30, y: 0, w: 30, h: 40 });
    s.undo();
    expect(s.state().box).toEqual({ x: 4, y: 4, w: 52, h: 32 });
  });

  it('takes no step for a mode that changes nothing', () => {
    const s = new CutSession(img, 60, 40, subjects(), 'colour');
    expect(s.apply({ k: 'mode', mode: 'auto' })).toBe(false);
    expect(s.state().canUndo).toBe(false);
    const none = new CutSession(photo(10, 10, [0, 0, 0]), 10, 10, [], 'model');
    expect(none.apply({ k: 'mode', mode: 'auto' })).toBe(false);
    expect(none.state().mode).toBe('whole');
  });

  it('starts a mode afresh when it is chosen again after a brush', () => {
    const s = new CutSession(img, 60, 40, subjects(), 'colour');
    s.apply({ k: 'mode', mode: 'whole' });
    s.apply({ k: 'brush', pts: [15, 20], r: 5, restore: false });
    expect(s.apply({ k: 'mode', mode: 'whole' })).toBe(true);
    expect(kept(s.mask)).toBe(2400);
  });

  it('goes back so far and no further', () => {
    const s = new CutSession(img, 60, 40, subjects(), 'colour');
    for (let i = 0; i < HISTORY + 10; i++) expect(s.apply({ k: 'subject', x: 45, y: 20 })).toBe(true);
    let back = 0;
    while (s.undo()) back++;
    expect(back).toBe(HISTORY - 1);
    expect(s.undo()).toBe(false);
  });

  it('picks the smaller of two subjects that lie over each other, and one by its box', () => {
    const whole = new Uint8Array(100).fill(255);
    const small = new Uint8Array(100);
    small[33] = 255;
    const s = new CutSession(photo(10, 10, [0, 0, 0]), 10, 10, [
      { box: { x: 0, y: 0, w: 10, h: 10 }, mask: whole },
      { box: { x: 2, y: 2, w: 3, h: 3 }, mask: small },
    ], 'model');
    expect(s.subjectAt(3, 3)).toBe(1);
    expect(s.subjectAt(8, 8)).toBe(0);
    expect(s.subjectAt(20, 3)).toBe(-1);
    const alone = new CutSession(photo(10, 10, [0, 0, 0]), 10, 10, [{ box: { x: 2, y: 2, w: 3, h: 3 }, mask: small }], 'model');
    expect(alone.subjectAt(2, 4)).toBe(0);
    expect(alone.subjectAt(8, 8)).toBe(-1);
  });

  it('knows its modes', () => {
    expect([isCutMode('heart'), isCutMode('blob'), isCutMode(3)]).toEqual([true, false, false]);
  });
});
