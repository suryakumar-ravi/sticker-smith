import type { TextStyle } from 'react-native';

/** The editor's own look: its page, panels and buttons. What goes on a sticker is the kit's. */
export interface EditorTheme {
  /** The page. */
  bg: string;
  /** Fields and the canvas's light squares. */
  surface: string;
  /** Buttons that aren't chosen, and the canvas's dark squares. */
  sunk: string;
  line: string;
  /** Text, and what's chosen. */
  ink: string;
  muted: string;
  /** Placeholders, and buttons that can't be pressed. */
  faint: string;
  /** The main button, and the text on it. */
  accent: string;
  onAccent: string;
  fonts: {
    title: TextStyle;
    /** Buttons. */
    strong: TextStyle;
    body: TextStyle;
    /** Small labels and hints. */
    label: TextStyle;
  };
}

const FONTS: EditorTheme['fonts'] = {
  title: { fontWeight: '700' },
  strong: { fontWeight: '600' },
  body: { fontWeight: '400' },
  label: { fontWeight: '500' },
};

export const LIGHT_THEME: EditorTheme = {
  bg: '#FFFFFF', surface: '#FFFFFF', sunk: '#F0F0F3', line: '#DDDDE2', ink: '#1C1C1E', muted: '#66666B', faint: '#8E8E93', accent: '#1F6FEB', onAccent: '#FFFFFF', fonts: FONTS,
};
export const DARK_THEME: EditorTheme = {
  bg: '#121214', surface: '#1C1C1F', sunk: '#2A2A2E', line: '#3A3A3F', ink: '#F5F5F7', muted: '#A5A5AB', faint: '#7C7C82', accent: '#4C8DFF', onAccent: '#0B0B0D', fonts: FONTS,
};
