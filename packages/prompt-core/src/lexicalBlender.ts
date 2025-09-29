import nlp from 'compromise';
import synonyms from 'synonyms';

import { Genre, WorldSetting } from './types';
import type { Rng } from './random';

export interface LexicalContext {
  voiceHint?: string;
  textureWord?: string;
  motif?: string;
  descriptors: string[];
  placeKeyword?: string;
}

const STOP_WORDS = new Set(['the', 'a', 'an']);

type TermTags = Set<string> | undefined;

function applySourceCasing(source: string, candidate: string): string {
  if (!candidate) {
    return candidate;
  }

  if (source.toUpperCase() === source) {
    return candidate.toUpperCase();
  }

  if (source[0]?.toUpperCase() === source[0]) {
    return candidate[0]?.toUpperCase() + candidate.slice(1);
  }

  return candidate;
}

function gatherSynonyms(term: string, tags: TermTags): string[] {
  const lookup = synonyms(term);
  if (!lookup) {
    return [];
  }

  const priorities: string[] = [];
  const tagList = Array.from(tags ?? []);
  if (tagList.includes('Adjective')) {
    priorities.push('s', 'a');
  }
  if (tagList.includes('Verb')) {
    priorities.push('v');
  }
  if (tagList.includes('Adverb')) {
    priorities.push('r');
  }
  if (tagList.includes('Noun')) {
    priorities.push('n');
  }

  const candidates = new Set<string>();
  const pushEntries = (key: string) => {
    const items = lookup[key];
    if (!Array.isArray(items)) {
      return;
    }

    for (const item of items) {
      const lower = item.toLowerCase();
      if (!lower || lower === term || STOP_WORDS.has(lower)) {
        continue;
      }

      candidates.add(item);
    }
  };

  for (const key of priorities) {
    pushEntries(key);
  }

  for (const key of Object.keys(lookup)) {
    pushEntries(key);
  }

  return Array.from(candidates);
}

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

export function polishText(text: string, rng: Rng, settingTitle?: string): string {
  const doc = nlp(text);
  const termView = doc.terms();
  const termList = doc.termList();
  const lastSeen = new Map<string, number>();
  let deletedTerms = 0;

  for (let index = 0; index < termList.length; index += 1) {
    const term = termList[index];
    const normalized = term.normal?.trim();

    if (!normalized || STOP_WORDS.has(normalized)) {
      continue;
    }

    const previousIndex = lastSeen.get(normalized);
    if (typeof previousIndex === 'number' && index - previousIndex <= 10) {
      const synonymsForTerm = gatherSynonyms(normalized, term.tags);
      if (synonymsForTerm.length > 0) {
        const replacement = synonymsForTerm[Math.floor(rng() * synonymsForTerm.length)];
        const currentIndex = index - deletedTerms;
        const selection = termView.eq(currentIndex);
        if (selection.found) {
          selection.replaceWith(applySourceCasing(term.text, replacement));
        }
      } else {
        const currentIndex = index - deletedTerms;
        const selection = termView.eq(currentIndex);
        if (selection.found) {
          selection.replaceWith('');
          deletedTerms += 1;
        }
      }
    } else {
      lastSeen.set(normalized, index);
    }
  }

  let result = doc.text();
  result = cleanDuplicateDeterminers(result);
  result = result.replace(/\s+([,.;!?])/g, '$1');
  result = result.replace(/([,.;!?])(?!\s|$)/g, '$1 ');
  result = result.replace(/\s+/g, ' ').trim();

  if (settingTitle) {
    let occurrences = 0;
    const escaped = settingTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(new RegExp(escaped, 'g'), (match: string) => {
      occurrences += 1;
      if (occurrences <= 1) {
        return match;
      }

      return 'the locale';
    });
  }

  return result;
}
