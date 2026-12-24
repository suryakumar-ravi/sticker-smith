import { StyleSheet, Text, View, type TextStyle } from 'react-native';

import { fade } from '../colour.js';
import type { Kit } from '../kit.js';
import { edgeOf, lineHeightOf, type LookFont } from '../look.js';

/** The eight ways round. */
export const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.71, 0.71],
  [-0.71, 0.71],
  [0.71, -0.71],
  [-0.71, -0.71],
] as const;

/** A sticker's words' style, `fs` px, with `tracking` as a share of it. */
export function textStyle(kit: Kit, f: LookFont | undefined, fs: number, tracking: number): TextStyle {
  const hand = f === 'hand';
  const { family, weight, italic } = kit.fonts[hand ? 'hand' : 'bold'];
  return {
    fontFamily: family,
    fontWeight: weight,
    fontStyle: italic ? 'italic' : undefined,
    fontSize: fs,
    lineHeight: fs * lineHeightOf(f),
    letterSpacing: hand ? 0 : tracking * fs,
    textAlign: 'center',
  };
}

/** Words with an edge round them, `edge` px wide, and a soft shadow: copies of them, stacked. */
export function Edged({ text, ink, f, fs, edge, kit }: { text: string; ink: string; f: LookFont | undefined; fs: number; edge: number; kit: Kit }) {
  const font = textStyle(kit, f, fs, -0.01);
  const copy = (key: string | number, color: string, dx: number, dy: number) => (
    <Text key={key} allowFontScaling={false} aria-hidden style={[font, styles.copy, { color, transform: [{ translateX: dx }, { translateY: dy }] }]} textBreakStrategy="balanced">
      {text}
    </Text>
  );
  return (
    <View>
      {copy('shadow', fade(kit.dark, 0.3), edge * 1.3, edge * 1.1)}
      {DIRS.map(([dx, dy], i) => copy(i, edgeOf(ink, kit), dx * edge, dy * edge))}
      <Text allowFontScaling={false} style={[font, { color: ink }]} textBreakStrategy="balanced">
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ copy: { position: 'absolute', left: 0, right: 0, top: 0 } });
