import express from 'express';
import type { Express, RequestHandler } from 'express';
import { generatePromptBatch, render_prompt } from '@writers-block/prompt-core';
import type {
  Genre,
  PlotPoint,
  PromptBatchMode,
  PromptBatchOptions,
  WorldSetting,
} from '@writers-block/prompt-core';

import type { BulkPromptResponse, PromptResponse } from './types.ts';

import {
  findGenreById,
  findPlotPointById,
  findSettingById,
  getCatalogs,
  type PromptCatalogs,
} from './catalog.ts';

interface BulkPromptRequestBody {
  genreIds?: unknown;
  plotPointIds?: unknown;
  settingIds?: unknown;
  count?: unknown;
  seed?: unknown;
  mode?: unknown;
}

export const MAX_PROMPT_BATCH_SIZE = 1_000;

function firstQueryValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    const first = value.find((entry): entry is string => typeof entry === 'string');
    return first;
  }

  return undefined;
}

function parseOptionalInteger(value: unknown): number | undefined {
  if (typeof value === 'undefined' || value === null) {
    return undefined;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      return undefined;
    }

    return value;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return undefined;
    }

    const integerPattern = /^[+-]?\d+$/;
    if (!integerPattern.test(trimmed)) {
      return undefined;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
      return undefined;
    }

    return parsed;
  }

  return undefined;
}

function ensurePositiveInteger(value: number | undefined): number | undefined {
  if (typeof value !== 'number') {
    return undefined;
  }

  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    return undefined;
  }

  return value;
}

function resolveByIds<T extends { id?: string }>(items: T[], ids?: string[]): { result: T[]; missing: string[] } {
  if (!ids || ids.length === 0) {
    return { result: items, missing: [] };
  }

  const lookup = new Map<string, T>();
  for (const item of items) {
    if (typeof item.id === 'string') {
      lookup.set(item.id, item);
    }
  }

  const result: T[] = [];
  const missing: string[] = [];

  for (const id of ids) {
    const trimmed = typeof id === 'string' ? id.trim() : '';
    if (!trimmed) {
      continue;
    }

    const match = lookup.get(trimmed);
    if (match) {
      result.push(match);
    } else {
      missing.push(trimmed);
    }
  }

  return { result, missing };
}

function createPromptResponse(item: {
  genre: Genre;
  plotPoint: PlotPoint;
  setting: WorldSetting;
  prompt: string;
  seed: number;
}): PromptResponse {
  return {
    prompt: item.prompt,
    seed: item.seed,
    genre: item.genre,
    plotPoint: item.plotPoint,
    setting: item.setting,
  };
}

function normaliseSeed(seed?: number): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed);
  }

  return Math.floor(Math.random() * 1_000_000_000);
}

interface IdListParseResult {
  ids?: string[];
  invalid: boolean;
}

function parseIdList(value: unknown): IdListParseResult {
  if (typeof value === 'undefined' || value === null) {
    return { ids: undefined, invalid: false };
  }

  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const entry of value) {
      if (typeof entry === 'string') {
        parts.push(...entry.split(','));
      } else if (entry === null || typeof entry === 'undefined') {
        continue;
      } else {
        return { ids: undefined, invalid: true };
      }
    }

    const ids = parts.map((part) => part.trim()).filter((part) => part.length > 0);
    return { ids: ids.length > 0 ? ids : undefined, invalid: false };
  }

  if (typeof value === 'string') {
    const ids = value
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    return { ids: ids.length > 0 ? ids : undefined, invalid: false };
  }

  return { ids: undefined, invalid: true };
}

