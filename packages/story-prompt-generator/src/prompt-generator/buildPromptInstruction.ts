import type { PromptGenInputType } from './schemas.js';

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
  const genreLabel = input.genre.name;
  const settingLabel = input.setting.name;
  const settingContext = `Setting context: ${input.setting.worldTime} · ${input.setting.scale} · ${input.setting.worldType}.`;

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
    `Setting details: ${input.setting.description}`,
    settingContext,
    `Narrative perspective: Use ${perspectiveMap[input.perspective]} narration.`,
    creativityNotes[input.creativity],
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
