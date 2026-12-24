import { useId, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Svg, ClipPath, Defs, G, Image as SvgImage, Path } from 'react-native-svg';

import { fade } from '../colour.js';
import type { ArtSource } from '../engine.js';
import { DEFAULT_KIT, type Kit } from '../kit.js';
import {
  artBox, artPlace, BADGE_MAX, badgeOf, badgeSize, captionEdge, captionOf, captionSize, cornersOf, cornersPath, fitKept, inkOf, needsPath, outlineWidth,
  shapeOf, unit, type LookShape, type Photo, type StickerLook,
} from '../look.js';
import { DIRS, Edged, textStyle } from './Edged.js';

// A sticker drawn from its recipe: the picture in its box (free, with an
// outline round its own edges, or framed in a shape with a ring), the caption
// with an edge round its words, or words alone on a badge, the whole thing
// tilted, with a soft shadow under it. Phones draw the outline by stacking
// tinted copies; browsers tint a copy's whole box, so there it's a CSS
// drop-shadow. `bare` leaves the outline and shadow off, for the engine,
// which draws the outline round the finished sticker.

const WEB = Platform.OS === 'web';
/** How dark the soft shadow is. */
const SHADOW = 0.24;

export function LookSticker({ look, size, art = null, photo = null, bare = false, kit = DEFAULT_KIT }: {
  look: StickerLook;
  size: number;
  /** The picture `look.art` names. */
  art?: ArtSource | null;
  /** A photo, which the recipe doesn't name, in place of art. */
  photo?: Photo | null;
  bare?: boolean;
  kit?: Kit;
}) {
  const hasArt = !!photo || !!art;
  const cap = captionOf(look);
  return (
    <View style={{ width: size, height: size, transform: [{ rotate: `${look.r ?? 0}deg` }] }} pointerEvents="none">
      {hasArt ? <ArtLayer look={look} size={size} source={photo ? null : art} photo={photo} bare={bare} kit={kit} /> : null}
      {hasArt && cap ? <Caption look={look} size={size} text={cap} kit={kit} /> : null}
      {!hasArt ? <Badge look={look} size={size} text={cap} bare={bare} kit={kit} /> : null}
    </View>
  );
}

function ArtLayer({ look, size, source, photo, bare, kit }: {
  look: StickerLook;
  size: number;
  source: ArtSource | null;
  photo: Photo | null;
  bare: boolean;
  kit: Kit;
}) {
  const box = artBox(look, size);
  const place = artPlace(look);
  const sh = shapeOf(look);
  const k = unit(size);
  const ow = bare ? 0 : outlineWidth(look, size);
  // The art's rect in its box, zoomed and moved.
  const rect = { left: place.left * box.side, top: place.top * box.side, width: place.side * box.side, height: place.side * box.side };

  if (sh === 'free') {
    const free = photo
      ? (() => {
          const f = fitKept(photo, rect.width);
          return { source: { uri: photo.cut }, style: { left: rect.left + f.left, top: rect.top + f.top, width: f.width, height: f.height }, mode: 'stretch' as const };
        })()
      : source
        ? { source, style: rect, mode: 'contain' as const }
        : null;
    if (!free) return null;
    const one = (key: string | number, extra: object) => (
      <Image key={key} fadeDuration={0} source={free.source} resizeMode={free.mode} style={[styles.abs, free.style, extra]} />
    );
    return (
      <View style={[styles.abs, { left: box.left, top: box.top, width: box.side, height: box.side }, WEB && !bare && { filter: webOutline(ow, k, kit) }]}>
        {!WEB && !bare ? one('shadow', { tintColor: kit.dark, opacity: SHADOW, transform: [{ translateY: 4 * k }] }) : null}
        {!WEB && ow > 0 ? DIRS.map(([dx, dy], i) => one(i, { tintColor: kit.outline, transform: [{ translateX: dx * ow }, { translateY: dy * ow }] })) : null}
        {one('art', {})}
      </View>
    );
  }

  const framed: ArtSource | null = photo ? { uri: photo.photo } : source;
  if (!framed) return null;
  if (needsPath(sh, box.side, box.side)) {
    return (
      <View style={[styles.abs, { left: box.left, top: box.top, width: box.side, height: box.side }]}>
        <PathFrame sh={sh} w={box.side} h={box.side} size={size} ow={ow} shadow={!bare} fill={kit.paper} kit={kit} image={{ source: framed, rect }} />
      </View>
    );
  }
  const r = cornersOf(sh, box.side, box.side, size, false)[0].rx;
  return (
    <View
      style={[
        styles.abs,
        { left: box.left, top: box.top, width: box.side, height: box.side, borderRadius: r, overflow: 'hidden', backgroundColor: kit.paper },
        !bare && { boxShadow: ringShadow(ow, k, kit) },
      ]}
    >
      <Image fadeDuration={0} source={framed} resizeMode="cover" style={[styles.abs, rect]} />
    </View>
  );
}