function validateBulkRequestBody(body: BulkPromptRequestBody, catalogs: PromptCatalogs) {
  const genreIds = parseIdList(body.genreIds);
  if (genreIds.invalid) {
    return { error: { code: 'INVALID_FILTER', field: 'genreIds' as const }, selections: null } as const;
  }

  const plotPointIds = parseIdList(body.plotPointIds);
  if (plotPointIds.invalid) {
    return {
      error: { code: 'INVALID_FILTER', field: 'plotPointIds' as const },
      selections: null,
    } as const;
  }

  const settingIds = parseIdList(body.settingIds);
  if (settingIds.invalid) {
    return {
      error: { code: 'INVALID_FILTER', field: 'settingIds' as const },
      selections: null,
    } as const;
  }

  const genresSelection = resolveByIds(catalogs.genres, genreIds.ids);
  const plotPointsSelection = resolveByIds(catalogs.plotPoints, plotPointIds.ids);
  const settingsSelection = resolveByIds(catalogs.settings, settingIds.ids);

  const missing: { field: string; values: string[] }[] = [];
  if (genresSelection.missing.length > 0) {
    missing.push({ field: 'genreIds', values: genresSelection.missing });
  }
  if (plotPointsSelection.missing.length > 0) {
    missing.push({ field: 'plotPointIds', values: plotPointsSelection.missing });
  }
  if (settingsSelection.missing.length > 0) {
    missing.push({ field: 'settingIds', values: settingsSelection.missing });
  }

  if (missing.length > 0) {
    return { error: { code: 'CATALOG_NOT_FOUND', missing }, selections: null } as const;
  }

  if (genresSelection.result.length === 0) {
    return { error: { code: 'EMPTY_CATALOG', field: 'genres' }, selections: null } as const;
  }
  if (plotPointsSelection.result.length === 0) {
    return { error: { code: 'EMPTY_CATALOG', field: 'plotPoints' }, selections: null } as const;
  }
  if (settingsSelection.result.length === 0) {
    return { error: { code: 'EMPTY_CATALOG', field: 'settings' }, selections: null } as const;
  }

  return {
    error: null,
    selections: {
      genres: genresSelection.result,
      plotPoints: plotPointsSelection.result,
      settings: settingsSelection.result,
    },
  } as const;
}

type BatchOptionsResult =
  | { success: true; options: PromptBatchOptions }
  | { success: false; error: string };

function validateBatchOptions(body: BulkPromptRequestBody): BatchOptionsResult {
  const hasSeed = Object.prototype.hasOwnProperty.call(body, 'seed');
  const parsedSeed = parseOptionalInteger(body.seed);
  if (hasSeed && typeof body.seed !== 'undefined' && parsedSeed === undefined) {
    return { success: false, error: "Invalid 'seed' value. Expected a number." };
  }

  const hasCount = Object.prototype.hasOwnProperty.call(body, 'count');
  const parsedCountRaw = parseOptionalInteger(body.count);
  if (hasCount && typeof body.count !== 'undefined' && parsedCountRaw === undefined) {
    return {
      success: false,
      error: "Invalid 'count' value. Expected a non-negative integer.",
    };
  }

  const parsedCount = ensurePositiveInteger(parsedCountRaw);
  if (hasCount && parsedCountRaw !== undefined && parsedCount === undefined) {
    return {
      success: false,
      error: "Invalid 'count' value. Expected a non-negative integer.",
    };
  }

  let mode: PromptBatchMode | undefined;
  if (typeof body.mode === 'string') {
    if (body.mode === 'cartesian' || body.mode === 'random') {
      mode = body.mode;
    } else {
      return {
        success: false,
        error: "Invalid 'mode' value. Supported modes are 'random' and 'cartesian'.",
      };
    }
  } else if (typeof body.mode !== 'undefined') {
    return {
      success: false,
      error: "Invalid 'mode' value. Supported modes are 'random' and 'cartesian'.",
    };
  }

  return {
    success: true,
    options: {
      seed: parsedSeed,
      count: parsedCount,
      mode,
    },
  };
}

function determineEffectiveBatchSize(
  selections: PromptCatalogs,
  options: PromptBatchOptions,
): number {
  const mode: PromptBatchMode = options.mode ?? 'random';
  const requestedCount =
    typeof options.count === 'number' && Number.isFinite(options.count)
      ? Math.max(0, Math.trunc(options.count))
      : undefined;

  if (mode === 'cartesian') {
    const total =
      selections.genres.length *
      selections.plotPoints.length *
      selections.settings.length;

    if (total <= 0) {
      return 0;
    }

    if (typeof requestedCount === 'number') {
      return Math.min(requestedCount, total);
    }

    return total;
  }

  if (typeof requestedCount === 'number') {
    return requestedCount;
  }

  const fallback = Math.max(
    selections.genres.length,
    selections.plotPoints.length,
    selections.settings.length,
  );

  return fallback > 0 ? fallback : 0;
}

