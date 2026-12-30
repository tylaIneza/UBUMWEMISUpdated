import { useSyncExternalStore } from 'react';

/** Colour modes. "blue" is the original UBUMWE HOUSE look and the default; the choice is remembered on this device. */
export const THEMES = [
  { id: 'blue', name: 'Blue', icon: 'drop', bar: '#050d1c' },
  { id: 'light', name: 'Light', icon: 'sun', bar: '#ffffff' },
  { id: 'dark', name: 'Dark', icon: 'moon', bar: '#0b0b0d' },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];

const KEY = 'theme';
const listeners = new Set<() => void>();
const saved = (): ThemeId => {
  try { return THEMES.find((t) => t.id === localStorage.getItem(KEY))?.id ?? 'blue'; } catch { return 'blue'; }
};
let current: ThemeId = saved();

function apply() {
  document.documentElement.dataset.theme = current;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES.find((t) => t.id === current)!.bar);
}

/** Applies the remembered mode before the first paint, and follows a change made in another tab. */
export function setUpTheme(): void {
  apply();
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    current = saved();
    apply();
    listeners.forEach((fn) => fn());
  });
}

export function setTheme(id: ThemeId): void {
  current = id;
  try { localStorage.setItem(KEY, id); } catch { /* storage unavailable: applies until the page is closed */ }
  apply();
  listeners.forEach((fn) => fn());
}

export function useTheme() {
  const id = useSyncExternalStore((fn) => { listeners.add(fn); return () => void listeners.delete(fn); }, () => current);
  const at = THEMES.findIndex((t) => t.id === id);
  return { theme: THEMES[at]!, next: THEMES[(at + 1) % THEMES.length]! };
}
