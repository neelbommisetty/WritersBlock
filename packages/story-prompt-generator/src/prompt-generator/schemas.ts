import { z } from 'zod';

const GenreSchema = z.object({
  id: z.string().min(1).optional(),
  genre: z.string().min(1, 'Genre label is required'),
  name: z.string().min(1).optional(),
  subgenre: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  voiceHints: z.array(z.string().min(1)).nonempty().optional(),
  motifs: z.array(z.string().min(1)).nonempty().optional(),
});

const PlotPointSchema = z.object({
  id: z.string().min(1, 'Plot point id is required'),
  plotPoint: z.string().min(1, 'Plot point name is required'),
  premise: z.string().min(1, 'Premise is required'),
  conflict: z.string().min(1, 'Conflict is required'),
  stakes: z.string().min(1).optional(),
  novelty: z.enum(['traditional', 'novel']),
});

const WorldSettingSchema = z.object({
  id: z.string().min(1).optional(),
  setting: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  description: z.string().min(1, 'Setting description is required'),
  worldTime: z.string().min(1, 'World time is required'),
  scale: z.string().min(1, 'Scale is required'),
  worldType: z.string().min(1, 'World type is required'),
  texture: z.array(z.string().min(1)).nonempty().optional(),
  placeKeywords: z.array(z.string().min(1)).nonempty().optional(),
  worldRulesBlurb: z.string().min(1).optional(),
});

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
