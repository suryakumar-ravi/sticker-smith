import { describe, expect, it, vi } from 'vitest';

import { errorCode, type CaptureArgs } from '../engine.js';
import type { NativeCut, NativeModule } from './module.js';
import { phoneEngine } from './phone.js';

const CUT: NativeCut = {
  session: 's1', photo: 'file:///photo', cut: 'file:///cut-1', w: 10, h: 10, subjects: [], keep: [], mode: 'auto', box: null, canUndo: false, canRedo: false, how: 'model', labels: [],
};

function fake(changes: Partial<NativeModule> = {}) {
  const native = {
    prepare: vi.fn(async () => 'downloading' as const),
    open: vi.fn(async () => CUT),
    apply: vi.fn(async () => ({ ...CUT, cut: 'file:///cut-2' })),
    undo: vi.fn(async () => CUT),
    redo: vi.fn(async () => null),
    close: vi.fn(),
    capture: vi.fn(async () => 'file:///shot'),
    finish: vi.fn(async () => ({ data: 'AQID', w: 512, h: 512 })),
    ...changes,
  };
  return { native, engine: phoneEngine(native, (v) => (v === 'view' ? 7 : null)) };
}

describe('the phone’s engine', () => {
  it('cuts a photo in its own session, which the cut doesn’t show', async () => {
    const { native, engine } = fake();
    const cut = await engine.open('file:///a', 1024);
    expect(native.open).toHaveBeenCalledWith('file:///a', 1024);
    expect(cut.first).not.toHaveProperty('session');
    const next = await cut.apply({ k: 'mode', mode: 'whole' });
    expect(native.apply).toHaveBeenCalledWith('s1', { k: 'mode', mode: 'whole' });
    expect(next?.cut).toBe('file:///cut-2');
    expect(next).not.toHaveProperty('session');
    expect((await cut.undo())?.cut).toBe('file:///cut-1');
    expect(await cut.redo()).toBeNull();
    cut.close();
    expect(native.close).toHaveBeenCalledWith('s1');
  });

  it('captures the view on the screen, and finishes it', async () => {
    const { native, engine } = fake();
    expect(await engine.capture({ view: 'view' } as CaptureArgs)).toBe('file:///shot');
    expect(native.capture).toHaveBeenCalledWith(7);
    await expect(engine.capture({ view: null } as CaptureArgs)).rejects.toMatchObject({ code: 'failed' });
    const outline = { colour: '#FFFFFF', radius: 9 };
    const made = await engine.finish('file:///shot', { side: 512, pad: 14, outline, maxBytes: 90_000 });
    expect(native.finish).toHaveBeenCalledWith('file:///shot', 512, 14, outline, 90_000);
    expect(made).toEqual({ data: 'AQID', bytes: new Uint8Array([1, 2, 3]), w: 512, h: 512 });
  });

  it('says so when a build has no native module', async () => {
    const engine = phoneEngine(null, () => 1);
    expect(engine.available()).toBe(false);
    expect(await engine.prepare()).toBe('unavailable');
    expect(errorCode(await engine.open('a', 1).catch((e: unknown) => e))).toBe('unavailable');
  });

  it('takes a model that can’t be asked for as unavailable', async () => {
    const { engine } = fake({ prepare: () => Promise.reject(new Error('no Play services')) });
    expect(await engine.prepare()).toBe('unavailable');
  });
});
