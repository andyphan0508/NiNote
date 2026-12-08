import { useSyncExternalStore } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';
export type AccentId = 'blue' | 'indigo' | 'emerald' | 'rose' | 'amber' | 'slate';
export type SidebarStyle = 'soft' | 'accent-focus' | 'accent-sidebar';

export interface ThemeState {
  mode: ThemeMode;
  accent: AccentId;
  sidebarStyle: SidebarStyle;
  sidebarCollapsed: boolean;
}

export const ACCENTS: { id: AccentId; label: string; swatch: string }[] = [
  { id: 'blue', label: 'Xanh dương', swatch: '#2563eb' },
  { id: 'indigo', label: 'Tím Indigo', swatch: '#4f46e5' },
  { id: 'emerald', label: 'Ngọc lục bảo', swatch: '#059669' },
  { id: 'rose', label: 'Hồng san hô', swatch: '#e11d48' },
  { id: 'amber', label: 'Cam hổ phách', swatch: '#d97706' },
  { id: 'slate', label: 'Xám chì', swatch: '#334155' },
];

export const SIDEBAR_STYLES: { id: SidebarStyle; label: string; desc: string }[] = [
  { id: 'soft', label: 'Tối giản', desc: 'Sidebar trung tính, mục chọn nổi nhẹ' },
  { id: 'accent-focus', label: 'Focus màu chủ đạo', desc: 'Mục đang chọn nổi bật bằng màu chủ đạo' },
  { id: 'accent-sidebar', label: 'Sidebar chủ đạo + Blur', desc: 'Sidebar màu chủ đạo, mục chọn hiệu ứng kính mờ' },
];

const KEY = 'ninote.theme.v1';
const DEFAULTS: ThemeState = {
  mode: 'system',
  accent: 'blue',
  sidebarStyle: 'accent-focus',
  sidebarCollapsed: false,
};

function load(): ThemeState {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<ThemeState>;
    return {
      mode: parsed.mode === 'light' || parsed.mode === 'dark' || parsed.mode === 'system' ? parsed.mode : DEFAULTS.mode,
      accent: ACCENTS.some((a) => a.id === parsed.accent) ? parsed.accent! : DEFAULTS.accent,
      sidebarStyle: SIDEBAR_STYLES.some((s) => s.id === parsed.sidebarStyle) ? parsed.sidebarStyle! : DEFAULTS.sidebarStyle,
      sidebarCollapsed: typeof parsed.sidebarCollapsed === 'boolean' ? parsed.sidebarCollapsed : DEFAULTS.sidebarCollapsed,
    };
  } catch {
    return DEFAULTS;
  }
}

let state: ThemeState = load();
const listeners = new Set<() => void>();

export function applyTheme(t: ThemeState = state) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  root.dataset.themeMode = t.mode;
  root.dataset.accent = t.accent;
  root.dataset.sidebarStyle = t.sidebarStyle;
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
