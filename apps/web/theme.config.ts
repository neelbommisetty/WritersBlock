export type ColorPalette = {
  readonly light: {
    readonly background: string;
    readonly foreground: string;
    readonly accent: string;
    readonly muted: string;
    readonly border: string;
    readonly ring: string;
    readonly card: string;
    readonly cardForeground: string;
    readonly popover: string;
    readonly popoverForeground: string;
    readonly primary: string;
    readonly primaryForeground: string;
    readonly secondary: string;
    readonly secondaryForeground: string;
    readonly mutedForeground: string;
    readonly accentForeground: string;
    readonly destructive: string;
    readonly destructiveForeground: string;
    readonly input: string;
  };
  readonly dark: {
    readonly background: string;
    readonly foreground: string;
    readonly accent: string;
    readonly muted: string;
    readonly border: string;
    readonly ring: string;
    readonly card: string;
    readonly cardForeground: string;
    readonly popover: string;
    readonly popoverForeground: string;
    readonly primary: string;
    readonly primaryForeground: string;
    readonly secondary: string;
    readonly secondaryForeground: string;
    readonly mutedForeground: string;
    readonly accentForeground: string;
    readonly destructive: string;
    readonly destructiveForeground: string;
    readonly input: string;
  };
};

export type TypographyTokens = {
  readonly body: {
    readonly fontSize: string;
    readonly lineHeight: string;
    readonly fontWeight: string;
    readonly letterSpacing: string;
  };
  readonly heading: {
    readonly fontSize: string;
    readonly lineHeight: string;
    readonly fontWeight: string;
    readonly letterSpacing: string;
  };
  readonly headingLg: {
    readonly fontSize: string;
    readonly lineHeight: string;
    readonly fontWeight: string;
    readonly letterSpacing: string;
  };
  readonly label: {
    readonly fontSize: string;
    readonly lineHeight: string;
    readonly fontWeight: string;
    readonly letterSpacing: string;
  };
  readonly small: {
    readonly fontSize: string;
    readonly lineHeight: string;
    readonly fontWeight: string;
    readonly letterSpacing: string;
  };
};

export type ThemeStyle = {
  readonly name: string;
  readonly description: string;
  readonly radius: string;
  readonly fonts: {
    readonly body: string;
    readonly heading: string;
  };
  readonly typography: TypographyTokens;
  readonly colors: ColorPalette;
};

export type ThemeConfig = {
  readonly styles: Record<'typewriter' | 'parchment' | 'modern', ThemeStyle>;
};

