import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { StickerEngine } from '../engine.js';
import type { NewLayer } from '../layers.js';
import type { FinishedSticker, MakerOptions, Notice } from '../maker.js';
import { TABS, type Tab } from '../state.js';
import { EditorContext, type Editor } from './context.js';
import { CutPanel, DrawPanel, LayersPanel, OutlinePanel, ShapePanel, StartPanel, TextPanel } from './panels.js';
import { Icon } from './parts.js';
import { Stage } from './Stage.js';
import { makeStrings, type EditorStringChanges } from './strings.js';
import { LIGHT_THEME, type EditorTheme } from './theme.js';
import { useStickerMaker } from './useStickerMaker.js';

/** Asks for a picture and gives its URI, or null when none was picked. */
export type PickPicture = () => Promise<string | null>;

/** `done` is the button at the top, `action` the wide one at the bottom. */
export type DoneBy = 'done' | 'action';

export interface StickerMakerProps extends Pick<MakerOptions, 'kit' | 'stage' | 'art' | 'look' | 'picture'> {
  /** Makes the stickers: the platform's own when it isn't given. */
  engine?: StickerEngine;
  /** A photo to open and cut out at the start, and again when it changes. */
  photo?: string | null;
  /** The app's photo picker and camera. A button shows for each that's given. */
  pickPhoto?: PickPicture;
  takePhoto?: PickPicture;
  /** Colours and fonts of the editor itself, over the light theme's. */
  theme?: Partial<EditorTheme>;
  /** Words to say in place of the English ones. */
  strings?: EditorStringChanges;
  /** The tabs to show, in order. All of them when it isn't given. Cut out only shows with a photo. */
  tabs?: readonly Tab[];
  /** Space to leave for the phone's bars, as from react-native-safe-area-context. */
  insets?: { top?: number; bottom?: number };
  /** Whether the editor's screen is the one in front. False lets Android's back button go to what's over it. True by default. */
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  /** A wide button at the bottom that also finishes the sticker: "Save and send", say. */
  action?: string;
  /** Draws a linked picture layer. A plain image when it isn't given. */
  renderLink?: Editor['renderLink'];
  /** What the Add tab shows, in place of emoji and art. `add` says whether there was room. */
  renderAdd?: (add: (layer: NewLayer) => boolean) => ReactNode;
  /** Shows what went wrong. The editor shows it itself when this isn't given. */
  onNotice?: (notice: Notice, message: string) => void;
  /** The finished sticker. The buttons wait for the promise it gives. */
  onDone: (sticker: FinishedSticker, by: DoneBy) => void | Promise<void>;
  /** Closed without one, after asking when something would be lost. */
  onCancel: () => void;
}

const NOTICE_MS = 3500;

