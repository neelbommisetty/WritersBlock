import { z } from 'zod';

export const StorySparkRequestSchema = z.object({
  genreId: z.string().min(1, 'genreId is required'),
  plotPointId: z.string().min(1, 'plotPointId is required'),
  worldSettingId: z.string().min(1, 'worldSettingId is required'),
  includeHint: z.boolean().default(true),
});

export type StorySparkRequestBody = z.input<typeof StorySparkRequestSchema>;
export type ValidatedStorySparkRequestBody = z.infer<typeof StorySparkRequestSchema>;
