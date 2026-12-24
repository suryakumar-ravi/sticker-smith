import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Image, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Path, Svg } from 'react-native-svg';

import { handled, moved, scaled, strokePath, type Layer, type Stroke } from '../layers.js';
import { EMOJI_FILL, TEXT_EDGE, TEXT_PAD } from '../look.js';
import { useEditor } from './context.js';
import { Edged } from './Edged.js';
import { twoFingers } from './geometry.js';
import { LookSticker } from './LookSticker.js';
import { Icon } from './parts.js';

// The layers on the canvas: touch one to pick it (it comes to the front when
// it's let go), drag it, pinch and twist it with two fingers or by its corner
// handle, and the cross takes it off. Touch it again to change its words.
// While the sticker's drawn for the engine (`bare`), the handles go, so only
// the layers are in the picture.

/** The handles' size, and the room kept round a layer's box for them. */
const KNOB = 28;
const ROOM = 18;

/** What a layer shows, in a box `box` px across (words size themselves). */
function LayerArt({ layer, box }: { layer: Layer; box: number }): ReactNode {
  const { maker, renderLink } = useEditor();
  const { kit, artOf } = maker;
  const image = (source: number | { uri: string }) => <Image source={source} fadeDuration={0} resizeMode="contain" style={{ width: box, height: box }} />;
  switch (layer.kind) {
    case 'pic':
      return image({ uri: layer.uri });
    case 'link':
      return renderLink ? renderLink({ uri: layer.u, size: box }) : image({ uri: layer.u });
    case 'art': {
      const art = artOf(layer.art);
      return art ? image(art.source) : null;
    }
    case 'look':
      return <LookSticker look={layer.look} size={box} art={layer.look.art ? artOf(layer.look.art)?.source : null} kit={kit} bare />;
    case 'emoji':
      return (
        <View style={[styles.middle, { width: box, height: box }]}>
          <Text style={[styles.emoji, { fontSize: box * EMOJI_FILL }]} allowFontScaling={false}>
            {layer.e}
          </Text>
        </View>
      );
    case 'text':
      return (
        <View style={{ padding: box * TEXT_PAD }}>
          <Edged text={layer.text || ' '} ink={layer.cc} f={layer.f} fs={box} edge={box * TEXT_EDGE} kit={kit} />
        </View>
      );
  }
}

/**
 * One layer where it is on a canvas `side` px across, turned, with its
 * handles while it's `picked`. `still` while the pen's out: touches go
 * through it to the canvas.
 */
