import { useEffect, useId, useMemo, useState, type RefObject } from 'react';
import { ActivityIndicator, Animated, Easing, Image, PanResponder, StyleSheet, Text, View } from 'react-native';
import { Defs, Pattern, Rect, Svg } from 'react-native-svg';

import { isLinked, type Layer } from '../layers.js';
import type { MakerState, MakerView } from '../state.js';
import { useEditor } from './context.js';
import { CutStage } from './CutStage.js';
import { twoFingers } from './geometry.js';
import { LayerBox, Pins, Strokes } from './LayerBox.js';
import { LookSticker } from './LookSticker.js';
import { Icon } from './parts.js';
import { useOrigin } from './useOrigin.js';

/** The canvas: the sticker, its layers and the pen's lines, or the photo while it's cut. `captured` is the part that's made into a picture. */
export function Stage({ state, view, captured }: { state: MakerState; view: MakerView; captured: RefObject<View | null> }) {
  const { maker, theme, strings } = useEditor();
  const { side, size } = maker.stage;
  const { look, photo, layers, strokes, line, picked, bare, pins, busy, opening, tab, cut } = state;
  const drawing = tab === 'draw';
  const { ref, measure, at } = useOrigin();

  // Touching the canvas off the layers lets go of the one picked, and moves or zooms the art. With the pen out, it draws.
  const pan = useMemo(() => {
    const n = { drawing: false, side: 1, still: false };
    const g = { dx: 0, dy: 0, two: null as ReturnType<typeof twoFingers> };
    const { panHandlers } = PanResponder.create({
      onStartShouldSetPanResponder: () => !n.still,
      // Only touches that start on the canvas, never one a layer has: on Android, asking mid-move takes it from the layer.
      onMoveShouldSetPanResponder: () => false,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        measure();
        g.dx = 0;
        g.dy = 0;
        g.two = twoFingers(e.nativeEvent.touches);
        maker.dispatch({ type: 'pick', id: null });
        if (!n.drawing) return;
        const p = at(e);
        maker.dispatch({ type: 'penDown', x: p.x / n.side, y: p.y / n.side });
      },
      onPanResponderMove: (e, s) => {
        if (n.drawing) {
          if (e.nativeEvent.touches.length > 1) return;
          const p = at(e);
          maker.dispatch({ type: 'penMove', x: p.x / n.side, y: p.y / n.side });
          return;
        }
        // By how far the finger went since the last move, so nothing has to read the recipe mid-drag.
        const dx = s.dx - g.dx;
        const dy = s.dy - g.dy;
        g.dx = s.dx;
        g.dy = s.dy;
        const was = g.two;
        g.two = twoFingers(e.nativeEvent.touches);
        if (!g.two) maker.dispatch({ type: 'pan', dx: dx / n.side, dy: dy / n.side });
        else if (was?.d) maker.dispatch({ type: 'zoom', by: g.two.d / was.d });
      },
      // A line cut short by the phone is kept as far as it got.
      onPanResponderRelease: () => maker.dispatch({ type: 'penUp' }),
      onPanResponderTerminate: () => maker.dispatch({ type: 'penUp' }),
    });
    return { panHandlers, sync: (next: typeof n) => Object.assign(n, next) };
  }, [maker, measure, at]);
  useEffect(() => {
    pan.sync({ drawing, side, still: bare });
  }, [pan, drawing, side, bare]);

  const tapPicked = (l: Layer) => {
    if (l.kind === 'text') maker.dispatch({ type: 'tab', tab: 'text' });
  };
  const box = (l: Layer) => <LayerBox key={l.id} layer={l} side={side} picked={picked === l.id} bare={bare} still={drawing || bare} onTapPicked={tapPicked} />;
  const square = { width: side, height: side };
  const cutting = tab === 'cut' && cut && !bare;

  return (
    <View ref={ref} onLayout={measure} style={[styles.stage, square, { borderColor: theme.line }]} {...(cutting ? {} : pan.panHandlers)}>
      {bare ? null : <Checks a={theme.sunk} b={theme.surface} side={side} />}
      {busy === 'opening' && opening ? (
        <Finding uri={opening} side={side} />
      ) : (
        <>
          <View ref={captured} collapsable={false} style={[styles.capture, square]} pointerEvents="box-none">
            {view.base ? (
              <LookSticker look={look} size={size} photo={photo} art={look.art ? maker.artOf(look.art)?.source : null} bare={bare} kit={maker.kit} />
            ) : !view.any ? (
              <View style={styles.empty}>
                <Icon name="sticker" size={34} colour={theme.muted} width={2} />
                <Text style={[styles.emptyText, theme.fonts.body, { color: theme.muted }]}>{strings.empty}</Text>
              </View>
            ) : null}
            {/* Baked into the picture: the layers, then the pen's lines over them. */}
            <View style={[styles.layers, square]} pointerEvents="box-none">
              {layers.filter((l) => !isLinked(l)).map(box)}
            </View>
            <Strokes strokes={strokes} live={line} side={side} />
            {pins ? <Pins side={side} tint={pins} /> : null}
          </View>
          {/* Links go over the picture, never in it. */}
          <View style={[styles.capture, square]} pointerEvents="box-none">
            <View style={[styles.layers, square]} pointerEvents="box-none">
              {layers.filter(isLinked).map(box)}
            </View>
          </View>
          {/* Over the sticker, not in its place: it stays drawn, so it can be captured as soon as it's saved. */}
          {cutting ? (
            <View style={[styles.cutting, square, { backgroundColor: theme.surface }]}>
              <Checks a={theme.sunk} b={theme.surface} side={side} />
              <CutStage cut={cut} state={state} side={side} />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

/** What's clear, shown as squares in two shades. */
function Checks({ a, b, side }: { a: string; b: string; side: number }) {
  const id = `ss${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg width={side} height={side} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id={id} width={24} height={24} patternUnits="userSpaceOnUse">
          <Rect width={24} height={24} fill={b} />
          <Rect x={12} width={12} height={12} fill={a} />
          <Rect y={12} width={12} height={12} fill={a} />
        </Pattern>
      </Defs>
      <Rect width={side} height={side} fill={`url(#${id})`} />
    </Svg>
  );
}

/** The photo while its subject is looked for: a light sweeping down it. */
function Finding({ uri, side }: { uri: string; side: number }) {
  const { theme, strings } = useEditor();
  const [sweep] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [sweep]);
  return (
    <View style={[styles.finding, { width: side, height: side }]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
      <Animated.View pointerEvents="none" style={[styles.sweep, { width: side, transform: [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [-60, side] }) }] }]} />
      <View style={[styles.findingNote, { backgroundColor: theme.accent }]}>
        <ActivityIndicator color={theme.onAccent} size="small" />
        <Text style={[styles.findingText, theme.fonts.strong, { color: theme.onAccent }]}>{strings.finding}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { borderRadius: 32, overflow: 'hidden', borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  // Over the border, so the picture is the whole canvas.
  capture: { position: 'absolute', left: -1, top: -1, alignItems: 'center', justifyContent: 'center' },
  layers: { position: 'absolute', left: 0, top: 0 },
  cutting: { position: 'absolute', left: -1, top: -1 },
  empty: { alignItems: 'center', gap: 10, paddingHorizontal: 40 },
  emptyText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  finding: { alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  sweep: { position: 'absolute', left: 0, top: 0, height: 60, backgroundColor: 'rgba(255,255,255,0.35)' },
  findingNote: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16, paddingHorizontal: 14, height: 36, borderRadius: 18 },
  findingText: { fontSize: 14 },
});