function ensureBatchWithinLimit(
  selections: PromptCatalogs,
  options: PromptBatchOptions,
): { ok: true; count: number } | { ok: false; count: number } {
  const effectiveCount = determineEffectiveBatchSize(selections, options);
  if (effectiveCount > MAX_PROMPT_BATCH_SIZE) {
    return { ok: false, count: effectiveCount };
  }

  return { ok: true, count: effectiveCount };
}

export function createApp(): Express {
  const app = express();
  app.use(express.json());

  const catalogs = getCatalogs();

  const getPromptHandler: RequestHandler = (req, res) => {
    const genreId = firstQueryValue(req.query.genreId);
    const plotPointId = firstQueryValue(req.query.plotPointId);
    const settingId = firstQueryValue(req.query.settingId);
    const rawSeed = firstQueryValue(req.query.seed);
    const seedQuery = parseOptionalInteger(rawSeed);

    if (typeof rawSeed === 'string' && rawSeed.trim().length > 0 && typeof seedQuery === 'undefined') {
      return res.status(400).json({ error: "Invalid 'seed' query parameter. Expected a number." });
    }

    if (!genreId || !plotPointId || !settingId) {
      return res.status(400).json({
        error: 'Missing required query parameters: genreId, plotPointId, and settingId are required.',
      });
    }

    const genre = findGenreById(genreId);
    if (!genre) {
      return res.status(404).json({ error: `Genre with id \"${genreId}\" was not found.` });
    }

    const plotPoint = findPlotPointById(plotPointId);
    if (!plotPoint) {
      return res.status(404).json({ error: `Plot point with id \"${plotPointId}\" was not found.` });
    }

    const setting = findSettingById(settingId);
    if (!setting) {
      return res.status(404).json({ error: `Setting with id \"${settingId}\" was not found.` });
    }

    const seed = normaliseSeed(seedQuery);
    const prompt = render_prompt(genre, plotPoint, setting, seed);

    const response: PromptResponse = createPromptResponse({
      genre,
      plotPoint,
      setting,
      prompt,
      seed,
    });

    return res.json(response);
  };

  const randomPromptHandler: RequestHandler = (req, res) => {
    const genreId = firstQueryValue(req.query.genreId);
    const plotPointId = firstQueryValue(req.query.plotPointId);
    const settingId = firstQueryValue(req.query.settingId);
    const rawSeed = firstQueryValue(req.query.seed);
    const seed = parseOptionalInteger(rawSeed);

    if (typeof rawSeed === 'string' && rawSeed.trim().length > 0 && typeof seed === 'undefined') {
      return res.status(400).json({ error: "Invalid 'seed' query parameter. Expected a number." });
    }

    const genreSelection = resolveByIds(catalogs.genres, genreId ? [genreId] : undefined);
    if (genreSelection.missing.length > 0) {
      return res
        .status(404)
        .json({ error: `Genre with id \"${genreSelection.missing[0]}\" was not found.` });
    }

    const plotPointSelection = resolveByIds(catalogs.plotPoints, plotPointId ? [plotPointId] : undefined);
    if (plotPointSelection.missing.length > 0) {
      return res
        .status(404)
        .json({ error: `Plot point with id \"${plotPointSelection.missing[0]}\" was not found.` });
    }

    const settingSelection = resolveByIds(catalogs.settings, settingId ? [settingId] : undefined);
    if (settingSelection.missing.length > 0) {
      return res
        .status(404)
        .json({ error: `Setting with id \"${settingSelection.missing[0]}\" was not found.` });
    }

    if (genreSelection.result.length === 0 || plotPointSelection.result.length === 0 || settingSelection.result.length === 0) {
      return res.status(400).json({
        error: 'Catalogs are empty. Please ensure genres, plot points, and settings are available.',
      });
    }

    const [item] = generatePromptBatch(
      {
        genres: genreSelection.result,
        plotPoints: plotPointSelection.result,
        settings: settingSelection.result,
      },
      {
        count: 1,
        seed: seed,
        mode: 'random',
      },
    );

    if (!item) {
      return res.status(500).json({ error: 'Unable to generate prompt from the supplied catalogs.' });
    }

    const response = createPromptResponse(item);
    return res.json(response);
  };

  const bulkPromptsHandler: RequestHandler = (req, res) => {
    const body = req.body as BulkPromptRequestBody | undefined;
    const safeBody: BulkPromptRequestBody = body && typeof body === 'object' ? body : {};

    const selectionsResult = validateBulkRequestBody(safeBody, catalogs);
    if (selectionsResult.error) {
      const { error } = selectionsResult;
      if (error.code === 'CATALOG_NOT_FOUND') {
        return res.status(404).json({
          error: 'One or more catalog IDs could not be resolved.',
          details: error.missing,
        });
      }

      if (error.code === 'INVALID_FILTER') {
        return res.status(400).json({
          error: `Invalid ${error.field} payload. Supply a comma-separated string or array of strings.`,
        });
      }

      return res.status(400).json({
        error: `The ${error.field} catalog is empty. Please provide valid IDs or populate the catalog.`,
      });
    }

    const batchOptions = validateBatchOptions(safeBody);
    if (!batchOptions.success) {
      return res.status(400).json({ error: batchOptions.error });
    }

    const batchLimit = ensureBatchWithinLimit(selectionsResult.selections, batchOptions.options);
    if (!batchLimit.ok) {
      return res.status(400).json({
        error: `Requested batch size exceeds the maximum allowed (${MAX_PROMPT_BATCH_SIZE}). Reduce the 'count' value or narrow your catalog filters.`,
      });
    }

    const batch = generatePromptBatch(selectionsResult.selections, batchOptions.options);

    const response: BulkPromptResponse = {
      prompts: batch.map((item) => createPromptResponse(item)),
      meta: {
        count: batch.length,
        mode: batchOptions.options.mode ?? 'random',
        seed:
          typeof batchOptions.options.seed === 'number'
            ? Math.trunc(batchOptions.options.seed)
            : null,
      },
    };

    return res.json(response);
  };

  const bulkRandomPromptsHandler: RequestHandler = (req, res) => {
    const body = req.body as BulkPromptRequestBody | undefined;
    const safeBody: BulkPromptRequestBody = body && typeof body === 'object' ? body : {};

    const selectionsResult = validateBulkRequestBody(safeBody, catalogs);
    if (selectionsResult.error) {
      const { error } = selectionsResult;
      if (error.code === 'CATALOG_NOT_FOUND') {
        return res.status(404).json({
          error: 'One or more catalog IDs could not be resolved.',
          details: error.missing,
        });
      }

      if (error.code === 'INVALID_FILTER') {
        return res.status(400).json({
          error: `Invalid ${error.field} payload. Supply a comma-separated string or array of strings.`,
        });
      }

      return res.status(400).json({
        error: `The ${error.field} catalog is empty. Please provide valid IDs or populate the catalog.`,
      });
    }

    const batchOptions = validateBatchOptions(safeBody);
    if (!batchOptions.success) {
      return res.status(400).json({ error: batchOptions.error });
    }

    if (batchOptions.options.mode === 'cartesian') {
      return res.status(400).json({
        error: "Invalid 'mode' value. Bulk random prompts only support the 'random' sampling strategy.",
      });
    }

    const randomOptions: PromptBatchOptions = {
      ...batchOptions.options,
      count: batchOptions.options.count ?? 1,
      mode: 'random',
    };

    const batchLimit = ensureBatchWithinLimit(selectionsResult.selections, randomOptions);
    if (!batchLimit.ok) {
      return res.status(400).json({
        error: `Requested batch size exceeds the maximum allowed (${MAX_PROMPT_BATCH_SIZE}). Reduce the 'count' value or narrow your catalog filters.`,
      });
    }

    const batch = generatePromptBatch(selectionsResult.selections, randomOptions);

    const response: BulkPromptResponse = {
      prompts: batch.map((item) => createPromptResponse(item)),
      meta: {
        count: batch.length,
        mode: 'random',
        seed:
          typeof batchOptions.options.seed === 'number'
            ? Math.trunc(batchOptions.options.seed)
            : null,
      },
    };

    return res.json(response);
  };

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/prompt', getPromptHandler);
  app.get('/random-prompt', randomPromptHandler);
  app.post('/prompts/bulk', bulkPromptsHandler);
  app.post('/prompts/random-bulk', bulkRandomPromptsHandler);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found.' });
  });

  return app;
}
