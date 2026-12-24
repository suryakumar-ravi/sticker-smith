// The engine's public entry: no dependencies, no UI, nothing from a platform.

export { alphaBox, applyMask, brush, colourCut, distanceField, fitBox, lasso, maskBox, outline, pieces, pixelAt, shapeMask, shapePlace, SHAPES, soften, wand, WAND_TOLERANCE } from './pixels.js';
export type { Box, Paint, Piece, Rgba, Shape } from './pixels.js';
export { CUT_MODES, CutSession, HISTORY, isCutMode, SUBJECT_MIN, SUBJECTS_MAX, subjectsFromMask } from './session.js';
export type { CutHow, CutMode, CutOp, CutState, Subject } from './session.js';
export { clipText, DEFAULT_KIT, makeKit, padFor } from './kit.js';
export type { Kit, KitFont } from './kit.js';
export { fade, hexColour, lightness } from './colour.js';
export {
  artBox, artPlace, BADGE_MAX, badgeOf, badgeSize, captionEdge, captionOf, captionSize, cleanLook, cornersOf, cornersPath, edgeOf, EMOJI_FILL, fitKept, inkOf, lineHeightOf,
  LOOK_SHAPES, needsPath, outlineOf, outlineWidth, shapeOf, SHIFT_MAX, TEXT_EDGE, TEXT_PAD, TILT_MAX, unit, withBadge, ZOOM_MAX, ZOOM_MIN,
} from './look.js';
export type { Corner, LookFont, LookOutline, LookShape, Photo, StickerLook } from './look.js';
export { canvasTops, handled, isLinked, isText, layerId, moved, newPlace, place, roomFor, scaled, startSize, strokePath, toFront, withPoint } from './layers.js';
export type { Layer, LayerKind, NewLayer, Stroke } from './layers.js';
export { cleanTops, isHttps, isStickerTop, topOnCanvas, topOnSticker } from './tops.js';
export type { IsLink, StickerTop } from './tops.js';
export { formatExt, formatMime, gifFrames, imageSize, imageType, isAnimated, isLottie, isPlayed, isStickerFormat, LOTTIE_MAX, lottieOf, motionOf, motionProblem, mp4Size, STICKER_FORMATS, webmSize } from './formats.js';
export type { Gunzip, ImageType, LottieJson, Motion, StickerFormat } from './formats.js';
export { STICKER_ID, stickerId } from './id.js';
export { fromBase64, toBase64 } from './base64.js';
export { errorCode, pinTint, StickerError } from './engine.js';
export type { Art, ArtSource, CaptureArgs, Cut, CutHandle, FinishOptions, MadeSticker, ModelState, StickerEngine, StickerErrorCode } from './engine.js';
export { bakedLayers, BRUSH_MAX, BRUSH_MIN, CUT_TOOLS, newLook, reduce, startState, TABS, viewOf, wordsOn } from './state.js';
export type { CutTool, Hint, MakerAction, MakerState, MakerView, Pen, StickerDoc, Tab } from './state.js';
export { DEFAULT_STAGE, StickerMaker } from './maker.js';
export type { FinishedSticker, MakerOptions, Notice, Picture, Stage } from './maker.js';
