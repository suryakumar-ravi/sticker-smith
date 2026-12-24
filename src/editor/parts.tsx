import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { Path, Svg } from 'react-native-svg';

import { useEditor } from './context.js';
import { Slider } from './Slider.js';

// The panels' buttons and rows.

const ICONS = {
  close: ['M6 6l12 12', 'M18 6L6 18'],
  undo: ['M9 14L4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
  redo: ['M15 14l5-5-5-5', 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13'],
  photo: ['M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z', 'M7 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0M21 15l-5-5-11 10'],
  camera: ['M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z', 'M8.5 13a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0'],
  sticker: ['M20 12.5V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h5.5L20 12.5z', 'M12.5 20v-4.5a3 3 0 0 1 3-3H20'],
  turn: ['M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5'],
} as const;

export function Icon({ name, size, colour, width = 2.4 }: { name: keyof typeof ICONS; size: number; colour: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={colour} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name].map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}

/** A small label above or beside what it names. */
export function Label({ children }: { children: string }) {
  const { theme: t } = useEditor();
  return <Text style={[styles.label, t.fonts.label, { color: t.muted }]}>{children}</Text>;
}

export function Note({ children }: { children: string }) {
  const { theme: t } = useEditor();
  return <Text style={[styles.note, t.fonts.body, { color: t.muted }]}>{children}</Text>;
}

/** A label, then what it sets. */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLabel}>
        <Label>{label}</Label>
      </View>
      {children}
    </View>
  );
}

/** One of a few to choose, or something to do, sharing its row. */
export function Choice({ label, on = false, disabled = false, icon, font, onPress, children }: {
  label: string;
  on?: boolean;
  disabled?: boolean;
  icon?: keyof typeof ICONS;
  font?: StyleProp<TextStyle>;
  onPress: () => void;
  /** Shown in place of the label. */
  children?: ReactNode;
}) {
  const { theme: t } = useEditor();
  const colour = on ? t.bg : t.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.choice, { backgroundColor: on ? t.ink : t.sunk, opacity: disabled ? 0.45 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled }}
    >
      {children ?? (
        <>
          {icon ? <Icon name={icon} size={16} colour={colour} /> : null}
          <Text style={[styles.choiceText, t.fonts.strong, font, { color: colour }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** Choices side by side, going on to another line when they don't fit. */
export function Choices({ children }: { children: ReactNode }) {
  return <View style={styles.choices}>{children}</View>;
}

/** Colours to choose from. */
export function Swatches({ label, colours, chosen, onChoose }: { label: string; colours: readonly string[]; chosen: string; onChoose: (colour: string) => void }) {
  const { theme: t } = useEditor();
  return (
    <View style={styles.swatches}>
      {colours.map((c) => {
        const on = c === chosen;
        return (
          <Pressable
            key={c}
            onPress={() => onChoose(c)}
            hitSlop={4}
            style={[styles.swatch, { backgroundColor: c, boxShadow: on ? `0 0 0 2.5px ${t.bg}, 0 0 0 5px ${t.ink}` : 'inset 0 0 0 1.5px rgba(0,0,0,0.16)' }]}
            accessibilityRole="button"
            accessibilityLabel={`${label} ${c}`}
            accessibilityState={{ selected: on }}
          />
        );
      })}
    </View>
  );
}

/** A slider in the editor's colours. */
export function Range(props: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string }) {
  const { theme: t } = useEditor();
  return <Slider {...props} colour={t.ink} track={t.line} ring={t.bg} />;
}

const styles = StyleSheet.create({
  label: { fontSize: 12 },
  note: { fontSize: 13, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowLabel: { minWidth: 52 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { flexGrow: 1, minWidth: 64, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 11 },
  choiceText: { fontSize: 14, flexShrink: 1 },
  swatches: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 30, height: 30, borderRadius: 15 },
});
