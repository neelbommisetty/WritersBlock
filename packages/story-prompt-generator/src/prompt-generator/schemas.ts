import { z } from 'zod';

const GenreSchema = z
  .object({
    id: z.string().min(1, 'Genre id is required'),
    name: z.string().min(1, 'Genre name is required'),
    description: z.string().min(1, 'Genre description is required'),
  })
  .strict();

const PlotPointSchema = z.object({
  id: z.string().min(1, 'Plot point id is required'),
  plotPoint: z.string().min(1, 'Plot point name is required'),
  premise: z.string().min(1, 'Premise is required'),
  conflict: z.string().min(1, 'Conflict is required'),
  novelty: z.enum(['traditional', 'novel']),
});

const WorldSettingSchema = z
  .object({
    id: z.string().min(1, 'World setting id is required'),
    name: z.string().min(1, 'World setting name is required'),
    description: z.string().min(1, 'Setting description is required'),
    worldTime: z.string().min(1, 'World time is required'),
    scale: z.string().min(1, 'Scale is required'),
    worldType: z.string().min(1, 'World type is required'),
    novelty: z.enum(['traditional', 'novel']),
  })
  .strict();

export const PromptGenInput = z
  .object({
    genre: GenreSchema,
    plotPoint: PlotPointSchema,
    setting: WorldSettingSchema,
    creativity: z.enum(['grounded', 'balanced', 'experimental']).default('balanced'),
    perspective: z.enum(['first', 'second', 'third']).default('third'),
    audience: z.string().min(3).max(140).optional(),
    includeHint: z.boolean().default(true),
    temperature: z.number().min(0).max(2).optional(),
  })
  .strict();

export const PromptGenOutput = z
  .object({
    title: z.string().min(1),
    prompt: z.string().min(1),
    hint: z.string().min(1),
  })
  .strict();

export type PromptGenInputType = z.infer<typeof PromptGenInput>;
export type PromptGenOutputType = z.infer<typeof PromptGenOutput>;
