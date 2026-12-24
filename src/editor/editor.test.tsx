import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Cut, StickerEngine } from '../engine.js';
import { StickerMaker } from '../maker.js';
import { TABS, viewOf } from '../state.js';
import { EditorContext } from './context.js';
import { StickerMaker as Editor } from './index.web.js';
import { CutPanel, DrawPanel, OutlinePanel, ShapePanel, StartPanel, TextPanel } from './panels.js';
import { Stage } from './Stage.js';
import { ENGLISH } from './strings.js';
import { LIGHT_THEME } from './theme.js';

const CUT: Cut = {
  photo: 'photo.png', cut: 'cut.png', w: 100, h: 80, subjects: [{ x: 1, y: 1, w: 20, h: 20 }], keep: [true], mode: 'auto', box: { x: 0, y: 0, w: 50, h: 50 }, canUndo: false, canRedo: false, how: 'model', labels: [],
};
const engine: StickerEngine = {
  available: () => true,
  prepare: async () => 'ready',
  open: async () => ({ first: CUT, apply: async () => CUT, undo: async () => CUT, redo: async () => CUT, close: () => {} }),
  capture: async () => 'shot',
  finish: async () => ({ bytes: new Uint8Array([1]), data: 'AQ==', w: 512, h: 512 }),
};
const art = [{ id: 'sun', label: 'A sun', source: { uri: 'sun.png' } }];
const nothing = () => {};

const inside = (maker: StickerMaker, ui: ReactNode) =>
  renderToString(<EditorContext.Provider value={{ maker, theme: LIGHT_THEME, strings: ENGLISH }}>{ui}</EditorContext.Provider>);
const stage = (maker: StickerMaker) => inside(maker, <Stage state={maker.getState()} view={viewOf(maker.getState())} captured={{ current: null }} />);

describe('the editor', () => {
  it('starts empty, with its tabs but no cut-out', () => {
    const html = renderToString(<Editor engine={engine} art={art} onDone={nothing} onCancel={nothing} />);
    for (const t of TABS) if (t !== 'cut') expect(html).toContain(`>${ENGLISH.tabs[t]}<`);
    expect(html).not.toContain(`>${ENGLISH.tabs.cut}<`);
    expect(html).toContain(ENGLISH.empty);
    expect(html).toContain('aria-label="A sun"');
  });

  it('shows only what it’s given', () => {
    const html = renderToString(
      <Editor engine={engine} tabs={['start', 'text']} strings={{ title: 'Mine' }} takePhoto={async () => null} action="Send it" look={{ cap: 'hey' }} onDone={nothing} onCancel={nothing} />,
    );
    expect(html).toContain('>Mine<');
    expect(html).toContain('Send it');
    expect(html).toContain('hey');
    expect(html).toContain(ENGLISH.camera);
    expect(html).not.toContain(`aria-label="${ENGLISH.gallery}"`);
    expect(html).not.toContain(`>${ENGLISH.tabs.draw}<`);
  });

  it('draws the photo being cut over the sticker, which stays drawn to be captured', async () => {
    const maker = new StickerMaker({ engine });
    await maker.openPhoto('a.jpg');
    maker.dispatch({ type: 'look', set: { cap: 'hey' } });
    const drawn = () => {
      const html = stage(maker);
      return { sticker: html.includes('hey'), subjects: html.includes(`stroke="${LIGHT_THEME.accent}"`) };
    };
    maker.dispatch({ type: 'tab', tab: 'shape' });
    expect(drawn()).toEqual({ sticker: true, subjects: false });
    maker.dispatch({ type: 'tab', tab: 'cut' });
    expect(drawn()).toEqual({ sticker: true, subjects: true });
    maker.dispatch({ type: 'saving', pins: null });
    expect(drawn()).toEqual({ sticker: true, subjects: false });
  });

  it('has no marks on what’s captured', () => {
    const maker = new StickerMaker({ engine, look: { cap: 'hey' } });
    maker.add({ kind: 'emoji', e: 'E' });
    expect(stage(maker)).toContain(ENGLISH.handle);
    maker.dispatch({ type: 'saving', pins: null });
    expect(stage(maker)).not.toContain(ENGLISH.handle);
  });

  it('draws every panel, for a photo and for words', async () => {
    const maker = new StickerMaker({ engine, art });
    const all = () => {
      const p = { state: maker.getState(), view: viewOf(maker.getState()) };
      return inside(maker, <><StartPanel {...p} /><CutPanel {...p} /><ShapePanel {...p} /><TextPanel {...p} /><DrawPanel {...p} /><OutlinePanel {...p} /></>);
    };
    maker.dispatch({ type: 'words', text: 'hey' });
    expect(all()).toContain(ENGLISH.badge);
    await maker.openPhoto('a.jpg');
    const photo = all();
    expect(photo).toContain(ENGLISH.cutNotes.subject);
    expect(photo).not.toContain(ENGLISH.badge);
    maker.add({ kind: 'text', text: 'more', cc: '#000000', f: 'bold' });
    expect(all()).toContain(ENGLISH.layerHint);
  });
});
