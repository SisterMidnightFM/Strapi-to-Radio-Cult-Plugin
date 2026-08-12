/**
 * Uploader page theme system. A theme is a flat map of colour tokens; presets
 * provide complete maps and the settings page lets users override any token
 * (plus set a logo). Tokens are applied as CSS custom properties (--rcu-*) on
 * the uploader page wrapper.
 */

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

export const TOKEN_LABELS: Record<keyof ThemeTokens, string> = {
  pageBg: 'Page background',
  pageBgDeep: 'Page background (gradient end)',
  text: 'Text',
  textDim: 'Secondary text',
  contrast: 'Contrast (headings/buttons gradient)',
  card: 'Card background',
  cardBorder: 'Borders',
  inputBg: 'Input background',
  sunk: 'Sunken areas (log, progress track)',
  green: 'Success',
  amber: 'Warning',
  red: 'Error',
  mixcloud: 'Mixcloud accent',
  soundcloud: 'SoundCloud accent',
  buttonText: 'Button text',
  shadow: 'Shadow (strong)',
  shadowSoft: 'Shadow (soft) / focus ring',
  vinylDark: 'Vinyl (dark groove)',
  vinylMid: 'Vinyl (light groove)',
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
  logoUrl: string | null;
  stationName: string;
}

/** Effective tokens: preset (falling back to paper) + user overrides. */
export const resolveTokens = (theme: Partial<ThemeSettings> | null | undefined): ThemeTokens => ({
  ...(PRESETS[theme?.preset ?? 'paper'] ?? PRESETS.paper).tokens,
  ...(theme?.overrides ?? {}),
});

/** CSS custom properties for the uploader wrapper. */
export const tokensToCssVars = (tokens: ThemeTokens): Record<string, string> =>
  Object.fromEntries(Object.entries(tokens).map(([key, value]) => [`--rcu-${key}`, value]));