export const themeConfig: ThemeConfig = {
  styles: {
    typewriter: {
      name: 'Typewriter',
      description: 'Classic mechanical feel with monospaced text.',
      radius: '16px',
      fonts: {
        body: 'Courier Prime',
        heading: 'Playfair Display',
      },
      colors: {
        light: {
          background: '0 0% 98%',
          foreground: '0 0% 15%',
          accent: '20 90% 45%',
          muted: '0 0% 92%',
          border: '0 0% 85%',
          ring: '20 90% 45%',
          card: '0 0% 99%',
          cardForeground: '0 0% 15%',
          popover: '0 0% 100%',
          popoverForeground: '0 0% 15%',
          primary: '20 90% 45%',
          primaryForeground: '0 0% 98%',
          secondary: '0 0% 92%',
          secondaryForeground: '0 0% 15%',
          mutedForeground: '0 0% 40%',
          accentForeground: '0 0% 98%',
          destructive: '0 84% 60%',
          destructiveForeground: '0 0% 98%',
          input: '0 0% 85%',
        },
        dark: {
          background: '0 0% 8%',
          foreground: '0 0% 92%',
          accent: '20 95% 55%',
          muted: '0 0% 15%',
          border: '0 0% 20%',
          ring: '20 95% 55%',
          card: '0 0% 10%',
          cardForeground: '0 0% 92%',
          popover: '0 0% 12%',
          popoverForeground: '0 0% 92%',
          primary: '20 95% 55%',
          primaryForeground: '0 0% 8%',
          secondary: '0 0% 15%',
          secondaryForeground: '0 0% 92%',
          mutedForeground: '0 0% 60%',
          accentForeground: '0 0% 8%',
          destructive: '0 84% 60%',
          destructiveForeground: '0 0% 8%',
          input: '0 0% 20%',
        },
      },
      typography: {
        body: {
          fontSize: '1rem',
          lineHeight: '1.75',
          fontWeight: '400',
          letterSpacing: '0',
        },
        heading: {
          fontSize: '1.25rem',
          lineHeight: '1.5',
          fontWeight: '600',
          letterSpacing: '-0.01em',
        },
        headingLg: {
          fontSize: '1.5rem',
          lineHeight: '1.4',
          fontWeight: '700',
          letterSpacing: '-0.02em',
        },
        label: {
          fontSize: '0.875rem',
          lineHeight: '1.5',
          fontWeight: '500',
          letterSpacing: '0',
        },
        small: {
          fontSize: '0.875rem',
          lineHeight: '1.5',
          fontWeight: '400',
          letterSpacing: '0',
        },
      },
    },
    parchment: {
      name: 'Parchment',
      description: 'Old-world literary aesthetic.',
      radius: '4px',
      fonts: {
        body: 'EB Garamond',
        heading: 'Playfair Display',
      },
      colors: {
        light: {
          background: '45 30% 96%',
          foreground: '30 25% 20%',
          accent: '20 75% 50%',
          muted: '45 20% 88%',
          border: '40 15% 78%',
          ring: '20 75% 50%',
          card: '45 30% 98%',
          cardForeground: '30 25% 20%',
          popover: '45 30% 99%',
          popoverForeground: '30 25% 20%',
          primary: '20 75% 50%',
          primaryForeground: '45 30% 96%',
          secondary: '45 20% 88%',
          secondaryForeground: '30 25% 20%',
          mutedForeground: '30 15% 40%',
          accentForeground: '45 30% 96%',
          destructive: '0 70% 50%',
          destructiveForeground: '45 30% 98%',
          input: '40 15% 78%',
        },
        dark: {
          background: '30 20% 12%',
          foreground: '45 15% 88%',
          accent: '20 80% 55%',
          muted: '30 15% 20%',
          border: '30 12% 25%',
          ring: '20 80% 55%',
          card: '30 20% 14%',
          cardForeground: '45 15% 88%',
          popover: '30 20% 16%',
          popoverForeground: '45 15% 88%',
          primary: '20 80% 55%',
          primaryForeground: '30 20% 12%',
          secondary: '30 15% 20%',
          secondaryForeground: '45 15% 88%',
          mutedForeground: '45 10% 65%',
          accentForeground: '30 20% 12%',
          destructive: '0 70% 55%',
          destructiveForeground: '30 20% 12%',
          input: '30 12% 25%',
        },
      },
      typography: {
        body: {
          fontSize: '1.125rem',
          lineHeight: '1.8',
          fontWeight: '400',
          letterSpacing: '0',
        },
        heading: {
          fontSize: '1.5rem',
          lineHeight: '1.4',
          fontWeight: '600',
          letterSpacing: '-0.01em',
        },
        headingLg: {
          fontSize: '1.875rem',
          lineHeight: '1.3',
          fontWeight: '700',
          letterSpacing: '-0.02em',
        },
        label: {
          fontSize: '0.875rem',
          lineHeight: '1.6',
          fontWeight: '400',
          letterSpacing: '0.01em',
        },
        small: {
          fontSize: '0.875rem',
          lineHeight: '1.6',
          fontWeight: '400',
          letterSpacing: '0',
        },
      },
    },
    modern: {
      name: 'Modern',
      description: 'Clean, screen-first minimalism.',
      radius: '8px',
      fonts: {
        body: 'Inter',
        heading: 'Inter',
      },
      colors: {
        light: {
          background: '220 15% 98%',
          foreground: '220 20% 15%',
          accent: '20 100% 55%',
          muted: '220 10% 92%',
          border: '220 12% 85%',
          ring: '20 100% 55%',
          card: '220 15% 99%',
          cardForeground: '220 20% 15%',
          popover: '220 15% 100%',
          popoverForeground: '220 20% 15%',
          primary: '20 100% 55%',
          primaryForeground: '220 15% 98%',
          secondary: '220 10% 92%',
          secondaryForeground: '220 20% 15%',
          mutedForeground: '220 10% 40%',
          accentForeground: '220 15% 98%',
          destructive: '0 84% 60%',
          destructiveForeground: '220 15% 98%',
          input: '220 12% 85%',
        },
        dark: {
          background: '220 25% 10%',
          foreground: '220 15% 92%',
          accent: '20 100% 60%',
          muted: '220 20% 18%',
          border: '220 18% 22%',
          ring: '20 100% 60%',
          card: '220 25% 12%',
          cardForeground: '220 15% 92%',
          popover: '220 25% 14%',
          popoverForeground: '220 15% 92%',
          primary: '20 100% 60%',
          primaryForeground: '220 25% 10%',
          secondary: '220 20% 18%',
          secondaryForeground: '220 15% 92%',
          mutedForeground: '220 10% 65%',
          accentForeground: '220 25% 10%',
          destructive: '0 84% 60%',
          destructiveForeground: '220 25% 10%',
          input: '220 18% 22%',
        },
      },
      typography: {
        body: {
          fontSize: '0.9375rem',
          lineHeight: '1.6',
          fontWeight: '400',
          letterSpacing: '-0.01em',
        },
        heading: {
          fontSize: '1.125rem',
          lineHeight: '1.4',
          fontWeight: '600',
          letterSpacing: '-0.02em',
        },
        headingLg: {
          fontSize: '1.5rem',
          lineHeight: '1.3',
          fontWeight: '600',
          letterSpacing: '-0.03em',
        },
        label: {
          fontSize: '0.8125rem',
          lineHeight: '1.4',
          fontWeight: '500',
          letterSpacing: '0.01em',
        },
        small: {
          fontSize: '0.8125rem',
          lineHeight: '1.5',
          fontWeight: '400',
          letterSpacing: '0',
        },
      },
    },
  },
};
