import { PromptComponentType } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import {
  generatePrompt,
  listComponentOptions,
  PromptServiceError,
  toPromptComponentResponse,
  toPromptResponse
} from '../services/prompt-service';

const promptGenerateSchema = z.object({
  language: z.string().min(2).max(8).default('en'),
  genre_key: z.string().min(1).optional(),
  central_plot_key: z.string().min(1).optional(),
  setting_key: z.string().min(1).optional(),
  use_ai: z.boolean().optional()
});

export const promptsRouter = Router();

promptsRouter.get('/components/:componentType', async (req, res) => {
  const componentTypeResult = z
    .nativeEnum(PromptComponentType)
    .safeParse(req.params.componentType);

  if (!componentTypeResult.success) {
    res.status(400).json({ error: 'Invalid component type' });
    return;
  }

  const languageParam = Array.isArray(req.query.language)
    ? req.query.language[0]
    : req.query.language;
  const language = typeof languageParam === 'string' && languageParam.trim()
    ? languageParam.trim()
    : 'en';

  try {
    const components = await listComponentOptions(language, componentTypeResult.data);
    res.json(components.map(toPromptComponentResponse));
  } catch (error) {
    if (error instanceof PromptServiceError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Failed to list prompt components', error);
    res.status(500).json({ error: 'Failed to list prompt components' });
  }
});

promptsRouter.post('/generate', async (req, res) => {
  const parsed = promptGenerateSchema.safeParse(req.body ?? {});

  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => issue.message).join(', ') || 'Invalid request body';
    res.status(400).json({ error: message });
    return;
  }

  const { language, genre_key, central_plot_key, setting_key, use_ai } = parsed.data;

  try {
    const prompt = await generatePrompt({
      language,
      genreKey: genre_key ?? undefined,
      centralPlotKey: central_plot_key ?? undefined,
      settingKey: setting_key ?? undefined,
      useAI: use_ai ?? false,
      userId: req.user?.id
    });
    res.status(201).json(toPromptResponse(prompt));
  } catch (error) {
    if (error instanceof PromptServiceError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Failed to generate prompt', error);
    res.status(500).json({ error: 'Failed to generate prompt' });
  }
});
