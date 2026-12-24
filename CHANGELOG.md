# Changelog

## 1.1.0 (2026-12-24)

- `<StickerMaker active>`: false while another screen is over the editor, so Android's back button goes to that screen. True when it isn't given, as before.
- Browsers no longer draw their own ring round a text field, which has a border already.

## 1.0.0 (2026-12-24)

The first release. From here on, breaking changes come only in major versions.

- `sticker-smith`: the engine, with no dependencies. Cut-outs by colour, wand, lasso, brush and shape, with undo and redo; die-cut outlines; recipes and their layout; layers and pen lines; linked pictures on top; still and moving sticker files known by their bytes; ids and base64; the editor's state as a pure reducer; and `StickerMaker`, a maker with no UI.
- `sticker-smith/native`: `stickerEngine`, an Android module that finds subjects with Google Play services and captures and finishes stickers, and a canvas engine for browsers. The pixel work is the same in Kotlin and TypeScript.
- `sticker-smith/editor`: the `<StickerMaker>` component, with a theme, words, tabs, pickers and buttons to change, and `useStickerMaker` for a UI of your own.
