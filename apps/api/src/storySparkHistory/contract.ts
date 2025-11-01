import { z } from 'zod';

export const UpdateStorySparkHistorySchema = z
  .object({
    isFavorite: z.boolean().optional(),
  })
  .refine((value) => value.isFavorite !== undefined, 'At least one field must be provided.');

