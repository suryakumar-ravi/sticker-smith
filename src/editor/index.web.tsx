import { stickerEngine } from '../native/index.web.js';
import { StickerMakerView, type StickerMakerProps } from './StickerMaker.js';

export * from './shared.js';

/** The whole editor. See `StickerMakerProps`. */
export function StickerMaker({ engine = stickerEngine, ...props }: StickerMakerProps) {
  return <StickerMakerView engine={engine} {...props} />;
}
