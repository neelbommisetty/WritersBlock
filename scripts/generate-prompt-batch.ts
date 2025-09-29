#!/usr/bin/env node
import type {
  Genre,
  PlotPoint,
  WorldSetting,
} from '../packages/prompt-core/src/types';
import type {
  PromptBatchItem,
  PromptBatchMode,
  PromptBatchOptions,
  PromptBatchSource,
} from '../packages/prompt-core/src/batch';

import { readFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

type OutputFormat = 'table' | 'jsonl' | 'csv';

type PromptCoreModule = Pick<
  typeof import('../packages/prompt-core/src/index'),
  'generatePromptBatch' | 'getGenreLabel' | 'getSettingLabel'
>;

type CliOptions = {
  count?: number;
  seed?: number;
  mode?: PromptBatchMode;
  format: OutputFormat;
};

type LabelHelpers = Pick<
  typeof import('../packages/prompt-core/src/utils'),
  'getGenreLabel' | 'getSettingLabel'
>;

async function loadCatalog<T>(relativePath: string): Promise<T> {
  const absolutePath = resolve(__dirname, '..', relativePath);
  const raw = await readFile(absolutePath, 'utf-8');
  return JSON.parse(raw) as T;
}

function parseNumber(value: string, optionName: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Expected a numeric value for ${optionName}, received "${value}".`);
  }
  return parsed;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { format: 'table' };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    }

    if (arg === '--count' || arg === '--limit') {
      const next = argv[++index];
      if (!next) {
        throw new Error(`${arg} expects a numeric value.`);
      }
      options.count = parseNumber(next, arg);
      continue;
    }

    if (arg === '--seed') {
      const next = argv[++index];
      if (!next) {
        throw new Error('--seed expects a numeric value.');
      }
      options.seed = parseNumber(next, '--seed');
      continue;
    }

    if (arg === '--mode') {
      const next = argv[++index];
      if (!next || (next !== 'random' && next !== 'cartesian')) {
        throw new Error('--mode expects either "random" or "cartesian".');
      }
      options.mode = next;
      continue;
    }

    if (arg === '--format') {
      const next = argv[++index];
      if (!next || (next !== 'table' && next !== 'jsonl' && next !== 'csv')) {
        throw new Error('--format expects one of "table", "jsonl", or "csv".');
      }
      options.format = next;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function printHelp(): void {
  console.log(`Generate a batch of WritersBlock prompts for manual review.\n\n` +
    `Usage: npm run generate:prompts [-- --count <n>] [--seed <n>] [--mode random|cartesian] [--format table|jsonl|csv]\n\n` +
    `Options:\n` +
    `  --count, --limit   Number of prompts to produce (mode-specific defaults apply).\n` +
    `  --seed             Deterministic seed used for sampling and prompt rendering.\n` +
    `  --mode             Sampling mode: random (default) or cartesian.\n` +
    `  --format           Output format: table (default), jsonl, or csv.\n` +
    `  -h, --help         Show this help message.\n`);
}

function escapeCsv(value: string): string {
  if (!/[",\n]/.test(value)) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}

function printTable(batch: PromptBatchItem[], helpers: LabelHelpers): void {
  console.log(`# WritersBlock prompt batch (${batch.length} prompts)`);
  for (const item of batch) {
    const genreLabel = helpers.getGenreLabel(item.genre);
    const plotLabel = item.plotPoint.plotPoint ?? item.plotPoint.id ?? 'Plot point';
    const settingLabel = helpers.getSettingLabel(item.setting);

    console.log(`\n## ${item.index + 1}. ${plotLabel}`);
    console.log(`- Genre: ${genreLabel}`);
    console.log(`- Setting: ${settingLabel}`);
    console.log(`- Seed: ${item.seed}`);
    console.log('\n' + item.prompt + '\n');
  }
}

function printJsonl(batch: PromptBatchItem[], helpers: LabelHelpers): void {
  for (const item of batch) {
    const payload = {
      index: item.index,
      seed: item.seed,
      genreId: item.genre.id ?? null,
      genreLabel: helpers.getGenreLabel(item.genre),
      plotPointId: item.plotPoint.id,
      plotPoint: item.plotPoint.plotPoint,
      settingId: item.setting.id ?? null,
      settingLabel: helpers.getSettingLabel(item.setting),
      prompt: item.prompt,
    };
    console.log(JSON.stringify(payload));
  }
}

function printCsv(batch: PromptBatchItem[], helpers: LabelHelpers): void {
  console.log('index,seed,genre,plotPoint,setting,prompt');
  for (const item of batch) {
    const row = [
      String(item.index),
      String(item.seed),
      helpers.getGenreLabel(item.genre),
      item.plotPoint.plotPoint ?? item.plotPoint.id ?? '',
      helpers.getSettingLabel(item.setting),
      item.prompt,
    ].map((value) => escapeCsv(value.replace(/\s+/g, ' ').trim()));
    console.log(row.join(','));
  }
}

function runPromptCoreBuild(): void {
  execSync('npm run build -w prompt-core', {
    stdio: 'inherit',
    cwd: resolve(__dirname, '..'),
  });
}

async function main() {
  try {
    const options = parseArgs(process.argv.slice(2));

    const [genreCatalog, plotPointCatalog, settingCatalog] = await Promise.all([
      loadCatalog<{ genres?: Genre[] }>('data/presets/genres.json'),
      loadCatalog<{ plotPoints?: PlotPoint[] }>('data/presets/plot-points.json'),
      loadCatalog<{ worldSettings?: WorldSetting[] }>('data/presets/world-settings.json'),
    ]);

    const genres = genreCatalog.genres ?? [];
    const plotPoints = plotPointCatalog.plotPoints ?? [];
    const settings = settingCatalog.worldSettings ?? [];

    const batchOptions: PromptBatchOptions = {
      count: options.count,
      seed: options.seed,
      mode: options.mode,
    };

    const distIndexPath = resolve(__dirname, '..', 'packages/prompt-core/dist/index.js');
    runPromptCoreBuild();
    const moduleSpecifier = `${distIndexPath}?update=${Date.now()}`;
    const coreModule = (await import(moduleSpecifier)) as PromptCoreModule;
    const { generatePromptBatch, getGenreLabel, getSettingLabel } = coreModule;

    const batch = generatePromptBatch({ genres, plotPoints, settings }, batchOptions);

    if (batch.length === 0) {
      console.warn('No prompts generated. Ensure the preset catalogs contain entries.');
      return;
    }

    const helpers: LabelHelpers = { getGenreLabel, getSettingLabel };

    if (options.format === 'jsonl') {
      printJsonl(batch, helpers);
    } else if (options.format === 'csv') {
      printCsv(batch, helpers);
    } else {
      printTable(batch, helpers);
    }
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

await main();
