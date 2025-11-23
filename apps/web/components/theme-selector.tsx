'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';

import { useStyle, type VisualStyle } from '@/components/style-provider';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export const ThemeSelector = () => {
  const { theme, setTheme } = useTheme();
  const { style, setStyle } = useStyle();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="h-10 w-[200px] animate-pulse rounded-md border border-input bg-muted/10" />
    );
  }

  // Composite key: style-theme
  // theme can be 'light', 'dark', 'system'
  const currentValue = `${style}-${theme}`;

  const handleValueChange = (value: string) => {
    const [newStyle, newTheme] = value.split('-');
    if (['typewriter', 'parchment', 'modern'].includes(newStyle)) {
      setStyle(newStyle as VisualStyle);
    }
    if (['light', 'dark', 'system'].includes(newTheme)) {
      setTheme(newTheme);
    }
  };

  return (
    <Select value={currentValue} onValueChange={handleValueChange}>
      <SelectTrigger className="w-[200px]">
        <SelectValue placeholder="Select theme" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Typewriter</SelectLabel>
          <SelectItem value="typewriter-light">
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4" />
              <span>Typewriter (Light)</span>
            </div>
          </SelectItem>
          <SelectItem value="typewriter-dark">
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4" />
              <span>Typewriter (Dark)</span>
            </div>
          </SelectItem>
          <SelectItem value="typewriter-system">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4" />
              <span>Typewriter (System)</span>
            </div>
          </SelectItem>
        </SelectGroup>
        <SelectGroup>
          <SelectLabel>Parchment</SelectLabel>
          <SelectItem value="parchment-light">
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4" />
              <span>Parchment (Light)</span>
            </div>
          </SelectItem>
          <SelectItem value="parchment-dark">
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4" />
              <span>Parchment (Dark)</span>
            </div>
          </SelectItem>
          <SelectItem value="parchment-system">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4" />
              <span>Parchment (System)</span>
            </div>
          </SelectItem>
        </SelectGroup>
        <SelectGroup>
          <SelectLabel>Modern</SelectLabel>
          <SelectItem value="modern-light">
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4" />
              <span>Modern (Light)</span>
            </div>
          </SelectItem>
          <SelectItem value="modern-dark">
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4" />
              <span>Modern (Dark)</span>
            </div>
          </SelectItem>
          <SelectItem value="modern-system">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4" />
              <span>Modern (System)</span>
            </div>
          </SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  );
};

