# sticker-smith

**A sticker maker for React Native, Expo and the web.** Pick a photo, cut the subject out, frame or outline it, add a caption, emoji, pictures and drawing on top, and get a finished WebP with its size and a stable id. Use the whole editor as one component, build your own UI on a headless maker, or use only the pixel engine.

| Entry point | What it is | Needs |
|---|---|---|
| `sticker-smith` | The engine: masks, cut-out steps with undo, recipes, layers, file formats, ids, and a maker with no UI. | Nothing |
| `sticker-smith/native` | Cutting out and finishing: an Android native module, and a canvas engine for browsers. | `expo`, `react-native` |
| `sticker-smith/editor` | The editor: `<StickerMaker>`, the `useStickerMaker` hook and the parts it's made of. | also `react`, `react-native-svg` |

## What it runs on

| | Cut-out | |
|---|---|---|
| Android | Finds people, animals and things with the on-device subject model of Google Play services | Needs a development or release build |
| Web | Finds the subject by colour, which suits plain backgrounds | No model to download |
| iOS, Expo Go | None yet: `stickerEngine.available()` is `false` and photos can't be opened | You can pass an `engine` of your own |

Photos never leave the device.

## Install

```sh
npx expo install sticker-smith react-native-svg
```

Then make a new build of the app: the Android module is linked by itself. Everything outside `sticker-smith` itself is an optional peer dependency, so installing the engine alone brings nothing.

Play services downloads the model the first time it's asked for (the editor asks when it opens). To have it fetched when the app is installed, add this to the app's manifest, in a config plugin if you use one:

```xml
<meta-data android:name="com.google.mlkit.vision.DEPENDENCIES" android:value="subject_segment,ica" />
```

An app has only one such line: join the values if another library adds one too.

## The editor

```tsx
import * as ImagePicker from 'expo-image-picker';
import { StickerMaker } from 'sticker-smith/editor';

const pick = async () => (await ImagePicker.launchImageLibraryAsync()).assets?.[0].uri ?? null;

export function NewSticker({ photo, close }: { photo?: string; close: () => void }) {
  return (
    <StickerMaker
      photo={photo}
      pickPhoto={pick}
      onDone={async (sticker) => {
        await save(sticker.id, sticker.bytes); // a 512 × 512 WebP of at most 100 kB
        close();
      }}
      onCancel={close}
    />
  );
}
```

It fills its parent. The buttons wait for the promise `onDone` gives, and closing asks first when something would be lost.

