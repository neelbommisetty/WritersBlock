export interface GenreSubgenre {
  id: string;
  name: string;
  description?: string;
  [key: string]: unknown;
}

export interface Genre {
  id?: string;
  genre?: string;
  name?: string;
  subgenre?: string;
  subgenres?: (string | GenreSubgenre)[];
  description?: string;
  voiceHints?: string[];
  motifs?: string[];
  [key: string]: unknown;
}

export type NoveltyType = 'traditional' | 'novel';

export interface PlotPoint {
  id: string;
  plotPoint: string;
  premise: string;
  conflict: string;
  novelty: NoveltyType;
  stakes?: string;
  [key: string]: unknown;
}

export interface WorldSetting {
  id?: string;
  setting?: string;
  name?: string;
  description: string;
  worldTime: string;
  scale: string;
  worldType: string;
  texture?: string[];
  placeKeywords?: string[];
  worldRulesBlurb?: string;
  [key: string]: unknown;
}

export interface RenderOptions {
  seed?: number;
}
