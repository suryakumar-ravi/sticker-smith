import { useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Path, Svg } from 'react-native-svg';

import type { NewLayer } from '../layers.js';
import { badgeOf, captionOf, cornersOf, cornersPath, inkOf, LOOK_SHAPES, outlineOf, TILT_MAX, ZOOM_MAX, ZOOM_MIN, type LookShape, type StickerLook } from '../look.js';
import { CUT_MODES } from '../session.js';
import { BRUSH_MAX, BRUSH_MIN, CUT_TOOLS, type MakerState, type MakerView } from '../state.js';
import { useEditor } from './context.js';
import { textStyle } from './Edged.js';
import { Choice, Choices, Icon, Label, Note, Range, Row, Swatches } from './parts.js';

// The editor's panels, one for each tab.

interface PanelProps {
  state: MakerState;
  view: MakerView;
}

const useSet = () => {
  const { maker } = useEditor();
  return (set: Partial<StickerLook>) => maker.dispatch({ type: 'look', set });
};

/** Art to choose from, five to a row. */
function ArtGrid({ chosen, onChoose }: { chosen?: string; onChoose: (id: string) => void }) {
  const { maker, theme: t, strings } = useEditor();
  if (!maker.art.length) return null;
  return (
    <>
      <Label>{strings.art}</Label>
      <View style={styles.grid}>
        {maker.art.map((a) => (
          <View key={a.id} style={styles.cell}>
            <Pressable
              onPress={() => onChoose(a.id)}
              style={[styles.art, { backgroundColor: t.sunk, borderColor: chosen === a.id ? t.ink : 'transparent' }]}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              accessibilityState={{ selected: chosen === a.id }}
            >
              <Image source={a.source} style={styles.artImage} resizeMode="contain" />
            </Pressable>
          </View>
        ))}
      </View>
    </>
  );
}

export function StartPanel({ state, view, onGallery, onCamera }: PanelProps & { onGallery?: () => void; onCamera?: () => void }) {
  const { maker, strings } = useEditor();
  const set = useSet();
  const busy = state.busy !== null;
  return (
    <>
      <Choices>
        {onGallery ? <Choice label={strings.gallery} icon="photo" onPress={onGallery} disabled={busy} /> : null}
        {onCamera ? <Choice label={strings.camera} icon="camera" onPress={onCamera} disabled={busy} /> : null}
        <Choice label={strings.textOnly} disabled={busy} onPress={() => maker.dispatch({ type: 'words', text: strings.firstWords })} />
      </Choices>
      {!view.words ? (
        <Row label={strings.zoom}>
          <Range value={state.look.z ?? 1} min={ZOOM_MIN} max={ZOOM_MAX} step={0.01} onChange={(z) => set({ z })} label={strings.zoom} />
        </Row>
      ) : null}
      <ArtGrid chosen={state.look.art} onChoose={(id) => (busy ? undefined : maker.dispatch({ type: 'art', id }))} />
    </>
  );
}

export function CutPanel({ state }: PanelProps) {
  const { maker, strings } = useEditor();
  const { cut, tool, brush, busy } = state;
  if (!cut) return null;
  const waiting = busy !== null;
  const modes = cut.subjects.length ? CUT_MODES : CUT_MODES.filter((m) => m !== 'auto');
  return (
    <>
      <Choices>
        {CUT_TOOLS.filter((t) => t !== 'subject' || cut.subjects.length).map((t) => (
          <Choice key={t} label={strings.cutTools[t]} on={tool === t} onPress={() => maker.dispatch({ type: 'tool', tool: t })} />
        ))}
      </Choices>
      <Note>{strings.cutNotes[tool]}</Note>
      {tool === 'erase' || tool === 'restore' ? (
        <Row label={strings.brush}>
          <Range value={brush} min={BRUSH_MIN} max={BRUSH_MAX} step={0.001} onChange={(b) => maker.dispatch({ type: 'brush', brush: b })} label={strings.brush} />
        </Row>
      ) : null}
      <Choices>
        <Choice label={strings.undo} icon="undo" disabled={waiting || !cut.canUndo} onPress={() => void maker.cut('undo')} />
        <Choice label={strings.redo} icon="redo" disabled={waiting || !cut.canRedo} onPress={() => void maker.cut('redo')} />
      </Choices>
      <Choices>
        {modes.map((m) => (
          <Choice key={m} label={strings.cutModes[m]} on={cut.mode === m} disabled={waiting} onPress={() => void maker.cut({ k: 'mode', mode: m })} />
        ))}
      </Choices>
    </>
  );
}

export function ShapePanel({ state, view }: PanelProps) {
  const { strings } = useEditor();
  const set = useSet();
  const { look, photo, cut } = state;
  const notes = strings.shapeNotes;
  return (
    <>
      <View style={styles.shapes}>
        {LOOK_SHAPES.map((sh) => (
          <ShapeChoice key={sh} sh={sh} label={view.words && sh === 'free' ? strings.pill : strings.shapes[sh]} words={view.words} on={(look.sh ?? 'free') === sh} onPress={() => set({ sh })} />
        ))}
      </View>
      <Note>{view.words ? notes.words : !photo ? notes.art : cut ? notes.photo : notes.picture}</Note>
    </>
  );
}

