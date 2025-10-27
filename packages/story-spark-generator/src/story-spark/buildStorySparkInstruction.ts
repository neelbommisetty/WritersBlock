import type { StorySparkGenInputType } from './storySparkSchemas.js';

export const buildStorySparkInstruction = (input: StorySparkGenInputType): string => {
  const genreLabel = input.genre.name;
  const settingLabel = input.setting.name;
  const settingContext = `Setting context: ${input.setting.worldTime} · ${input.setting.scale} · ${input.setting.worldType}.`;

  const hintDirective = input.includeHint
    ? 'Offer a concise writing hint that helps the author emphasise the tone or conflict.'
    : 'If no extra guidance is needed, respond with "None" in the hint field.';

  const lines = [
    `Story Spark: ${genreLabel} — ${input.plotPoint.plotPoint}`,
    '',
    `Forge a ${genreLabel.toLowerCase()} story set in ${settingLabel}.`,
    `Premise: ${input.plotPoint.premise}`,
    `Conflict: ${input.plotPoint.conflict}`,
    `Setting details: ${input.setting.description}`,
    settingContext,
    '',
    `*Hint: ${hintDirective}*`,
    '',
    'Draft a 2–3 sentence spark under 120 words.',
    '',
    'Respond with a JSON object containing the string keys "title", "spark", and "hint".',
  ];

  return lines.filter((line): line is string => Boolean(line)).join('\n');
};
