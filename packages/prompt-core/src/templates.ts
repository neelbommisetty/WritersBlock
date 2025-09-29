import { LexicalContext } from './lexicalBlender';
import { Genre, PlotPoint, WorldSetting } from './types';
import { getGenreLabel, getSettingLabel } from './utils';

export interface TemplateContext {
  genre: Genre;
  plotPoint: PlotPoint;
  setting: WorldSetting;
  lexical: LexicalContext;
}

export type Template = (context: TemplateContext) => string;

function stripEndingPunctuation(text: string): string {
  return text.replace(/[.!?]+$/u, '');
}

function ensureSentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    return '';
  }

  if (/[.!?]$/u.test(trimmed)) {
    return trimmed;
  }

  return `${trimmed}.`;
}

function lowerCaseFirst(text: string): string {
  return text.replace(/^[A-Z]/, (match) => match.toLowerCase());
}

function capitaliseFirst(text: string): string {
  return text.replace(/^[a-z]/, (match) => match.toUpperCase());
}

function joinDescriptors(descriptors: string[]): string {
  if (descriptors.length === 0) {
    return '';
  }

  if (descriptors.length === 1) {
    return descriptors[0];
  }

  return `${descriptors[0]} and ${descriptors[1]}`;
}

function motifFragment(motif?: string): string {
  if (!motif) {
    return '';
  }

  return `, inviting ${motif}`;
}

const templateSceneFirst: Template = ({ genre, plotPoint, setting, lexical }) => {
  const descriptionBase = stripEndingPunctuation(setting.description).trim();
  const descriptorPhrase = joinDescriptors(lexical.descriptors);
  let firstSentence = capitaliseFirst(descriptionBase);

  if (descriptorPhrase || lexical.motif) {
    const atmosphere = descriptorPhrase || 'charged';
    firstSentence = `${capitaliseFirst(descriptionBase)}, and the atmosphere stays ${atmosphere}${motifFragment(lexical.motif)}`;
  }

  const genreLabel = getGenreLabel(genre).toLowerCase();
  const genreDescriptor = lexical.voiceHint ? `${lexical.voiceHint} ` : '';
  const premiseSentence = `In this ${genreDescriptor}${genreLabel} tale, ${lowerCaseFirst(stripEndingPunctuation(plotPoint.premise))}`;

  let conflictSentence = `But ${lowerCaseFirst(stripEndingPunctuation(plotPoint.conflict))}`;
  if (plotPoint.stakes) {
    conflictSentence = `${conflictSentence}, ${lowerCaseFirst(stripEndingPunctuation(plotPoint.stakes))}`;
  }

  return [firstSentence, premiseSentence, conflictSentence].map(ensureSentence).join(' ');
};

const templateCharacterLens: Template = ({ plotPoint, setting, lexical }) => {
  const settingLabel = getSettingLabel(setting);
  const location = lexical.placeKeyword
    ? `the ${lexical.placeKeyword}`
    : settingLabel
        ? `the ${settingLabel.toLowerCase()}`
        : 'this place';
  const observer = lexical.textureWord ? `${lexical.textureWord} figure` : 'lone figure';
  const firstSentence = `${capitaliseFirst(observer)} lingers near ${location}, attentive to every detail ${setting.worldRulesBlurb ? `because ${lowerCaseFirst(stripEndingPunctuation(setting.worldRulesBlurb))}` : 'that keeps this place orderly'}`;

  const motifHint = lexical.motif ? ` with whispers of ${lexical.motif}` : '';
  const premiseSentence = `Someone senses that ${lowerCaseFirst(stripEndingPunctuation(plotPoint.premise))}${motifHint}`;

  let conflictSentence = `Then ${lowerCaseFirst(stripEndingPunctuation(plotPoint.conflict))}`;
  if (plotPoint.stakes) {
    conflictSentence = `${conflictSentence}, ${lowerCaseFirst(stripEndingPunctuation(plotPoint.stakes))}`;
  }

  return [firstSentence, premiseSentence, conflictSentence].map(ensureSentence).join(' ');
};

const templateAtmosphereShift: Template = ({ genre, plotPoint, setting, lexical }) => {
  const genreLabel = getGenreLabel(genre).toLowerCase();
  const rules = setting.worldRulesBlurb
    ? capitaliseFirst(stripEndingPunctuation(setting.worldRulesBlurb))
    : `This ${genreLabel} backdrop favors quiet ambition`;
  const texture = lexical.textureWord ? ` through ${lexical.textureWord} corridors` : '';
  const firstSentence = `${rules}${texture}`;

  const tone = lexical.voiceHint ? `${lexical.voiceHint} ` : '';
  const premiseSentence = `${capitaliseFirst(tone + genreLabel)} unfurls as ${lowerCaseFirst(stripEndingPunctuation(plotPoint.premise))}`;

  let conflictSentence = `Until ${lowerCaseFirst(stripEndingPunctuation(plotPoint.conflict))}`;
  if (plotPoint.stakes) {
    conflictSentence = `${conflictSentence}, ${lowerCaseFirst(stripEndingPunctuation(plotPoint.stakes))}`;
  }

  return [firstSentence, premiseSentence, conflictSentence].map(ensureSentence).join(' ');
};

export const templates: Template[] = [templateSceneFirst, templateCharacterLens, templateAtmosphereShift];