/** The caption over art: in the middle, at the top or the bottom. */
function Caption({ look, size, text, kit }: { look: StickerLook; size: number; text: string; kit: Kit }) {
  return (
    <View style={[styles.caption, { paddingHorizontal: 6 * unit(size) }, look.cp === 'top' ? { top: size * 0.03 } : { bottom: size * 0.03 }]}>
      <Edged text={text} ink={inkOf(look, kit)} f={look.f} fs={captionSize(text, size)} edge={captionEdge(size)} kit={kit} />
    </View>
  );
}

/** Words alone, on a badge in the middle: a pill, a circle, a square or a shape's path. */
function Badge({ look, size, text, bare, kit }: { look: StickerLook; size: number; text: string; bare: boolean; kit: Kit }) {
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null);
  const k = unit(size);
  const sh = shapeOf(look);
  const shown = text || 'Aa';
  const fs = badgeSize(shown, size);
  const ow = bare ? 0 : outlineWidth(look, size);
  const bg = badgeOf(look, kit);
  const circle = sh === 'circle';
  const box = circle
    ? { width: 128 * k, height: 128 * k, padding: 12 * k }
    : { maxWidth: BADGE_MAX * k, minWidth: 64 * k, paddingTop: 12 * k, paddingHorizontal: 18 * k, paddingBottom: 14 * k };
  const path = measured ? needsPath(sh, measured.w, measured.h) : sh === 'blob' || sh === 'soft';
  const r = measured && !path ? cornersOf(sh, measured.w, measured.h, size, true)[0].rx : 0;
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!measured || Math.abs(measured.w - width) > 0.5 || Math.abs(measured.h - height) > 0.5) setMeasured({ w: width, h: height });
  };
  return (
    <View style={[StyleSheet.absoluteFill, styles.center]}>
      <View
        onLayout={onLayout}
        style={[
          styles.center,
          box,
          { opacity: text ? 1 : 0.45 },
          !path && { backgroundColor: bg, borderRadius: r, boxShadow: bare ? undefined : ringShadow(ow, k, kit) },
        ]}
      >
        {path && measured ? (
          <View style={StyleSheet.absoluteFill}>
            <PathFrame sh={sh} w={measured.w} h={measured.h} size={size} ow={ow} shadow={!bare} fill={bg} kit={kit} badge />
          </View>
        ) : null}
        <Text allowFontScaling={false} style={[textStyle(kit, look.f, fs, -0.015), { color: inkOf(look, kit) }]} textBreakStrategy="balanced">
          {shown}
        </Text>
      </View>
    </View>
  );
}

/**
 * A shape whose corners aren't circles, drawn as a path: its shadow, its
 * ring (a stroke twice as wide, under the fill), and the fill, with a
 * photo or art clipped to it when there is one.
 */
function PathFrame({ sh, w, h, size, ow, shadow, fill, kit, image, badge = false }: {
  sh: LookShape;
  w: number;
  h: number;
  size: number;
  ow: number;
  shadow: boolean;
  fill: string;
  kit: Kit;
  image?: { source: ArtSource; rect: { left: number; top: number; width: number; height: number } };
  badge?: boolean;
}) {
  const clip = `ss${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const d = cornersPath(w, h, cornersOf(sh, w, h, size, badge));
  const k = unit(size);
  const pad = ow + 6 * k;
  return (
    <Svg width={w + pad * 2} height={h + pad * 2} style={{ position: 'absolute', left: -pad, top: -pad }}>
      <Defs>
        <ClipPath id={clip}>
          <Path d={d} />
        </ClipPath>
      </Defs>
      <G transform={`translate(${pad} ${pad})`}>
        {shadow ? (
          <G transform={`translate(0 ${4 * k})`}>
            <Path d={d} fill={fade(kit.dark, SHADOW)} stroke={ow > 0 ? fade(kit.dark, SHADOW) : undefined} strokeWidth={ow * 2} />
          </G>
        ) : null}
        {ow > 0 ? <Path d={d} fill={kit.outline} stroke={kit.outline} strokeWidth={ow * 2} strokeLinejoin="round" /> : null}
        <Path d={d} fill={fill} />
        {image ? (
          <SvgImage
            href={image.source}
            x={image.rect.left}
            y={image.rect.top}
            width={image.rect.width}
            height={image.rect.height}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${clip})`}
          />
        ) : null}
      </G>
    </Svg>
  );
}

/** A shape's ring and its shadow, as one box shadow. */
const ringShadow = (ow: number, k: number, kit: Kit): string =>
  `${ow > 0 ? `0 0 0 ${ow}px ${kit.outline}, ` : ''}0 ${4 * k}px ${3 * k}px ${fade(kit.dark, SHADOW)}`;

/** The browser's outline round free art: four hard drop-shadows, then the soft one. */
function webOutline(ow: number, k: number, kit: Kit): string {
  const edge = ow > 0 ? [`${ow}px 0`, `-${ow}px 0`, `0 ${ow}px`, `0 -${ow}px`].map((o) => `drop-shadow(${o} 0 ${kit.outline})`) : [];
  return [...edge, `drop-shadow(0 ${4 * k}px ${3 * k}px ${fade(kit.dark, SHADOW)})`].join(' ');
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  caption: { position: 'absolute', left: 0, right: 0 },
});
