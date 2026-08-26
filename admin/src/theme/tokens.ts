/**
 * Uploader page theme system. A theme is a flat map of colour tokens; presets
 * provide complete maps and the settings page lets users override a small,
 * curated subset of them (see EDITABLE_TOKENS) plus the font, logo and station
 * name. Tokens are applied as CSS custom properties (--rcu-*) on the uploader
 * page wrapper.
 */

import * as React from 'react';

export interface ThemeTokens {
  /** Page background gradient, light end. */
  pageBg: string;
  /** Page background gradient, dark end. */
  pageBgDeep: string;
  /** Main text / primary UI colour. */
  text: string;
  /** Secondary text. */
  textDim: string;
  /** Gradient partner for text on headings and buttons. */
  contrast: string;
  /** Card background. */
  card: string;
  /** Card / input border. */
  cardBorder: string;
  /** Input background. */
  inputBg: string;
  /** Sunken areas (log background, progress track). */
  sunk: string;
  /** Success. */
  green: string;
  /** Warning / in-progress. */
  amber: string;
  /** Error / destructive. */
  red: string;
  /** Mixcloud accent. */
  mixcloud: string;
  /** SoundCloud accent. */
  soundcloud: string;
  /** Text on filled buttons and step badges. */
  buttonText: string;
  /** Strong shadow colour (with alpha). */
  shadow: string;
  /** Soft shadow / focus ring colour (with alpha). */
  shadowSoft: string;
  /** Vinyl record groove colours. */
  vinylDark: string;
  vinylMid: string;
}

/**
 * The only tokens the settings page exposes. Deliberately short — everything
 * else follows the preset — and deliberately all plain hex, so every one of
 * them gets a real colour picker rather than a read-only swatch.
 */
export const EDITABLE_TOKENS: { key: keyof ThemeTokens; label: string; hint: string }[] = [
  { key: 'pageBg', label: 'Background', hint: 'Top of the page gradient' },
  { key: 'pageBgDeep', label: 'Background (gradient end)', hint: 'Bottom of the page gradient' },
  { key: 'text', label: 'Text', hint: 'Headings, body text and filled buttons' },
  { key: 'textDim', label: 'Secondary text', hint: 'Hints, labels and captions' },
  { key: 'contrast', label: 'Accent', hint: 'Second colour in heading and button gradients' },
  { key: 'buttonText', label: 'Button text', hint: 'Text on filled buttons and step badges' },
];

export const EDITABLE_TOKEN_KEYS = EDITABLE_TOKENS.map((t) => t.key);

/** Drops any stored override that is no longer user-editable. */
export const pickEditableOverrides = (
  overrides: Partial<ThemeTokens> | null | undefined
): Partial<ThemeTokens> =>
  Object.fromEntries(
    Object.entries(overrides ?? {}).filter(([key]) =>
      EDITABLE_TOKEN_KEYS.includes(key as keyof ThemeTokens)
    )
  );

export interface FontOption {
  label: string;
  /** CSS font-family stack. */
  stack: string;
  /** Google Fonts css2 `family=` value, or null for the system stack. */
  google: string | null;
}

const SYSTEM_STACK = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;

/** System default plus a handful of Google Fonts, loaded on demand. */
export const FONTS: Record<string, FontOption> = {
  system: { label: 'System default', stack: SYSTEM_STACK, google: null },
  inter: {
    label: 'Inter',
    stack: `'Inter', ${SYSTEM_STACK}`,
    google: 'Inter:wght@400;600;700;800',
  },
  'dm-sans': {
    label: 'DM Sans',
    stack: `'DM Sans', ${SYSTEM_STACK}`,
    google: 'DM+Sans:wght@400;500;700',
  },
  poppins: {
    label: 'Poppins',
    stack: `'Poppins', ${SYSTEM_STACK}`,
    google: 'Poppins:wght@400;600;700;800',
  },
  'space-grotesk': {
    label: 'Space Grotesk',
    stack: `'Space Grotesk', ${SYSTEM_STACK}`,
    google: 'Space+Grotesk:wght@400;500;700',
  },
  'work-sans': {
    label: 'Work Sans',
    stack: `'Work Sans', ${SYSTEM_STACK}`,
    google: 'Work+Sans:wght@400;600;700;800',
  },
  'libre-franklin': {
    label: 'Libre Franklin',
    stack: `'Libre Franklin', ${SYSTEM_STACK}`,
    google: 'Libre+Franklin:wght@400;600;700;800',
  },
  'playfair-display': {
    label: 'Playfair Display (serif)',
    stack: `'Playfair Display', Georgia, serif`,
    google: 'Playfair+Display:wght@400;600;700;800',
  },
  'ibm-plex-mono': {
    label: 'IBM Plex Mono',
    stack: `'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace`,
    google: 'IBM+Plex+Mono:wght@400;500;700',
  },
};

export const DEFAULT_FONT = 'system';

export const resolveFont = (theme: Partial<ThemeSettings> | null | undefined): FontOption =>
  FONTS[theme?.fontFamily ?? DEFAULT_FONT] ?? FONTS[DEFAULT_FONT];

