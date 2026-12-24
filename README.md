# sticker-smith

[![npm](https://img.shields.io/npm/v/sticker-smith)](https://www.npmjs.com/package/sticker-smith) [![MIT](https://img.shields.io/npm/l/sticker-smith)](LICENSE)

**A sticker maker for React Native, Expo and the web.** Pick a photo, remove the background, add an outline, a caption, emoji, pictures and drawing, and get a finished transparent WebP: the kind of sticker maker chat apps have, ready to drop into yours.

![Making a sticker on Android: cutting a dog out with the lasso, adding a caption, adding an emoji, and the finished sticker with its white outline](https://raw.githubusercontent.com/suryakumar-ravi/sticker-smith/main/docs/editor.png)

```tsx
<StickerMaker photo={uri} onDone={(sticker) => save(sticker.id, sticker.bytes)} onCancel={close} />
```

- **Background removal on the device.** No server, no API key, no cost per photo. Photos never leave the device.
- **Fix the cut by hand.** Lasso, eraser, restore brush, magic wand and shapes, all with undo and redo.
- **Die-cut outlines, captions, emoji, your own art and freehand drawing**, on layers people drag, pinch and twist.
- **A small, finished file.** A 512 × 512 WebP of at most 100 kB, with an id made from its bytes.
- **Three ways in.** Use the whole editor as one component, build your own UI on a headless maker, or use only the pixel engine.

## Contents

[Features](#features-and-what-each-one-does-for-you) · [Good for](#good-for) · [What it runs on](#what-it-runs-on) · [Install](#install) · [The editor](#the-editor) · [A UI of your own](#a-ui-of-your-own) · [Cutting out and finishing](#cutting-out-and-finishing) · [The engine](#the-engine) · [The kit](#the-kit) · [Questions](#questions) · [Limits](#limits)

## Features, and what each one does for you

### Cutting the subject out

- **Automatic background removal.** On Android, Google Play services' on-device model finds the people, animals and things in a photo. In browsers, and until the model has arrived, the photo is cut by colour. *Someone picks a photo and has a sticker to work on, with no upload, no waiting on a server, and no bill for you.*
- **Tap to choose.** With several subjects in the photo, tap one to leave it out or put it back. *A group photo becomes a sticker of one person in a few taps.*
- **Lasso, eraser, restore brush and magic wand.** Draw round what to keep, rub out what's left, paint back what was lost, or tap a colour to clear it. *No automatic cut is right every time. People can fix it where they are instead of giving up.*
- **Ready shapes.** Whole photo, circle, square, heart or star. *A good sticker even from a photo with no clear subject.*
- **Undo and redo on every step.** *People try things when nothing can be spoiled.*

### Making it look like a sticker

- **Die-cut outline.** None, thin or thick, following the exact shape of everything on the sticker, words and emoji included. *It stands out on light and dark chats alike.*
- **Frames.** Free, circle, soft, blob or square. *One tap gives a set of stickers the same look.*
- **Captions and words on top.** Bold or handwritten, in your colours, above or below. *Reactions and jokes, the stickers people send most, need words.*
- **Emoji, pictures and your own art.** Each is a layer to drag, pinch and twist. *Your brand, characters or props can be part of every sticker.*
- **Freehand drawing.** Three widths, eight colours, undo and redo. *A moustache is always one line away.*
- **Tilt, zoom and place.** *The subject fills the sticker instead of floating in it.*

### A file that's ready to send

- **Transparent 512 × 512 WebP, 100 kB at most.** The quality steps down until the file fits, and both limits are yours to change. *Quick to send on slow connections, and cheap to store.*
- **An id made from the picture.** The same bytes always give the same id. *Send and store each sticker once, and spot duplicates, without a server handing out ids.*
- **What's on it, as words.** The caption, emoji and art come back with the sticker, and on Android what the photo shows. *Sticker search works from the first day.*
- **A recipe as well as a picture.** The look is a few fields of JSON. *Keep it, and start the next sticker with the same look.*

### Fitting your app

- **Your colours, fonts and words.** Light and dark themes come with it, and every text can be replaced. *It looks like part of your app, in any language.*
- **Your pickers.** Pass your own gallery, camera, emoji picker and art. *No second photo library, and no permissions you didn't ask for.*
- **Pick the tabs.** Show only the tools you want, in your order. *A quick "photo to sticker" flow or a full studio, from one component.*
- **Asks before losing work.** Closing with something unsaved shows a question. *No lost stickers from a stray tap.*
- **Labels for screen readers.** *People who can't see the buttons can still find them.*

### Built to be relied on

- **Three layers.** The editor sits on a headless maker, which sits on a plain TypeScript engine. *Start with the component. If you outgrow its look, keep the logic and draw your own.*
- **The engine has no dependencies** and runs in Node, browsers and React Native. *Cut, outline or check sticker files on a server or in tests with the same code.*
- **One set of rules for the phone and the web.** The brush, lasso, wand, shapes and outline follow the same steps in Kotlin and TypeScript. *The tools behave alike wherever people make stickers.*
- **Safe with other people's files.** File types are read from their bytes, not their names, and `cleanLook` and `cleanTops` check recipes that come from outside. *You can accept stickers from other users with less to worry about.*
- **Errors with codes**, such as `no-file`, `bad-image` and `too-big`. *You can show the right message rather than "something went wrong".*
- **Tested.** Over 140 automatic tests, and the editor tried by touch on an Android 15 emulator and in a browser.

## Good for

Chat and messaging apps, dating and community apps, photo editors, reaction and meme makers, greeting cards, pet and family albums, children's apps, and shops that need a product cut out of its photo.

## What's in it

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
| `active` | `false` while another screen is over the editor, so Android's back button goes there. With React Navigation or Expo Router: `active={useIsFocused()}`. |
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

## Questions

**`stickerEngine.available()` is `false`.** The native module isn't in this build. Expo Go can't load it: make a development build with `npx expo run:android`, and build again after installing.

**The first cut-out keeps too much background.** The subject model is still downloading, so the photo was cut by colour. `await stickerEngine.prepare()` says `ready`, `downloading` or `unavailable`; call it early, or have the model fetched with the app as shown under [Install](#install).

**Can I use only the background removal?** Yes: `stickerEngine.open(uri, 1024)` gives the cut-out as a PNG's URI. See [Cutting out and finishing](#cutting-out-and-finishing).

**Can I use my own segmentation model?** Yes. Pass an `engine` with the same few methods as `stickerEngine`, or give a mask to `subjectsFromMask`.

## Limits

- Still stickers only: the finished file is one WebP frame.
- The subject model on Android is a beta of Google Play services and needs a device that has them.
- Stickers must be on the screen, unscrolled, to be captured on a phone.

## License

MIT