/** A shape to choose: its tile, with the shape drawn small (a dashed square for free art, a pill for words). */
function ShapeChoice({ sh, label, words, on, onPress }: { sh: LookShape; label: string; words: boolean; on: boolean; onPress: () => void }) {
  const { theme: t } = useEditor();
  const outline = sh === 'free' && !words;
  const [w, h] = sh === 'free' && words ? [40, 22] : [30, 30];
  const corners = outline ? cornersOf('square', w, h, 90, false) : cornersOf(sh, w, h, 70, false);
  const colour = on ? t.onAccent : t.ink;
  return (
    <Pressable onPress={onPress} style={styles.shape} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }}>
      <View style={[styles.shapeTile, { backgroundColor: on ? t.accent : t.sunk }]}>
        <Svg width={w} height={h} viewBox={`-2 -2 ${w + 4} ${h + 4}`}>
          <Path d={cornersPath(w, h, corners)} fill={outline ? 'none' : colour} stroke={outline ? colour : undefined} strokeWidth={2.5} strokeDasharray={outline ? '5 4' : undefined} />
        </Svg>
      </View>
      <Text style={[styles.shapeLabel, t.fonts.strong, { color: t.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A field for a sticker's words. */
function Words({ value, max, placeholder, onChange, autoFocus }: { value: string; max: number; placeholder: string; onChange: (text: string) => void; autoFocus?: boolean }) {
  const { theme: t } = useEditor();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={t.faint}
      maxLength={max}
      autoCorrect={false}
      autoFocus={autoFocus}
      cursorColor={t.ink}
      selectionColor={t.accent}
      style={[styles.input, t.fonts.title, { borderColor: t.ink, backgroundColor: t.surface, color: t.ink }]}
      accessibilityLabel={placeholder}
    />
  );
}

/** Plain or handwritten, each in its own font. */
function Fonts({ f, onChoose }: { f: 'bold' | 'hand'; onChoose: (f: 'bold' | 'hand') => void }) {
  const { maker, strings } = useEditor();
  const font = (v: 'bold' | 'hand') => {
    const { fontFamily, fontWeight, fontStyle } = textStyle(maker.kit, v, 15, 0);
    return { fontFamily, fontWeight, fontStyle };
  };
  return (
    <Choices>
      <Choice label={strings.bold} on={f === 'bold'} font={font('bold')} onPress={() => onChoose('bold')} />
      <Choice label={strings.hand} on={f === 'hand'} font={font('hand')} onPress={() => onChoose('hand')} />
    </Choices>
  );
}

export function TextPanel({ state, view }: PanelProps) {
  const { maker, strings, theme: t } = useEditor();
  const set = useSet();
  const { kit } = maker;
  const { look } = state;
  if (view.text) {
    const words = view.text;
    const change = (s: Partial<{ text: string; cc: string; f: 'bold' | 'hand' }>) => maker.dispatch({ type: 'layerText', set: s });
    return (
      <>
        <View style={styles.head}>
          <Label>{strings.layerWords}</Label>
          <Pressable onPress={() => maker.dispatch({ type: 'pick', id: null })} hitSlop={12} accessibilityRole="button">
            <Text style={[styles.back, t.fonts.strong, { color: t.ink }]}>{strings.back}</Text>
          </Pressable>
        </View>
        <Words key={words.id} value={words.text} max={kit.textMax} placeholder={strings.stickerWords} onChange={(text) => change({ text })} autoFocus />
        <Row label={strings.inks}>
          <Swatches label={strings.inks} colours={kit.inks} chosen={words.cc} onChoose={(cc) => change({ cc })} />
        </Row>
        <Fonts f={words.f} onChoose={(f) => change({ f })} />
        <Note>{strings.layerHint}</Note>
      </>
    );
  }
  return (
    <>
      <Words value={look.cap ?? ''} max={kit.captionMax} placeholder={view.words ? strings.stickerWords : strings.caption} onChange={(cap) => set({ cap })} />
      <Row label={strings.inks}>
        <Swatches label={strings.inks} colours={kit.inks} chosen={inkOf(look, kit)} onChoose={(cc) => set({ cc })} />
      </Row>
      {view.words ? (
        <Row label={strings.badge}>
          <Swatches label={strings.badge} colours={kit.badges} chosen={badgeOf(look, kit)} onChoose={(bg) => maker.dispatch({ type: 'badge', bg })} />
        </Row>
      ) : null}
      <Fonts f={look.f ?? 'bold'} onChoose={(f) => set({ f })} />
      {!view.words && captionOf(look) ? (
        <Choices>
          <Choice label={strings.captionTop} on={look.cp === 'top'} onPress={() => set({ cp: 'top' })} />
          <Choice label={strings.captionBottom} on={look.cp !== 'top'} onPress={() => set({ cp: 'bottom' })} />
        </Choices>
      ) : null}
      <Pressable
        onPress={() => maker.add({ kind: 'text', text: strings.newWords, cc: inkOf(look, kit), f: look.f ?? 'bold' })}
        style={[styles.more, { borderColor: t.ink }]}
        accessibilityRole="button"
      >
        <Text style={[styles.moreText, t.fonts.strong, { color: t.ink }]}>{strings.moreWords}</Text>
      </Pressable>
    </>
  );
}

/** Emoji to put on top, when an app doesn't bring a picker of its own. */
export const EMOJI: readonly string[] = [
  '😂', '😍', '🥰', '😎', '🥳', '😭', '😡', '😴', '🤔', '🤯', '😇', '🙈', '👍', '👎', '👏', '🙏', '💪', '👋', '🤝', '✌️',
  '❤️', '💔', '💯', '🔥', '✨', '⭐', '🎉', '🎂', '🎈', '🎁', '☀️', '🌙', '🌈', '🌸', '🐶', '🐱', '🍕', '☕', '⚽', '🚀',
];

export function LayersPanel({ onPicture, children }: { onPicture?: () => void; children?: (add: (layer: NewLayer) => boolean) => ReactNode }) {
  const { maker, strings } = useEditor();
  if (children) return children((layer) => maker.add(layer));
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.layers}>
      {onPicture ? (
        <Choices>
          <Choice label={strings.layerNames.picture} icon="photo" onPress={onPicture} />
        </Choices>
      ) : null}
      <Label>{strings.emoji}</Label>
      <View style={styles.grid}>
        {EMOJI.map((e) => (
          <Pressable key={e} onPress={() => maker.add({ kind: 'emoji', e })} style={styles.emoji} accessibilityRole="button" accessibilityLabel={e}>
            <Text style={styles.emojiText} allowFontScaling={false}>{e}</Text>
          </Pressable>
        ))}
      </View>
      <ArtGrid onChoose={(art) => maker.add({ kind: 'art', art })} />
    </ScrollView>
  );
}

