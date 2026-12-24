import { useEffect, useMemo, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { sliderAt, snapped } from './geometry.js';

const THUMB = 22;

/**
 * A slider: a thin track filled to a round thumb. Drag anywhere along it, or
 * tap a point. A screen reader hears it in percent, and moves it a tenth of
 * the way at a time.
 */
export function Slider({ value, min, max, step, onChange, label, colour, track, ring }: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  label: string;
  /** The fill and the thumb, the track, and the ring round the thumb. */
  colour: string;
  track: string;
  ring: string;
}) {
  const [width, setWidth] = useState(0);
  // Made once, so a render mid-drag loses nothing; what it reads is synced in after each render.
  const pan = useMemo(() => {
    const now = { at: (_: number) => {} };
    const { panHandlers } = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => now.at(e.nativeEvent.locationX),
      onPanResponderMove: (e) => now.at(e.nativeEvent.locationX),
    });
    return { panHandlers, sync: (at: (x: number) => void) => void (now.at = at) };
  }, []);
  useEffect(() => pan.sync((x) => onChange(sliderAt(x, width, THUMB, min, max, step))), [pan, width, min, max, step, onChange]);
  const share = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));
  const left = share * Math.max(0, width - THUMB);
  const nudge = Math.max(step, (max - min) / 10);
  return (
    <View
      style={styles.root}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      {...pan.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(snapped(value + (e.nativeEvent.actionName === 'increment' ? nudge : -nudge), min, max, step))}
    >
      <View pointerEvents="none" style={[styles.track, { backgroundColor: track }]}>
        <View style={[styles.fill, { width: left + THUMB / 2, backgroundColor: colour }]} />
      </View>
      <View pointerEvents="none" style={[styles.thumb, { left, backgroundColor: colour, borderColor: ring }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minWidth: 0, height: 32, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, marginHorizontal: THUMB / 2 - 2, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  thumb: { position: 'absolute', top: (32 - THUMB) / 2, width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 3 },
});
