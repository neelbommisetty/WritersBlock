import { z } from 'zod';

export const PromptRequestSchema = z.object({
  genreId: z.string().min(1, 'genreId is required'),
  plotPointId: z.string().min(1, 'plotPointId is required'),
  worldSettingId: z.string().min(1, 'worldSettingId is required'),
  includeHint: z.boolean().default(true),
});

export type PromptRequestBody = z.input<typeof PromptRequestSchema>;
export type ValidatedPromptRequestBody = z.infer<typeof PromptRequestSchema>;
