import { useCallback, useEffect, useRef, useState } from 'react';

import { StickerMaker, type MakerOptions, type Notice } from '../maker.js';
import type { MakerState, MakerView } from '../state.js';
import { useMakerState } from './context.js';

/**
 * A sticker being made, for a UI of your own: the maker, its state, and what
 * to show for it. The options are read once, except `onNotice`. The photo is
 * let go of when the component goes.
 */
export function useStickerMaker(options: MakerOptions): { maker: StickerMaker; state: MakerState; view: MakerView } {
  const told = useRef(options.onNotice);
  useEffect(() => {
    told.current = options.onNotice;
  });
  const onNotice = useCallback((n: Notice) => told.current?.(n), []);
  const [maker] = useState(() => new StickerMaker({ ...options, onNotice }));
  useEffect(() => {
    maker.open();
    return () => maker.close();
  }, [maker]);
  return { maker, ...useMakerState(maker) };
}