/** `StickerMaker` with an engine given: each platform's entry gives its own. */
export function StickerMakerView({
  engine, kit, stage, art, look, picture, photo, pickPhoto, takePhoto, theme, strings: said, tabs = TABS, insets, active = true, style, action, renderLink, renderAdd, onNotice, onDone, onCancel,
}: StickerMakerProps & { engine: StickerEngine }) {
  const t = useMemo<EditorTheme>(() => ({ ...LIGHT_THEME, ...theme, fonts: { ...LIGHT_THEME.fonts, ...theme?.fonts } }), [theme]);
  const strings = useMemo(() => makeStrings(said), [said]);
  const [told, setTold] = useState<{ text: string } | null>(null);
  const tell = (n: Notice) => {
    const text = strings.notice(n);
    if (onNotice) onNotice(n, text);
    else setTold({ text });
  };
  const { maker, state, view } = useStickerMaker({ engine, kit, stage, art, look, picture, onNotice: tell });
  const editor = useMemo<Editor>(() => ({ maker, theme: t, strings, renderLink }), [maker, t, strings, renderLink]);
  const captured = useRef<View>(null);
  const [asking, setAsking] = useState(false);
  /** The button that's finishing the sticker, until the app is done with it. */
  const [by, setBy] = useState<DoneBy | null>(null);

  useEffect(() => {
    // The model may still have to come down: ask before a photo needs it.
    void engine.prepare().catch(() => {});
  }, [engine]);
  useEffect(() => {
    if (photo) void maker.openPhoto(photo);
  }, [maker, photo]);
  useEffect(() => {
    if (!told) return;
    const timer = setTimeout(() => setTold(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [told]);

  const leave = useCallback(() => {
    if (by) return;
    if (maker.isDirty()) setAsking(true);
    else onCancel();
  }, [maker, by, onCancel]);
  useEffect(() => {
    if (Platform.OS === 'web' || !active) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => back.remove();
  }, [active, leave]);

  const finish = async (which: DoneBy) => {
    if (by) return;
    setBy(which);
    try {
      const sticker = await maker.finish(() => captured.current);
      if (sticker) await onDone(sticker, which);
    } finally {
      setBy(null);
    }
  };
  const ask = (pick: PickPicture | undefined, use: (uri: string) => unknown) =>
    pick &&
    (async () => {
      const uri = await pick();
      if (uri) use(uri);
    });
  const open = (uri: string) => maker.openPhoto(uri);

  const tab = state.tab;
  const shown = tabs.filter((k) => k !== 'cut' || state.cut);
  const can = view.canSave && !by;
  const panel = { state, view };
  const label = (text: string, colour: string) => (
    <Text style={[styles.button, t.fonts.strong, { color: colour }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
      {text}
    </Text>
  );

  return (
    <EditorContext.Provider value={editor}>
      <View style={[styles.root, { backgroundColor: t.bg, paddingTop: insets?.top ?? 0 }, style]}>
        <View style={styles.header}>
          <Pressable onPress={leave} style={[styles.round, { backgroundColor: t.sunk }]} hitSlop={4} accessibilityRole="button" accessibilityLabel={strings.close}>
            <Icon name="close" size={18} colour={t.ink} />
          </Pressable>
          <View style={styles.heading}>
            <Text style={[styles.title, t.fonts.title, { color: t.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} accessibilityRole="header">
              {strings.title}
            </Text>
            {strings.subtitle ? <Text style={[styles.subtitle, t.fonts.label, { color: t.muted }]} numberOfLines={1}>{strings.subtitle}</Text> : null}
          </View>
          <Pressable
            onPress={() => void finish('done')}
            disabled={!can}
            style={[styles.done, { backgroundColor: view.canSave || by ? t.accent : t.sunk }]}
            accessibilityRole="button"
            accessibilityLabel={strings.done}
            accessibilityState={{ disabled: !can, busy: by === 'done' }}
          >
            {by === 'done' ? <ActivityIndicator color={t.onAccent} /> : label(strings.done, view.canSave || by ? t.onAccent : t.faint)}
          </Pressable>
        </View>

        <View style={styles.stage}>
          <Stage state={state} view={view} captured={captured} />
        </View>
        <View style={styles.under}>
          {told ? (
            <Text style={[styles.hint, t.fonts.strong, { color: t.ink }]} accessibilityLiveRegion="polite" numberOfLines={2}>{told.text}</Text>
          ) : (
            <Text style={[styles.hint, t.fonts.label, { color: t.muted }]} numberOfLines={2}>{strings.hints[view.hint]}</Text>
          )}
          {view.layer && !told ? (
            <Pressable onPress={() => maker.dispatch({ type: 'remove', id: view.layer!.id })} style={[styles.takeOff, { backgroundColor: t.sunk }]} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.takeOffText, t.fonts.strong, { color: t.ink }]} numberOfLines={1}>{strings.takeOff}</Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsScroll} contentContainerStyle={styles.tabs} keyboardShouldPersistTaps="handled">
          {shown.map((k) => (
            <Pressable
              key={k}
              onPress={() => maker.dispatch({ type: 'tab', tab: k })}
              style={[styles.tab, { backgroundColor: tab === k ? t.ink : t.sunk }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === k }}
            >
              <Text style={[styles.tabText, t.fonts.strong, { color: tab === k ? t.bg : t.ink }]}>{strings.tabs[k]}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {tab === 'layers' ? (
          <View style={styles.panel}>
            <LayersPanel onPicture={ask(pickPhoto, (uri) => maker.add({ kind: 'pic', uri }))}>{renderAdd}</LayersPanel>
          </View>
        ) : (
          <ScrollView style={styles.panel} contentContainerStyle={styles.panelIn} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {tab === 'start' ? <StartPanel {...panel} onGallery={ask(pickPhoto, open)} onCamera={ask(takePhoto, open)} /> : null}
            {tab === 'cut' ? <CutPanel {...panel} /> : null}
            {tab === 'shape' ? <ShapePanel {...panel} /> : null}
            {tab === 'text' ? <TextPanel {...panel} /> : null}
            {tab === 'draw' ? <DrawPanel {...panel} /> : null}
            {tab === 'outline' ? <OutlinePanel {...panel} /> : null}
          </ScrollView>
        )}

        {action ? (
          <Pressable
            onPress={() => void finish('action')}
            disabled={!can}
            style={[styles.action, { backgroundColor: view.canSave || by ? t.accent : t.sunk }]}
            accessibilityRole="button"
            accessibilityLabel={action}
            accessibilityState={{ disabled: !can, busy: by === 'action' }}
          >
            {by === 'action' ? <ActivityIndicator color={t.onAccent} /> : label(action, view.canSave || by ? t.onAccent : t.faint)}
          </Pressable>
        ) : null}
        <View style={{ height: Math.max(insets?.bottom ?? 0, 12) }} />

        <Modal visible={asking} transparent animationType="fade" onRequestClose={() => setAsking(false)}>
          <View style={styles.shade}>
            <View style={[styles.sheet, { backgroundColor: t.bg }]} accessibilityViewIsModal>
              <Text style={[styles.sheetTitle, t.fonts.title, { color: t.ink }]} accessibilityRole="header">{strings.discardTitle}</Text>
              <Text style={[styles.sheetNote, t.fonts.body, { color: t.muted }]}>{strings.discardNote}</Text>
              <Pressable onPress={() => setAsking(false)} style={[styles.sheetButton, { backgroundColor: t.accent }]} accessibilityRole="button">
                {label(strings.keep, t.onAccent)}
              </Pressable>
              <Pressable
                onPress={() => {
                  setAsking(false);
                  onCancel();
                }}
                style={[styles.sheetButton, { backgroundColor: t.sunk }]}
                accessibilityRole="button"
              >
                {label(strings.discard, t.ink)}
              </Pressable>
            </View>
          </View>
        </Modal>
      </View>
    </EditorContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, height: 60 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  heading: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { fontSize: 20 },
  subtitle: { fontSize: 12 },
  done: { height: 40, minWidth: 74, maxWidth: 130, paddingHorizontal: 16, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  button: { fontSize: 16 },
  stage: { alignItems: 'center', paddingTop: 4 },
  under: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16 },
  hint: { fontSize: 12, textAlign: 'center', flexShrink: 1 },
  takeOff: { height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center' },
  takeOffText: { fontSize: 12 },
  tabsScroll: { flexGrow: 0, flexShrink: 0 },
  tabs: { flexGrow: 1, gap: 6, paddingHorizontal: 16 },
  tab: { flexGrow: 1, height: 38, paddingHorizontal: 13, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontSize: 14 },
  panel: { flex: 1 },
  panelIn: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 12, gap: 14 },
  action: { height: 54, borderRadius: 27, marginHorizontal: 16, marginTop: 8, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  shade: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  sheet: { width: '100%', maxWidth: 380, borderRadius: 24, padding: 20, gap: 10 },
  sheetTitle: { fontSize: 19 },
  sheetNote: { fontSize: 14, lineHeight: 20, marginBottom: 6 },
  sheetButton: { height: 48, borderRadius: 24, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
});
