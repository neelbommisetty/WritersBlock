import { createLexicalContext, polishText } from './lexicalBlender';
import { createRng } from './random';
import { templates } from './templates';
import { Genre, PlotPoint, RenderOptions, WorldSetting } from './types';
import { getSettingLabel } from './utils';

function pickTemplateIndex(length: number, sample: () => number): number {
  if (length <= 1) {
    return 0;
  }

  return Math.floor(sample() * length) % length;
}

function ensureMinimumSentences(text: string): string {
  const sentences = text.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.trim().length > 0);
  if (sentences.length >= 2 && sentences.length <= 4) {
    return text;
  }

  if (sentences.length < 2 && sentences.length > 0) {
    return `${text} ${sentences[0]}`.trim();
  }

  if (sentences.length > 4) {
    return sentences.slice(0, 4).join(' ');
  }

  return text;
}

export function render_prompt(
  genre: Genre,
  plotPoint: PlotPoint,
  setting: WorldSetting,
  seedOrOptions?: number | RenderOptions,
): string {
  const options: RenderOptions | undefined =
    typeof seedOrOptions === 'number' ? { seed: seedOrOptions } : seedOrOptions;

  const rng = createRng(options?.seed);
  const lexical = createLexicalContext(genre, setting, rng);
  const template = templates[pickTemplateIndex(templates.length, rng)];
  const rawPrompt = template({ genre, plotPoint, setting, lexical });
  const polished = polishText(rawPrompt, rng, getSettingLabel(setting));
  return ensureMinimumSentences(polished);
}
