import type { CSSProperties } from 'react'
import type { FontKey, ReaderSettings, ThemeId } from '@shared/types'

export const FONT_STACKS: Record<FontKey, string> = {
  literata: "'Literata Variable', Georgia, serif",
  georgia: "Georgia, 'Times New Roman', serif",
  sans: "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif",
  mono: "'Cascadia Mono', Consolas, 'SF Mono', monospace"
}

export const FONT_LABELS: Record<FontKey, string> = {
  literata: 'Literata',
  georgia: 'Georgia',
  sans: 'System sans',
  mono: 'Monospace'
}

export const THEME_PREVIEW: Record<Exclude<ThemeId, 'custom'>, { bg: string; fg: string; label: string }> = {
  day: { bg: '#fbfbf9', fg: '#1d1d1b', label: 'Day' },
  sepia: { bg: '#f1e6cc', fg: '#3b2f1f', label: 'Sepia' },
  night: { bg: '#1f2023', fg: '#d9d9d4', label: 'Night' },
  amoled: { bg: '#000000', fg: '#cfcfca', label: 'Black' }
}

/** CSS variables the `.reader-prose` styles read. */
export function proseVars(s: ReaderSettings): CSSProperties {
  return {
    '--r-font': FONT_STACKS[s.fontFamily],
    '--r-size': `${s.fontSize}px`,
    '--r-lh': s.lineHeight,
    '--r-para': `${s.paragraphSpacing}em`,
    '--r-align': s.textAlign
  } as CSSProperties
}

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return 1
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function isDarkTheme(s: ReaderSettings): boolean {
  if (s.theme === 'custom') return luminance(s.customBackground) < 0.45
  return s.theme === 'night' || s.theme === 'amoled'
}

/** Apply the theme to <html>: the attribute picks the palette, custom colours override it. */
export function applyTheme(s: ReaderSettings): void {
  const root = document.documentElement
  root.dataset.theme = s.theme
  if (s.theme === 'custom') {
    root.style.setProperty('--bg', s.customBackground)
    root.style.setProperty('--fg', s.customText)
    root.style.colorScheme = isDarkTheme(s) ? 'dark' : 'light'
  } else {
    root.style.removeProperty('--bg')
    root.style.removeProperty('--fg')
    root.style.removeProperty('color-scheme')
  }
}
