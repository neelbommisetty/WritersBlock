import { promises as fs } from 'node:fs';
import type { Stats } from 'node:fs';
import path from 'node:path';
import { PromptComponentType } from '@prisma/client';
import { prisma } from '../src/prisma';

interface PromptFileData {
  language?: string;
  genres?: Record<string, string>;
  central_plots?: Record<string, string>;
  settings?: Record<string, string>;
}

interface PromptComponentSeed {
  language: string;
  componentType: PromptComponentType;
  componentKey: string;
  text: string;
}

const PROMPT_DATA_DIR = path.resolve(
  __dirname,
  '../../backend/app/data/prompts',
);

async function readPromptFile(filePath: string): Promise<PromptFileData | null> {
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(content) as PromptFileData;
  } catch (error) {
    console.error(`Failed to read prompt file at ${filePath}:`, error);
    return null;
  }
}

function toSeedRecords(data: PromptFileData): PromptComponentSeed[] {
  const language = data.language ?? 'en';
  const seeds: PromptComponentSeed[] = [];

  if (data.genres) {
    for (const [componentKey, text] of Object.entries(data.genres)) {
      seeds.push({
        language,
        componentType: PromptComponentType.genre,
        componentKey,
        text,
      });
    }
  }

  if (data.central_plots) {
    for (const [componentKey, text] of Object.entries(data.central_plots)) {
      seeds.push({
        language,
        componentType: PromptComponentType.central_plot,
        componentKey,
        text,
      });
    }
  }

  if (data.settings) {
    for (const [componentKey, text] of Object.entries(data.settings)) {
      seeds.push({
        language,
        componentType: PromptComponentType.setting,
        componentKey,
        text,
      });
    }
  }

  return seeds;
}

async function loadPromptSeeds(): Promise<PromptComponentSeed[]> {
  let directoryStats: Stats;
  try {
    directoryStats = await fs.stat(PROMPT_DATA_DIR);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      console.warn('Prompt data directory not found, skipping seed.');
      return [];
    }
    throw error;
  }

  if (!directoryStats.isDirectory()) {
    console.warn('Prompt data path is not a directory, skipping seed.');
    return [];
  }

  const entries = await fs.readdir(PROMPT_DATA_DIR);
  const seeds: PromptComponentSeed[] = [];

  for (const entry of entries) {
    if (!entry.endsWith('.json')) {
      continue;
    }
    const filePath = path.join(PROMPT_DATA_DIR, entry);
    const promptFile = await readPromptFile(filePath);
    if (!promptFile) {
      continue;
    }
    seeds.push(...toSeedRecords(promptFile));
  }

  return seeds;
}

async function upsertPromptComponent(seed: PromptComponentSeed): Promise<void> {
  const existing = await prisma.promptComponent.findFirst({
    where: {
      language: seed.language,
      componentType: seed.componentType,
      componentKey: seed.componentKey,
    },
    select: { id: true },
  });

  await prisma.promptComponent.upsert({
    where: { id: existing?.id ?? -1 },
    update: { text: seed.text },
    create: seed,
  });
}

async function seedPromptComponents(): Promise<void> {
  const existingCount = await prisma.promptComponent.count();
  if (existingCount > 0) {
    console.log(
      `Prompt components already present (count: ${existingCount}). Skipping seed.`,
    );
    return;
  }

  const seeds = await loadPromptSeeds();
  if (seeds.length === 0) {
    console.log('No prompt data found to seed.');
    return;
  }

  for (const seed of seeds) {
    await upsertPromptComponent(seed);
  }

  console.log(`Seeded ${seeds.length} prompt components.`);
}

async function main(): Promise<void> {
  try {
    await seedPromptComponents();
  } catch (error) {
    console.error('Failed to seed prompt components:', error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
