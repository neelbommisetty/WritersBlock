import type { PromptGenInputType } from './schemas.js';

const joinList = (items: readonly string[]): string => {
  if (items.length === 0) {
    return '';
  }

  if (items.length === 1) {
    return items[0];
  }

  const head = items.slice(0, -1);
  const tail = items[items.length - 1];
  return `${head.join(', ')} and ${tail}`;
};

const perspectiveMap: Record<PromptGenInputType['perspective'], string> = {
  first: 'first-person',
  second: 'second-person',
  third: 'third-person',
};

const creativityNotes: Record<PromptGenInputType['creativity'], string> = {
  grounded: 'Keep the plot grounded and plausible with familiar genre beats.',
  balanced: 'Balance recognisable genre structure with one unexpected twist.',
  experimental: 'Invite bold, sensory-rich surprises while honouring the core genre.',
};

export const buildPromptInstruction = (input: PromptGenInputType): string => {
  const genreLabel = input.genre.genre ?? input.genre.name ?? 'Story';
  const settingLabel = input.setting.setting ?? input.setting.name ?? 'the setting';

  const motifLine = input.genre.motifs?.length
    ? `Motifs to weave in: ${joinList(input.genre.motifs)}.`
    : undefined;
  const voiceLine = input.genre.voiceHints?.length
    ? `Tone keywords: ${joinList(input.genre.voiceHints)}.`
    : undefined;
  const keywordsLine = input.setting.placeKeywords?.length
    ? `Setting keywords: ${joinList(input.setting.placeKeywords)}.`
    : undefined;

  const audienceLine = input.audience
    ? `Aim the writing at ${input.audience.toLowerCase()}.`
    : undefined;

  const hintDirective = input.includeHint
    ? 'Offer a concise writing hint that helps the author emphasise the tone or conflict.'
    : 'If no extra guidance is needed, respond with "None" in the hint field.';

  const lines = [
    `Story Prompt: ${genreLabel} — ${input.plotPoint.plotPoint}`,
    '',
    `Write a ${genreLabel.toLowerCase()} story set in ${settingLabel}.`,
    `Premise: ${input.plotPoint.premise}`,
    `Conflict: ${input.plotPoint.conflict}`,
    input.plotPoint.stakes ? `Stakes: ${input.plotPoint.stakes}` : undefined,
    `Setting details: ${input.setting.description}`,
    `Narrative perspective: Use ${perspectiveMap[input.perspective]} narration.`,
    creativityNotes[input.creativity],
    motifLine,
    voiceLine,
    keywordsLine,
    audienceLine,
    '',
    `*Hint: ${hintDirective}*`,
    '',
    'Write a 2–3 sentence prompt under 120 words.',
    '',
    'Respond with a JSON object containing the string keys "title", "prompt", and "hint".',
  ];

  return lines.filter((line): line is string => Boolean(line)).join('\n');
};
