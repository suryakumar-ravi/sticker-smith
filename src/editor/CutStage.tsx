import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, PanResponder, StyleSheet, View } from 'react-native';
import { Path, Rect, Svg } from 'react-native-svg';

import type { Cut } from '../engine.js';
import { strokePath } from '../layers.js';
import type { CutTool, MakerState } from '../state.js';
import { useEditor } from './context.js';
import { fitted, onPhoto, withPair } from './geometry.js';
import { useOrigin } from './useOrigin.js';

/** Points nearer than this, in px on the canvas, add nothing to a line. */
const GAP = 2;
const drags = (tool: CutTool) => tool === 'lasso' || tool === 'erase' || tool === 'restore';

/** The photo while it's cut, `side` px across: what's cut away is faint, and a finger taps, lassos or rubs. */
export function CutStage({ cut, state, side }: { cut: Cut; state: MakerState; side: number }) {
  const { maker, theme } = useEditor();
  const { tool, brush, busy } = state;
  const { ref, measure, at } = useOrigin();
  // The line drawn so far, in px on the canvas.
  const [line, setLine] = useState<readonly number[]>([]);
  const f = fitted(cut.w, cut.h, side);

  const pan = useMemo(() => {
    const n = { tool: 'subject' as CutTool, brush: 0, w: 1, h: 1, side: 1, busy: false };
    let pts: readonly number[] = [];
    let live = false;
    const show = (next: readonly number[]) => {
      pts = next;
      setLine(next);
    };
    const { panHandlers } = PanResponder.create({
      onStartShouldSetPanResponder: () => !n.busy,
      onMoveShouldSetPanResponder: () => false,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        measure();
        live = true;
        const p = at(e);
        show([p.x, p.y]);
      },
      onPanResponderMove: (e) => {
        if (!live || !drags(n.tool) || e.nativeEvent.touches.length > 1) return;
        const p = at(e);
        const next = withPair(pts, p.x, p.y, GAP);
        if (next !== pts) show(next);
      },
      onPanResponderRelease: () => {
        if (!live) return;
        live = false;
        const on: number[] = [];
        for (let i = 0; i + 1 < pts.length; i += 2) {
          const p = onPhoto(pts[i], pts[i + 1], n.w, n.h, n.side);
          on.push(p.x, p.y);
        }
        const [x, y] = on;
        const done =
          n.tool === 'subject' || n.tool === 'wand' ? maker.cut({ k: n.tool, x, y })
          : n.tool === 'lasso' ? maker.cut({ k: 'lasso', pts: on, how: 'keep' })
          : maker.cut({ k: 'brush', pts: on, r: n.brush * Math.max(n.w, n.h), restore: n.tool === 'restore' });
        // The line stays until the photo has changed under it.
        void done.then(() => show([]));
      },
      onPanResponderTerminate: () => {
        live = false;
        show([]);
      },
    });
    return { panHandlers, sync: (next: typeof n) => Object.assign(n, next) };
  }, [maker, measure, at]);
  useEffect(() => {
    pan.sync({ tool, brush, w: cut.w, h: cut.h, side, busy: busy !== null });
  }, [pan, tool, brush, cut.w, cut.h, side, busy]);

  const at0 = { left: f.left, top: f.top, width: f.width, height: f.height };
  const d = drags(tool) ? strokePath(line, 1) : '';
  return (
    <View ref={ref} onLayout={measure} collapsable={false} style={[styles.stage, { width: side, height: side }]} {...pan.panHandlers}>
      <Image source={{ uri: cut.photo }} style={[styles.abs, at0, styles.faint]} resizeMode="stretch" />
      <Image source={{ uri: cut.cut }} style={[styles.abs, at0]} resizeMode="stretch" fadeDuration={0} />
      <Svg width={side} height={side} style={StyleSheet.absoluteFill} pointerEvents="none">
        {tool === 'subject'
          ? cut.subjects.map((b, i) => (
              <Rect key={i} x={f.left + b.x * f.scale} y={f.top + b.y * f.scale} width={b.w * f.scale} height={b.h * f.scale} rx={8} fill="none" stroke={theme.accent} strokeWidth={2} strokeDasharray={cut.keep[i] ? undefined : '5 5'} />
            ))
          : null}
        {d ? (
          tool === 'lasso' ? (
            <Path d={`${d}Z`} fill={theme.accent} fillOpacity={0.15} stroke={theme.accent} strokeWidth={2.5} strokeDasharray="6 5" strokeLinejoin="round" />
          ) : (
            <Path d={d} fill="none" stroke={tool === 'erase' ? '#E5484D' : '#30A46C'} strokeOpacity={0.55} strokeWidth={Math.max(2, brush * Math.max(cut.w, cut.h) * f.scale * 2)} strokeLinecap="round" strokeLinejoin="round" />
          )
        ) : null}
      </Svg>
      {busy === 'cutting' ? <ActivityIndicator color={theme.accent} style={styles.busy} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { position: 'absolute', left: 0, top: 0 },
  abs: { position: 'absolute' },
  faint: { opacity: 0.25 },
  busy: { position: 'absolute', right: 12, top: 12 },
});
