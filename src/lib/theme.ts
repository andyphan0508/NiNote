import { useSyncExternalStore } from 'react';
import { tk } from './tk';

/**
 * App-wide settings (look, language, reminders, updates). Kept in localStorage and mirrored onto <html> as data-*
 * attributes, so CSS does the restyling and the first paint is already right.
 */
export type ThemeMode = 'system' | 'light' | 'dark';
export type AccentId = 'teal' | 'blue' | 'indigo' | 'emerald' | 'rose' | 'amber' | 'slate';
export type SidebarStyle = 'soft' | 'accent-focus' | 'accent-sidebar';
export type Lang = 'vi' | 'en';
export type UiStyle = 'default' | 'minimal' | 'dev';
export type Motion = 'system' | 'on' | 'off';
export type Zoom = 'sm' | 'md' | 'lg';
export type UiFont = 'inter' | 'system' | 'mono';
export type NoteFont = 'sans' | 'serif' | 'mono';
export type NoteWidth = 'normal' | 'wide' | 'full';
export type Density = 'comfortable' | 'compact';

export interface ThemeState {
  mode: ThemeMode;
  accent: AccentId;
  sidebarStyle: SidebarStyle;
  sidebarCollapsed: boolean;
  /** width of the sidebar card in px, rail included */
  sidebarWidth: number;
  lang: Lang;
  uiStyle: UiStyle;
  icons: boolean;
  motion: Motion;
  smoothFont: boolean;
  zoom: Zoom;
  uiFont: UiFont;
  noteFont: NoteFont;
  noteWidth: NoteWidth;
  density: Density;
  /** deadline reminders (bell + dashboard strip) */
  remind: boolean;
  /** also as macOS / Windows notifications */
  osNotify: boolean;
  /** how far ahead "sắp đến hạn" reaches for reminders, in days (0 = today only) */
  remindAhead: 0 | 1 | 3;
  remindEveryMin: 15 | 30 | 60;
  /** a notice when files changed on disk */
  syncNotices: boolean;
  /** reopen the last workspace on launch */
  reopenLast: boolean;
  /** look for a newer release on GitHub at launch */
  updateCheck: boolean;
  /** local AI (Ollama, LM Studio…): off until the user turns it on */
  aiEnabled: boolean;
  /** OpenAI-compatible server on this computer or the LAN; the Rust side refuses anything else */
  aiUrl: string;
  aiModel: string;
}

export const ACCENTS: { id: AccentId; label: string; swatch: string }[] = [
  { id: 'teal', label: tk('Xanh mòng két'), swatch: '#0f766e' },
  { id: 'blue', label: tk('Xanh dương'), swatch: '#2563eb' },
  { id: 'indigo', label: tk('Tím Indigo'), swatch: '#4f46e5' },
  { id: 'emerald', label: tk('Ngọc lục bảo'), swatch: '#059669' },
  { id: 'rose', label: tk('Hồng san hô'), swatch: '#e11d48' },
  { id: 'amber', label: tk('Cam hổ phách'), swatch: '#d97706' },
  { id: 'slate', label: tk('Xám chì'), swatch: '#334155' },
];

export const SIDEBAR_WIDTH = { min: 240, max: 420, initial: 288, clamp: (px: number) => Math.round(Math.min(420, Math.max(240, px))) };

export const SIDEBAR_STYLES: { id: SidebarStyle; label: string; desc: string }[] = [
  { id: 'soft', label: tk('Tối giản'), desc: tk('Sidebar trung tính, mục chọn nổi nhẹ') },
  { id: 'accent-focus', label: tk('Focus màu chủ đạo'), desc: tk('Mục đang chọn nổi bật bằng màu chủ đạo') },
  { id: 'accent-sidebar', label: tk('Sidebar chủ đạo + Blur'), desc: tk('Sidebar màu chủ đạo, mục chọn hiệu ứng kính mờ') },
];

export const DEFAULTS: ThemeState = {
  mode: 'system',
  accent: 'blue',
  sidebarStyle: 'soft',
  sidebarCollapsed: false,
  sidebarWidth: SIDEBAR_WIDTH.initial,
  // follow the system on first run; a saved choice wins (parseSettings)
  lang: globalThis.navigator?.language?.startsWith('vi') ? 'vi' : 'en',
  uiStyle: 'default',
  icons: true,
  motion: 'system',
  smoothFont: true,
  zoom: 'md',
  uiFont: 'inter',
  noteFont: 'sans',
  noteWidth: 'normal',
  density: 'comfortable',
  remind: true,
  osNotify: true,
  remindAhead: 1,
  remindEveryMin: 30,
  syncNotices: true,
  reopenLast: true,
  updateCheck: false,
  aiEnabled: false,
  aiUrl: 'http://127.0.0.1:11434',
  aiModel: '',
};

/** allowed values of every enum setting (booleans only need the type check) */
const CHOICES: { [K in keyof ThemeState]?: readonly ThemeState[K][] } = {
  mode: ['system', 'light', 'dark'],
  accent: ACCENTS.map((a) => a.id),
  sidebarStyle: SIDEBAR_STYLES.map((s) => s.id),
  lang: ['vi', 'en'],
  uiStyle: ['default', 'minimal', 'dev'],
  motion: ['system', 'on', 'off'],
  zoom: ['sm', 'md', 'lg'],
  uiFont: ['inter', 'system', 'mono'],
  noteFont: ['sans', 'serif', 'mono'],
  noteWidth: ['normal', 'wide', 'full'],
  density: ['comfortable', 'compact'],
  remindAhead: [0, 1, 3],
  remindEveryMin: [15, 30, 60],
};

const KEY = 'ninote.theme.v1';

export function parseSettings(raw: string | null | undefined): ThemeState {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    // corrupt: defaults
  }
  const out = { ...DEFAULTS } as Record<string, unknown>;
  for (const k of Object.keys(DEFAULTS) as (keyof ThemeState)[]) {
    const v = parsed?.[k];
    const ok = CHOICES[k] ? (CHOICES[k] as readonly unknown[]).includes(v) : typeof v === typeof DEFAULTS[k];
    if (ok) out[k] = v;
  }
  out.sidebarWidth = SIDEBAR_WIDTH.clamp(out.sidebarWidth as number);
  return out as unknown as ThemeState;
}

let state: ThemeState = parseSettings(globalThis.localStorage?.getItem(KEY));
const listeners = new Set<() => void>();

const ATTRS = ['mode', 'accent', 'sidebarStyle', 'uiStyle', 'motion', 'zoom', 'uiFont', 'noteFont', 'noteWidth', 'density'] as const;

export function applyTheme(t: ThemeState = state) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  for (const k of ATTRS) root.dataset[k === 'mode' ? 'themeMode' : k] = t[k];
  root.dataset.icons = t.icons ? 'on' : 'off';
  root.dataset.smoothFont = t.smoothFont ? 'on' : 'off';
  root.lang = t.lang;
}

export function setTheme(patch: Partial<ThemeState>) {
  state = { ...state, ...patch };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
  applyTheme(state);
  listeners.forEach((fn) => fn());
}

/** back to defaults, keeping where the sidebar is */
export const resetTheme = () => setTheme({ ...DEFAULTS, sidebarCollapsed: state.sidebarCollapsed });

export function getTheme(): ThemeState {
  return state;
}

export function useTheme(): ThemeState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

// Apply immediately on module load so first paint has the right tokens
applyTheme(state);