export function LayerBox({ layer, side, picked, bare, still, onTapPicked }: {
  layer: Layer;
  side: number;
  picked: boolean;
  bare: boolean;
  still: boolean;
  /** Touched again once it's picked, without moving: words open to be changed. */
  onTapPicked: (layer: Layer) => void;
}) {
  const { maker, strings, theme } = useEditor();
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null);
  const text = layer.kind === 'text';
  const box = layer.s * side;
  const w = text ? (measured?.w ?? 0) : box;
  const h = text ? (measured?.h ?? 0) : box;
  // Words sit in the middle of a wide box, so near the right edge they never run out of room and wrap.
  const wide = text ? side * 3 : 0;

  // The gestures, made once: what they read (the layer as it is now, and what to tell) is synced in after each render.
  const pan = useMemo(() => {
    const n = { layer: null as Layer | null, picked: false, w: 0, h: 0, side: 1, onTapPicked: (_: Layer) => {} };
    // One finger drags, by how far it went since the last move; two pinch and twist.
    const g = { dx: 0, dy: 0, two: null as ReturnType<typeof twoFingers>, moved: false, was: false };
    const change = (f: (l: Layer) => Layer) => {
      if (n.layer) maker.dispatch({ type: 'layer', id: n.layer.id, change: f });
    };
    // It comes to the front once it's let go, never under a finger, which would move its view mid-touch.
    const letGo = () => {
      if (n.layer) maker.dispatch({ type: 'front', id: n.layer.id });
    };
    const body = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // Only a touch that starts here: asked mid-move, Android grants the canvas under a layer that has the finger.
      onMoveShouldSetPanResponder: () => false,
      onPanResponderGrant: (e) => {
        g.dx = 0;
        g.dy = 0;
        g.moved = false;
        g.was = n.picked;
        g.two = twoFingers(e.nativeEvent.touches);
        if (n.layer) maker.dispatch({ type: 'pick', id: n.layer.id });
      },
      onPanResponderMove: (e, s) => {
        const ddx = s.dx - g.dx;
        const ddy = s.dy - g.dy;
        g.dx = s.dx;
        g.dy = s.dy;
        if (Math.abs(s.dx) + Math.abs(s.dy) > 4) g.moved = true;
        const was = g.two;
        g.two = twoFingers(e.nativeEvent.touches);
        const now = g.two;
        if (now) {
          g.moved = true;
          if (was?.d) change((l) => scaled(l, now.d / was.d, now.a - was.a));
          return;
        }
        change((l) => moved(l, ddx / n.side, ddy / n.side));
      },
      onPanResponderRelease: () => {
        letGo();
        if (!g.moved && g.was && n.layer) n.onTapPicked(n.layer);
      },
      onPanResponderTerminate: letGo,
      onPanResponderTerminationRequest: () => false,
    });
    // The corner handle: from where it was, out and round.
    const k: { start: Layer | null; half: { w: number; h: number } } = { start: null, half: { w: 1, h: 1 } };
    const handle = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => false,
      onPanResponderGrant: () => {
        k.start = n.layer;
        k.half = { w: n.w / 2, h: n.h / 2 };
      },
      onPanResponderMove: (_, s) => {
        const start = k.start;
        if (start) change((l) => handled(l, start, k.half, s.dx, s.dy));
      },
      onPanResponderTerminationRequest: () => false,
    });
    return { body: body.panHandlers, handle: handle.panHandlers, sync: (next: typeof n) => Object.assign(n, next) };
  }, [maker]);
  useEffect(() => {
    pan.sync({ layer, picked, w, h, side, onTapPicked });
  }, [pan, layer, picked, w, h, side, onTapPicked]);

  const label = nameOf(layer, (id) => maker.artOf(id)?.label, strings.layerNames);
  const showHandles = picked && !bare && !still;
  return (
    // Room round the box for its handles: Android only gives a touch to a view inside its parent's bounds.
    // Neither view is ever flattened away, and the frame is always there, so nothing changes under a finger.
    <View
      collapsable={false}
      pointerEvents={still ? 'none' : 'box-none'}
      style={[
        styles.box,
        {
          left: text ? layer.x * side - wide / 2 : layer.x * side - w / 2 - ROOM,
          top: layer.y * side - h / 2 - ROOM,
          width: text ? wide : box + ROOM * 2,
          height: text ? undefined : box + ROOM * 2,
          transform: [{ rotate: `${layer.r}deg` }],
        },
        text && styles.wide,
        text && !measured && styles.hidden,
      ]}
    >
      <View
        {...pan.body}
        collapsable={false}
        onLayout={text ? (e) => setMeasured({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }) : undefined}
        style={[styles.frame, showHandles && { borderColor: '#FFFFFF', boxShadow: '0 0 0 1px rgba(0,0,0,0.35)' }]}
        accessible={!bare}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityState={{ selected: picked }}
        accessibilityActions={[{ name: 'activate' }, { name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          maker.dispatch({ type: 'pick', id: layer.id });
          if (actionName !== 'activate') maker.dispatch({ type: 'layer', id: layer.id, change: (l) => scaled(l, actionName === 'increment' ? 1.15 : 1 / 1.15) });
          else if (picked) onTapPicked(layer);
        }}
      >
        <LayerArt layer={layer} box={box} />
      </View>
      {showHandles ? (
        <>
          <Pressable onPress={() => maker.dispatch({ type: 'remove', id: layer.id })} hitSlop={4} style={[styles.knob, styles.remove, { backgroundColor: theme.ink }, text && { left: (wide - w) / 2 - KNOB / 2 }]} accessibilityRole="button" accessibilityLabel={`${strings.takeOff}: ${label}`}>
            <Icon name="close" size={12} colour={theme.bg} width={3.4} />
          </Pressable>
          <View {...pan.handle} hitSlop={4} style={[styles.knob, { backgroundColor: theme.bg }, text ? [{ left: (wide + w) / 2 - KNOB / 2, top: ROOM + h - KNOB / 2 }] : styles.turn]} accessibilityLabel={strings.handle}>
            <Icon name="turn" size={13} colour={theme.ink} width={3} />
          </View>
        </>
      ) : null}
    </View>
  );
}

function nameOf(l: Layer, artName: (id: string) => string | undefined, names: { picture: string; art: string; sticker: string }): string {
  if (l.kind === 'text') return l.text;
  if (l.kind === 'emoji') return l.e;
  if (l.kind === 'art') return artName(l.art) ?? names.art;
  return l.kind === 'look' ? names.sticker : names.picture;
}

/** The pen's lines, over the layers, on a canvas `side` px across. */
export function Strokes({ strokes, live, side }: { strokes: readonly Stroke[]; live: Stroke | null; side: number }) {
  const all = live ? [...strokes, live] : strokes;
  if (!all.length) return null;
  return (
    <Svg width={side} height={side} style={StyleSheet.absoluteFill} pointerEvents="none">
      {all.map((s, i) => (
        <Path key={i} d={strokePath(s.pts, side)} stroke={s.c} strokeWidth={s.w * side} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      ))}
    </Svg>
  );
}

/**
 * Four specks, nearly clear, one in the middle of each edge: a sticker with
 * links on top is kept whole, so the engine's trim finds the whole canvas and
 * the links stay where they were put. See `pinTint`.
 */
export function Pins({ side, tint }: { side: number; tint: string }) {
  const px = StyleSheet.hairlineWidth;
  const at = [
    { left: side / 2, top: 0 },
    { left: side / 2, top: side - px },
    { left: 0, top: side / 2 },
    { left: side - px, top: side / 2 },
  ];
  return (
    <>
      {at.map((p, i) => (
        <View key={i} pointerEvents="none" style={[styles.pin, p, { width: px, height: px, backgroundColor: tint }]} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  middle: { alignItems: 'center', justifyContent: 'center' },
  emoji: { textAlign: 'center', includeFontPadding: false },
  box: { position: 'absolute', padding: ROOM },
  frame: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'transparent', margin: -1.5 },
  knob: { position: 'absolute', width: KNOB, height: KNOB, borderRadius: KNOB / 2, alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.35)' },
  remove: { left: ROOM - KNOB / 2, top: ROOM - KNOB / 2 },
  turn: { right: ROOM - KNOB / 2, bottom: ROOM - KNOB / 2 },
  wide: { alignItems: 'center' },
  pin: { position: 'absolute' },
});
