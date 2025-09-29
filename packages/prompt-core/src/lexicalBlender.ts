import { Genre, WorldSetting } from './types';
import type { Rng } from './random';

export interface LexicalContext {
  voiceHint?: string;
  textureWord?: string;
  motif?: string;
  descriptors: string[];
  placeKeyword?: string;
}

const SYNONYMS: Record<string, string[]> = {
  dark: ['dim', 'shadowed'],
  quiet: ['hushed', 'soft'],
  old: ['worn', 'ancient'],
  secret: ['hidden', 'veiled'],
  city: ['metropolis', 'borough'],
  danger: ['peril', 'risk'],
};

const STOP_WORDS = new Set(['the', 'a', 'an']);

function pickRandom<T extends string>(items: readonly T[] | undefined, rng: Rng): T | undefined {
  if (!items || items.length === 0) {
    return undefined;
  }

  const index = Math.floor(rng() * items.length);
  return items[index];
}

export function createLexicalContext(
  genre: Genre,
  setting: WorldSetting,
  rng: Rng,
): LexicalContext {
  const voiceHint = pickRandom(genre.voiceHints, rng);
  const textureWord = pickRandom(setting.texture, rng);
  const motif = pickRandom(genre.motifs, rng);
  const placeKeyword = pickRandom(setting.placeKeywords, rng);

  const descriptors = [voiceHint, textureWord].filter(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );

  return {
    voiceHint,
    textureWord,
    motif,
    descriptors,
    placeKeyword,
  };
}

function cleanDuplicateDeterminers(text: string): string {
  return text.replace(/\b(the|a|an)\s+(the|a|an)\b/gi, '$1');
}

function normaliseToken(token: string): string {
  return token
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .trim();
}

export function polishText(text: string, rng: Rng, settingTitle?: string): string {
  let result = text;

  const tokens = result.split(/\s+/);
  const lastSeen: Record<string, number> = {};

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const core = normaliseToken(token);

    if (!core || STOP_WORDS.has(core)) {
      continue;
    }

    const previousIndex = lastSeen[core];
    if (typeof previousIndex === 'number' && i - previousIndex <= 10) {
      const synonymOptions = SYNONYMS[core];
      if (synonymOptions && synonymOptions.length > 0) {
        tokens[i] = synonymOptions[Math.floor(rng() * synonymOptions.length)];
      } else {
        tokens[i] = '';
      }
    } else {
      lastSeen[core] = i;
    }
  }

  result = tokens.filter(Boolean).join(' ');
  result = cleanDuplicateDeterminers(result);
  result = result.replace(/\s+([,.;!?])/g, '$1');
  result = result.replace(/([,.;!?])(?!\s|$)/g, '$1 ');
  result = result.replace(/\s+/g, ' ').trim();

  if (settingTitle) {
    let occurrences = 0;
    const escaped = settingTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(new RegExp(escaped, 'g'), (match) => {
      occurrences += 1;
      if (occurrences <= 1) {
        return match;
      }

      return 'the locale';
    });
  }

  return result;
}
