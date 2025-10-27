import { z } from 'zod';

export const NoveltySchema = z.enum(['traditional', 'novel']);

export const GenreSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
  })
  .strict();

export const PlotPointSchema = z
  .object({
    id: z.string(),
    plotPoint: z.string(),
    premise: z.string(),
    conflict: z.string(),
    novelty: NoveltySchema,
  })
  .strict();

export const WorldSettingSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    worldTime: z.string(),
    scale: z.string(),
    worldType: z.string(),
    novelty: NoveltySchema,
  })
  .strict();

export const GenresFileSchema = z.object({
  genres: z.array(GenreSchema),
});

export const PlotPointsFileSchema = z.object({
  plotPoints: z.array(PlotPointSchema),
});

export const WorldSettingsFileSchema = z.object({
  worldSettings: z.array(WorldSettingSchema),
});

export type Genre = z.infer<typeof GenreSchema>;
export type PlotPoint = z.infer<typeof PlotPointSchema>;
export type WorldSetting = z.infer<typeof WorldSettingSchema>;
export type NoveltyType = z.infer<typeof NoveltySchema>;

export interface StorySparkCatalogs {
  genres: Genre[];
  plotPoints: PlotPoint[];
  settings: WorldSetting[];
}