/** Google Fonts stylesheet URL for a font, or null when none is needed. */
export const googleFontHref = (font: FontOption): string | null =>
  font.google ? `https://fonts.googleapis.com/css2?family=${font.google}&display=swap` : null;

/**
 * Loads a Google Fonts stylesheet on demand. Links are keyed by href and left
 * in <head> once added, so switching back and forth in settings is instant and
 * nothing is fetched twice.
 */
export const useGoogleFont = (href: string | null) => {
  React.useEffect(() => {
    if (!href || document.querySelector(`link[data-rcu-font][href="${href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-rcu-font', '');
    document.head.appendChild(link);
  }, [href]);
};

/** Neutral warm-paper light theme (the plugin default). */
const paper: ThemeTokens = {
  pageBg: '#C0B7AF',
  pageBgDeep: '#ADA39B',
  text: '#322824',
  textDim: '#5c524d',
  contrast: '#000000',
  card: 'rgba(255, 255, 255, 0.26)',
  cardBorder: 'rgba(50, 40, 36, 0.22)',
  inputBg: 'rgba(255, 255, 255, 0.42)',
  sunk: 'rgba(50, 40, 36, 0.09)',
  green: '#3f6b52',
  amber: '#8a6a24',
  red: '#8f3a2f',
  mixcloud: '#3f6266',
  soundcloud: '#8f5a2f',
  buttonText: '#C0B7AF',
  shadow: 'rgba(50, 40, 36, 0.3)',
  shadowSoft: 'rgba(50, 40, 36, 0.16)',
  vinylDark: '#1b1512',
  vinylMid: '#2f2521',
};

/** Dark neon "midnight radio" theme. */
const midnight: ThemeTokens = {
  pageBg: '#150b2a',
  pageBgDeep: '#0d0620',
  text: '#f0e9fb',
  textDim: '#9d92b8',
  contrast: '#ff2e88',
  card: 'rgba(255, 255, 255, 0.05)',
  cardBorder: 'rgba(240, 233, 251, 0.16)',
  inputBg: 'rgba(255, 255, 255, 0.07)',
  sunk: 'rgba(0, 0, 0, 0.3)',
  green: '#4fd08a',
  amber: '#e8bb54',
  red: '#ff5c4d',
  mixcloud: '#52aab4',
  soundcloud: '#ff7733',
  buttonText: '#150b2a',
  shadow: 'rgba(0, 0, 0, 0.5)',
  shadowSoft: 'rgba(255, 46, 136, 0.25)',
  vinylDark: '#07030f',
  vinylMid: '#1e1433',
};

/** Cool neutral light theme. */
const slate: ThemeTokens = {
  pageBg: '#dde3e8',
  pageBgDeep: '#c6cfd6',
  text: '#26313a',
  textDim: '#5b6873',
  contrast: '#0a5c8a',
  card: 'rgba(255, 255, 255, 0.45)',
  cardBorder: 'rgba(38, 49, 58, 0.2)',
  inputBg: 'rgba(255, 255, 255, 0.6)',
  sunk: 'rgba(38, 49, 58, 0.08)',
  green: '#2e7d4f',
  amber: '#9a6d1c',
  red: '#a63a2e',
  mixcloud: '#28707a',
  soundcloud: '#b35f2a',
  buttonText: '#eef2f5',
  shadow: 'rgba(38, 49, 58, 0.28)',
  shadowSoft: 'rgba(38, 49, 58, 0.14)',
  vinylDark: '#161b1f',
  vinylMid: '#2b343b',
};

export const PRESETS: Record<string, { label: string; tokens: ThemeTokens }> = {
  paper: { label: 'Paper (light)', tokens: paper },
  midnight: { label: 'Midnight (dark)', tokens: midnight },
  slate: { label: 'Slate (light)', tokens: slate },
};

export interface ThemeSettings {
  preset: string;
  overrides: Partial<ThemeTokens>;
  /** Key into FONTS. */
  fontFamily: string;
  logoUrl: string | null;
  stationName: string;
}

/** Effective tokens: preset (falling back to paper) + user overrides. */
export const resolveTokens = (theme: Partial<ThemeSettings> | null | undefined): ThemeTokens => ({
  ...(PRESETS[theme?.preset ?? 'paper'] ?? PRESETS.paper).tokens,
  ...pickEditableOverrides(theme?.overrides),
});

/** CSS custom properties for the uploader wrapper. */
export const tokensToCssVars = (tokens: ThemeTokens): Record<string, string> =>
  Object.fromEntries(Object.entries(tokens).map(([key, value]) => [`--rcu-${key}`, value]));

/** Colour vars plus the font var, ready to spread onto a wrapper's style. */
export const themeToCssVars = (
  theme: Partial<ThemeSettings> | null | undefined
): Record<string, string> => ({
  ...tokensToCssVars(resolveTokens(theme)),
  '--rcu-fontFamily': resolveFont(theme).stack,
});
