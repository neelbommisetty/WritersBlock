import { z } from 'zod';

export const NoveltySchema = z.enum(['traditional', 'novel']);

export const GenreSubgenreSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string().optional(),
  })
  .catchall(z.unknown());

export const GenreSchema = z
  .object({
    id: z.string().optional(),
    genre: z.string().optional(),
    name: z.string().optional(),
    subgenre: z.string().optional(),
    subgenres: z.array(z.union([z.string(), GenreSubgenreSchema])).optional(),
    description: z.string().optional(),
    voiceHints: z.array(z.string()).optional(),
    motifs: z.array(z.string()).optional(),
  })
  .catchall(z.unknown());

export const PlotPointSchema = z
  .object({
    id: z.string(),
    plotPoint: z.string(),
    premise: z.string(),
    conflict: z.string(),
    novelty: NoveltySchema,
    stakes: z.string().optional(),
  })
  .catchall(z.unknown());

export const WorldSettingSchema = z
  .object({
    id: z.string().optional(),
    setting: z.string().optional(),
    name: z.string().optional(),
    description: z.string(),
    worldTime: z.string(),
    scale: z.string(),
    worldType: z.string(),
    novelty: NoveltySchema.optional(),
    texture: z.array(z.string()).optional(),
    placeKeywords: z.array(z.string()).optional(),
    worldRulesBlurb: z.string().optional(),
  })
  .catchall(z.unknown());

export const GenresFileSchema = z.object({
  genres: z.array(GenreSchema),
});

export const PlotPointsFileSchema = z.object({
  plotPoints: z.array(PlotPointSchema),
});

export const WorldSettingsFileSchema = z.object({
  worldSettings: z.array(WorldSettingSchema),
});

export type GenreSubgenre = z.infer<typeof GenreSubgenreSchema>;
export type Genre = z.infer<typeof GenreSchema>;
export type PlotPoint = z.infer<typeof PlotPointSchema>;
export type WorldSetting = z.infer<typeof WorldSettingSchema>;
export type NoveltyType = z.infer<typeof NoveltySchema>;

export interface PromptCatalogs {
  genres: Genre[];
  plotPoints: PlotPoint[];
  settings: WorldSetting[];
}