| Prop | |
|---|---|
| `photo`, `look`, `picture` | What to start from: a photo to cut out, a recipe, or a sticker made before. |
| `pickPhoto`, `takePhoto` | Your photo picker and camera: `() => Promise<string \| null>`. Each shows its button. |
| `art` | Pictures of your own to start from or put on top: `{ id, label, source }`. |
| `kit` | What decides how a sticker comes out. See [the kit](#the-kit). |
| `theme`, `strings` | The editor's own colours and fonts (`LIGHT_THEME`, `DARK_THEME`), and its words. Give only what changes. |
| `tabs` | Which tabs show, in order: `start`, `cut`, `shape`, `text`, `layers`, `draw`, `outline`. |
| `insets`, `style`, `stage` | Room for the phone's bars, the root's style, and the canvas's size. |
| `action` | A wide button at the bottom, "Save and send" say. `onDone(sticker, by)` says which button it was. |
| `renderAdd` | What the Add tab shows in place of emoji and art: `(add) => <YourPicker onPick={(e) => add({ kind: 'emoji', e })} />`. |
| `renderLink` | Draws a linked picture layer, if you'd rather it moved or was cached. |
| `onNotice` | Shows what went wrong your way, such as in a toast: `(notice, message) => …`. |
| `engine` | An engine of your own. |

A finished sticker is:

```ts
interface FinishedSticker {
  id: string; // from its bytes: the same picture always has the same id
  bytes: Uint8Array;
  data: string; // the same bytes as base64
  size: number;
  w: number;
  h: number;
  tops: StickerTop[]; // linked pictures to draw on top of it
  look: StickerLook; // the recipe under its layers
  labels: string[]; // what the photo shows, on Android
  words: string[]; // the words, emoji and art on it
}
```

### A UI of your own

```tsx
import { stickerEngine } from 'sticker-smith/native';
import { LookSticker, useStickerMaker } from 'sticker-smith/editor';

const { maker, state, view } = useStickerMaker({ engine: stickerEngine });

await maker.openPhoto(uri);
await maker.cut({ k: 'subject', x, y }); // tap a subject in or out, at a place in the photo's pixels
await maker.cut({ k: 'lasso', pts, how: 'keep' });
await maker.cut('undo');
maker.dispatch({ type: 'look', set: { cap: 'Hello', sh: 'circle', ol: 2 } });
maker.add({ kind: 'emoji', e: '🔥' });
const sticker = await maker.finish(canvasRef.current);
```

`state` is plain data, `view` is what to show for it (whether it can be saved, the layer picked, which hint fits). On a phone `finish` takes the view that holds the sticker; a browser draws it again and needs none. `Stage`, `LookSticker`, `LayerBox` and `Slider` are exported to reuse; those that need the editor's context say so with `useEditor`. Outside React, `new StickerMaker({ engine })` from `sticker-smith` is the same maker, with `subscribe` and `getState`.

## Cutting out and finishing

```ts
import { stickerEngine } from 'sticker-smith/native';

const photo = await stickerEngine.open(uri, 1024);
photo.first.cut; // the cut-out, a PNG's URI
const next = await photo.apply({ k: 'brush', pts: [100, 100, 180, 120], r: 24, restore: false });
const sticker = await stickerEngine.finish((next ?? photo.first).cut, {
  side: 512, pad: 22, outline: { colour: '#FFFFFF', radius: 14 }, maxBytes: 100_000,
});
photo.close();
```

On Android `finish` deletes the captures it is given, and no other file. Errors have a `code`: `empty`, `too-big`, `no-file`, `bad-image`, `memory`, `unavailable` or `failed` (`errorCode(err)` reads it).

In a browser, a picture bundled with `require` is only a number. Say how to find its URL once: `resolveArtWith((n) => Asset.fromModule(n).uri)`. Pictures given as `{ uri }` need nothing; those from another site need CORS headers.

## The engine

`sticker-smith` runs anywhere, on RGBA pixels:

```ts
import { alphaBox, colourCut, CutSession, outline, subjectsFromMask } from 'sticker-smith';

const session = new CutSession(rgba, w, h, subjectsFromMask(colourCut(rgba, w, h), w, h), 'colour');
session.apply({ k: 'wand', x: 10, y: 10 });
session.undo();
session.cutout(out); // the photo with what's cut away made clear
outline(out, w, h, 14, [255, 255, 255]);
```

- Cutting: `colourCut`, `wand`, `lasso`, `brush`, `shapeMask`, `soften`, `pieces`, `alphaBox`, `fitBox`, `outline`, and `CutSession` over them.
- Recipes: a `StickerLook` is a few fields of JSON. `cleanLook` checks one from outside; `artBox`, `cornersPath`, `captionSize` and the rest lay it out.
- Layers: `place`, `moved`, `scaled`, `strokePath`. Linked pictures on top: `cleanTops`, `topOnCanvas`, `topOnSticker`.
- Files: `imageType`, `imageSize`, `isAnimated`, `motionOf`, `motionProblem` read WebP, PNG, JPEG, GIF, TGS, WebM and MP4 from their bytes. TGS needs a gunzip function from you.
- `stickerId`, `toBase64`, `fromBase64`.

## The kit

```tsx
import { makeKit } from 'sticker-smith';

const kit = makeKit({
  inks: ['#1B1B1B', '#FFFFFF', '#D64545'],
  fonts: { bold: { family: 'MyFont-Bold' }, hand: { family: 'MyHand' } },
  maxBytes: 60_000,
});
```

It holds the colours, fonts, limits, outline widths, output side and most bytes. Devices that draw each other's recipes should share one. Load the fonts before the editor shows.

## Limits

- Still stickers only: the finished file is one WebP frame.
- The subject model on Android is a beta of Google Play services and needs a device that has them.
- Stickers must be on the screen, unscrolled, to be captured on a phone.

## License

MIT
