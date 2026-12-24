import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';

import type { StickerMaker } from '../maker.js';
import { viewOf, type MakerState, type MakerView } from '../state.js';
import type { EditorStrings } from './strings.js';
import type { EditorTheme } from './theme.js';

/** What every part of the editor needs. */
export interface Editor {
  maker: StickerMaker;
  theme: EditorTheme;
  strings: EditorStrings;
  /** Draws a linked picture, `size` px square: moving, or cached, or credited, as the app does. */
  renderLink?: (link: { uri: string; size: number }) => ReactNode;
}

export const EditorContext = createContext<Editor | null>(null);

export function useEditor(): Editor {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error('Not in a sticker editor');
  return editor;
}

/** A maker's state and what to show for it, kept up to date. */
export function useMakerState(maker: StickerMaker): { state: MakerState; view: MakerView } {
  const state = useSyncExternalStore(maker.subscribe, maker.getState, maker.getState);
  return { state, view: viewOf(state) };
}