export function DrawPanel({ state }: PanelProps) {
  const { maker, strings, theme: t } = useEditor();
  const { pen, strokes, past, future } = state;
  return (
    <>
      <Swatches label={strings.pen} colours={maker.kit.pens} chosen={pen.c} onChoose={(c) => maker.dispatch({ type: 'pen', pen: { ...pen, c } })} />
      <Choices>
        {maker.kit.penWidths.map((w, i) => (
          <Choice key={w} label={`${strings.pen} ${strings.penWidths[i] ?? w}`} on={pen.w === w} onPress={() => maker.dispatch({ type: 'pen', pen: { ...pen, w } })}>
            <View style={{ width: 26, height: Math.max(2, w * 180), borderRadius: 99, backgroundColor: pen.w === w ? t.bg : t.ink }} />
          </Choice>
        ))}
      </Choices>
      <Choices>
        <Choice label={strings.undo} icon="undo" disabled={!past.length} onPress={() => maker.dispatch({ type: 'undoStroke' })} />
        <Choice label={strings.redo} icon="redo" disabled={!future.length} onPress={() => maker.dispatch({ type: 'redoStroke' })} />
        <Choice label={strings.clear} disabled={!strokes.length} onPress={() => maker.dispatch({ type: 'clearStrokes' })} />
      </Choices>
      <Note>{strings.drawNote}</Note>
    </>
  );
}

export function OutlinePanel({ state }: PanelProps) {
  const { strings, theme: t } = useEditor();
  const set = useSet();
  const tilt = Math.round(state.look.r ?? 0);
  return (
    <>
      <Label>{strings.outline}</Label>
      <Choices>
        {([0, 1, 2] as const).map((ol) => (
          <Choice key={ol} label={strings.outlines[ol]} on={outlineOf(state.look) === ol} onPress={() => set({ ol })} />
        ))}
      </Choices>
      <Row label={strings.tilt}>
        <Range value={tilt} min={-TILT_MAX} max={TILT_MAX} step={1} onChange={(r) => set({ r })} label={strings.tilt} />
        <Text style={[styles.tilt, t.fonts.label, { color: t.ink }]}>{`${tilt}°`}</Text>
      </Row>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 },
  cell: { width: '20%', paddingHorizontal: 4 },
  art: { aspectRatio: 1, borderRadius: 16, borderWidth: 3, padding: 5 },
  artImage: { width: '100%', height: '100%' },
  shapes: { flexDirection: 'row', gap: 8 },
  shape: { flex: 1, minWidth: 0, alignItems: 'center', gap: 6 },
  shapeTile: { alignSelf: 'stretch', aspectRatio: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  shapeLabel: { fontSize: 12 },
  input: { height: 52, borderRadius: 16, borderWidth: 2, paddingHorizontal: 14, fontSize: 20, outlineWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { fontSize: 14 },
  more: { minHeight: 44, borderRadius: 14, borderWidth: 2, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  moreText: { fontSize: 14 },
  layers: { gap: 12, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 12 },
  emoji: { width: '12.5%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 26 },
  tilt: { width: 38, textAlign: 'right', fontSize: 13 },
});
