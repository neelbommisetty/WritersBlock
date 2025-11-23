'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type VisualStyle = 'typewriter' | 'parchment' | 'modern';

type StyleContextType = {
  style: VisualStyle;
  setStyle: (style: VisualStyle) => void;
};

const StyleContext = createContext<StyleContextType | undefined>(undefined);

const STORAGE_KEY = 'writersblock-style';
const DEFAULT_STYLE: VisualStyle = 'typewriter';

export const StyleProvider = ({ children }: { readonly children: ReactNode }) => {
  const [style, setStyleState] = useState<VisualStyle>(DEFAULT_STYLE);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as VisualStyle | null;
    if (saved && ['typewriter', 'parchment', 'modern'].includes(saved)) {
      setStyleState(saved);
    }
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.setAttribute('data-style', style);
    localStorage.setItem(STORAGE_KEY, style);
  }, [style, mounted]);

  const setStyle = (newStyle: VisualStyle) => {
    setStyleState(newStyle);
  };

  // Prevent hydration mismatch by not rendering style attributes until mounted,
  // or accept initial flash. To avoid flash, we might want to script injection,
  // but for now we'll rely on effect.
  // Actually, let's apply the default immediately if we can, but next-themes handles class.
  // We'll just let the effect handle it.

  return (
    <StyleContext.Provider value={{ style, setStyle }}>
      {children}
    </StyleContext.Provider>
  );
};

export const useStyle = () => {
  const context = useContext(StyleContext);
  if (context === undefined) {
    throw new Error('useStyle must be used within a StyleProvider');
  }
  return context;
};

