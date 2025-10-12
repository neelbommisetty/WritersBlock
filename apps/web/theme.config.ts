export type ThemePalette = {
  readonly name: string;
  readonly description: string;
  readonly tokens: {
    readonly background: string;
    readonly foreground: string;
    readonly accent: string;
    readonly muted: string;
    readonly border: string;
    readonly ring: string;
  };
};

export type ThemeFont = {
  readonly cssVariable: `--${string}`;
  readonly label: string;
  readonly fallback: string;
};

export type ThemeConfig = {
  readonly palettes: Record<string, ThemePalette>;
  readonly fonts: Record<string, ThemeFont>;
};

export const themeConfig: ThemeConfig = {
  palettes: {
    parchment: {
      name: 'Parchment',
      description: 'Warm, paper-inspired neutrals tuned for daytime reading.',
      tokens: {
        background: '42 53% 95%',
        foreground: '28 37% 22%',
        accent: '22 72% 52%',
        muted: '38 24% 86%',
        border: '34 20% 78%',
        ring: '22 72% 52%',
      },
    },
    ink: {
      name: 'Ink',
      description: 'High contrast midnight hues optimised for dark mode.',
      tokens: {
        background: '220 26% 10%',
        foreground: '220 13% 88%',
        accent: '24 94% 62%',
        muted: '215 16% 18%',
        border: '215 18% 22%',
        ring: '24 94% 62%',
      },
    },
  },
  fonts: {
    typewriter: {
      label: 'Typewriter',
      cssVariable: '--font-typewriter',
      fallback: "'Courier Prime', monospace",
    },
    calligraphic: {
      label: 'Calligraphic',
      cssVariable: '--font-calligraphic',
      fallback: "'Cormorant Garamond', serif",
    },
  },
};

export type ThemeName = keyof typeof themeConfig.palettes;

/**
 * Add a new palette by extending {@link themeConfig.palettes} and updating globals.css
 * with matching CSS variables (or wiring it through the ThemeProvider value map).
 * Add a new font by appending to {@link themeConfig.fonts} and registering the variable
 * through next/font in layout.tsx.
 */
