import { randomUUID } from 'crypto';
import { Prompt, PromptComponent, PromptComponentType } from '@prisma/client';
import { prisma } from '../prisma';
import { AIServiceClient, AIServiceError } from './ai-service';

export class PromptServiceError extends Error {
  constructor(message: string, public readonly status = 500) {
    super(message);
    this.name = 'PromptServiceError';
  }
}

type PromptComponentLike = Pick<PromptComponent, 'language' | 'componentKey' | 'text'> & {
  componentType: PromptComponentType;
};

const KEYWORD_STOPWORDS = new Set<string>([
  'the',
  'and',
  'with',
  'that',
  'into',
  'from',
  'their',
  'they',
  'this',
  'those',
  'must',
  'will',
  'have',
  'about',
  'after',
  'before',
  'across',
  'through',
  'among',
  'story',
  'stories',
  'tale',
  'voice',
  'world',
  'readers',
  'reader',
  'peers',
  'feedback',
  'destiny',
  'magic',
  'power'
]);

const PROTAGONIST_TRAITS = [
  'world-weary',
  'audacious',
  'methodical',
  'restless',
  'empathetic',
  'cunning',
  'idealistic',
  'haunted',
  'imaginative',
  'tenacious',
  'soft-spoken',
  'unconventional'
];

const PROTAGONIST_ROLES = [
  'archivist',
  'cartographer',
  'diplomat',
  'engineer',
  'musician',
  'storyteller',
  'guardian',
  'investigator',
  'scholar',
  'mediator',
  'inventor',
  'astronomer',
  'oracle',
  'smuggler'
];

const MISSION_TEMPLATES = [
  'decode a lattice of {theme} signals woven through the {setting}',
  'broker peace among rival {theme} houses before violence spills across the {setting}',
  'chart an untamed passage through the {setting} to keep {theme} alive',
  'assemble a coalition inspired by {theme} legends whispered through the {setting}',
  'transform a fragile tradition of {theme} to reshape this {genre} realm',
  'steal back stories of {theme} hidden by the gatekeepers of the {setting}',
  'mentor a prodigy whose gift for {theme} could redefine the {setting}',
  'protect a mosaic of {theme} voices migrating across the {setting}'
];

const STAKE_TEMPLATES = [
  'before the next eclipse erases every trace of {theme}',
  'before a rival claims the same {theme} destiny',
  'before the {setting} seals itself away for another century',
  'before hope curdles into fear for everyone watching',
  'before the chorus of {theme} falls silent forever',
  'before a cascade of paradoxes unravels memories of {theme}'
];

const CLOSING_LINES = [
  'It leaves space for collaborative twists driven by future peer reviews.',
  'This AI-guided arc invites experimentation and evolving feedback.',
  'The outline balances discovery with personalised momentum.'
];

const GENERIC_THEMES = [
  'legacy',
  'hope',
  'memory',
  'transformation',
  'rebellion',
  'kinship',
  'imagination',
  'justice',
  'resilience',
  'mystery'
];

function randomChoice<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

class AdaptivePromptComposer {
  private readonly aiClient = new AIServiceClient();

  constructor(private readonly language: string) {}

  private extractKeywords(texts: string[], limit = 6): string[] {
    const counts = new Map<string, number>();

    for (const text of texts) {
      if (!text) {
        continue;
      }

      const matches = text.toLowerCase().match(/[a-zA-Z']+/g);
      if (!matches) {
        continue;
      }

      for (const token of matches) {
        if (token.length <= 3 || KEYWORD_STOPWORDS.has(token)) {
          continue;
        }
        counts.set(token, (counts.get(token) ?? 0) + 1);
      }
    }

    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([word]) => word);
  }

  private async userDisplayName(userId?: string): Promise<string | null> {
    if (!userId) {
      return null;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { displayName: true }
    });

    return user?.displayName ?? null;
  }

  private async userKeywords(userId?: string): Promise<string[]> {
    if (!userId) {
      return [];
    }

    const stories = await prisma.story.findMany({
      where: { authorId: userId },
      select: { title: true, content: true }
    });

    const texts: string[] = [];
    for (const story of stories) {
      if (story.title) {
        texts.push(story.title);
      }
      if (story.content) {
        texts.push(story.content);
      }
    }

    return this.extractKeywords(texts);
  }

  // Reviews are not yet migrated to the Node backend, so peer keywords fall back to empty.
  private async peerKeywords(_userId?: string): Promise<string[]> {
    return [];
  }

  private cleanPhrase(text: string): string {
    return text.trim().replace(/[.?!]+$/u, '');
  }

  private settingSnapshot(settingText: string): string {
    const keywords = this.extractKeywords([settingText], 3);
    if (keywords.length > 0) {
      return keywords.join(' ');
    }
    return this.cleanPhrase(settingText).toLowerCase();
  }

  private fallbackKeywords(
    genreComponent: PromptComponentLike,
    settingComponent: PromptComponentLike | null
  ): string[] {
    const keyTexts = [
      genreComponent.text,
      genreComponent.componentKey.replace(/_/g, ' ')
    ];

    if (settingComponent) {
      keyTexts.push(settingComponent.text, settingComponent.componentKey.replace(/_/g, ' '));
    }

    const keywords = this.extractKeywords(keyTexts);
    return keywords.length > 0 ? keywords : [...GENERIC_THEMES];
  }

  private composeProtagonist(userKeywords: string[], displayName: string | null): string {
    const trait = randomChoice(PROTAGONIST_TRAITS);
    const role = randomChoice(PROTAGONIST_ROLES);
    const base = `a ${trait} ${role}`;

    if (userKeywords.length > 0) {
      const focus = randomChoice(userKeywords);
      return `${base} fascinated by ${focus}`;
    }

    if (displayName) {
      return `${base} attuned to the stories ${displayName} loves to tell`;
    }

    return base;
  }

  private composeMission(
    keywordPool: string[],
    genreText: string,
    settingText: string
  ): string {
    const theme = randomChoice(keywordPool.length > 0 ? keywordPool : GENERIC_THEMES);
    const template = randomChoice(MISSION_TEMPLATES);
    return template
      .replace('{theme}', theme)
      .replace('{setting}', this.settingSnapshot(settingText))
      .replace('{genre}', this.cleanPhrase(genreText).toLowerCase());
  }

  private composeStakes(keywordPool: string[], settingText: string): string {
    const template = randomChoice(STAKE_TEMPLATES);
    const theme = randomChoice(keywordPool.length > 0 ? keywordPool : GENERIC_THEMES);
    return template
      .replace('{theme}', theme)
      .replace('{setting}', this.settingSnapshot(settingText));
  }

  private composeReviewLine(
    reviewKeywords: string[],
    userKeywords: string[],
    displayName: string | null
  ): string {
    if (reviewKeywords.length > 0) {
      const keyword = randomChoice(reviewKeywords);
      return `It honours recent peer feedback celebrating ${keyword}.`;
    }

    if (userKeywords.length > 0) {
      const keyword = randomChoice(userKeywords);
      return `It leans into ${keyword}, a motif your community connects with.`;
    }

    if (displayName) {
      return `It is tailored to the imaginative voice ${displayName} brings to each draft.`;
    }

    return randomChoice(CLOSING_LINES);
  }

  private coerceText(...candidates: unknown[]): string | null {
    for (const candidate of candidates) {
      if (typeof candidate === 'string') {
        const trimmed = candidate.trim();
        if (trimmed) {
          return trimmed;
        }
      } else if (Array.isArray(candidate)) {
        const joined = candidate
          .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
          .map((value) => value.trim())
          .join(' ')
          .trim();
        if (joined) {
          return joined;
        }
      } else if (candidate && typeof candidate === 'object') {
        for (const key of ['text', 'summary', 'description', 'value']) {
          const value = (candidate as Record<string, unknown>)[key];
          if (typeof value === 'string') {
            const trimmed = value.trim();
            if (trimmed) {
              return trimmed;
            }
          }
        }
      }
    }

    return null;
  }

  private coerceList(...candidates: unknown[]): string[] {
    const collected: string[] = [];
    const seen = new Set<string>();

    for (const candidate of candidates) {
      let values: unknown[] = [];

      if (Array.isArray(candidate)) {
        values = candidate;
      } else if (candidate && typeof candidate === 'object') {
        for (const key of ['items', 'values', 'points', 'list']) {
          const nested = (candidate as Record<string, unknown>)[key];
          if (Array.isArray(nested)) {
            values = values.concat(nested);
          }
        }
      } else if (typeof candidate === 'string') {
        values = [candidate];
      }

      for (const value of values) {
        if (typeof value !== 'string') {
          continue;
        }
        const trimmed = value.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          collected.push(trimmed);
        }
      }
    }

    return collected;
  }

  private coerceKey(...candidates: unknown[]): string | null {
    for (const candidate of candidates) {
      if (typeof candidate === 'string') {
        const key = candidate.trim();
        if (key) {
          return key;
        }
      }
    }

    return null;
  }

  private buildCentralComponent(
    genreComponent: PromptComponentLike,
    aiPayload: Record<string, unknown>
  ): PromptComponentLike | null {
    const centralText = this.coerceText(
      aiPayload['central_plot'],
      aiPayload['centralPlot'],
      aiPayload['central_plot_text'],
      aiPayload['plot'],
      aiPayload['plot_summary']
    );

    if (!centralText) {
      return null;
    }

    const extras: string[] = [];
    const synopsis = this.coerceText(aiPayload['synopsis'], aiPayload['overview']);
    if (synopsis && !centralText.includes(synopsis)) {
      extras.push(synopsis);
    }

    const plotPoints = this.coerceList(
      aiPayload['plot_points'],
      aiPayload['beats'],
      aiPayload['key_events']
    );
    if (plotPoints.length > 0) {
      extras.push(`Key plot points: ${plotPoints.join('; ')}`);
    }

    const tone = this.coerceText(aiPayload['tone']);
    if (tone) {
      extras.push(`Tone: ${tone}`);
    }

    let text = centralText;
    if (extras.length > 0) {
      text = `${centralText}\n\n${extras.join('\n')}`;
    }

    const key =
      this.coerceKey(
        aiPayload['central_plot_key'],
        aiPayload['centralPlotKey'],
        aiPayload['plot_key']
      ) ?? `ai_${randomUUID().replace(/-/g, '').slice(0, 10)}`;

    return {
      language: genreComponent.language,
      componentType: PromptComponentType.central_plot,
      componentKey: key,
      text: text.trim()
    };
  }

  private buildSettingComponent(
    genreComponent: PromptComponentLike,
    baseSettingComponent: PromptComponentLike,
    aiPayload: Record<string, unknown>
  ): PromptComponentLike | null {
    let settingText = this.coerceText(
      aiPayload['setting'],
      aiPayload['setting_text'],
      aiPayload['world'],
      aiPayload['environment'],
      aiPayload['setting_summary']
    );

    const detailCandidates = [
      aiPayload['setting_details'],
      aiPayload['world_details'],
      aiPayload['landmarks'],
      aiPayload['textures']
    ];
    const details = this.coerceList(...detailCandidates);

    const atmosphere = this.coerceText(aiPayload['atmosphere'], aiPayload['mood']);
    if (atmosphere) {
      details.push(`Atmosphere: ${atmosphere}`);
    }

    if (details.length > 0 && settingText) {
      settingText = `${settingText}\n\nSetting details: ${details.join('; ')}`;
    } else if (details.length > 0 && !settingText) {
      const basePhrase = this.cleanPhrase(baseSettingComponent.text);
      settingText = `${basePhrase}. Setting details: ${details.join('; ')}`;
    }

    if (!settingText) {
      return null;
    }

    const key =
      this.coerceKey(
        aiPayload['setting_key'],
        aiPayload['settingKey'],
        aiPayload['world_key']
      ) ?? `ai_setting_${randomUUID().replace(/-/g, '').slice(0, 10)}`;

    return {
      language: genreComponent.language,
      componentType: PromptComponentType.setting,
      componentKey: key,
      text: settingText.trim()
    };
  }

  private async generateViaAi(
    genreComponent: PromptComponentLike,
    settingComponent: PromptComponentLike,
    plotHint: PromptComponentLike | null,
    displayName: string | null,
    userKeywords: string[],
    peerKeywords: string[],
    keywordPool: string[],
    userId?: string
  ): Promise<{ plot: PromptComponentLike | null; setting: PromptComponentLike | null }> {
    const userProfile: Record<string, unknown> = { themes: userKeywords };
    if (userId) {
      userProfile['id'] = userId;
    }
    if (displayName) {
      userProfile['display_name'] = displayName;
    }

    const payload = {
      language: this.language,
      genre: genreComponent.text,
      setting_hint: settingComponent.text,
      user_profile: userProfile,
      peer_themes: peerKeywords,
      keyword_pool: keywordPool
    } satisfies Parameters<AIServiceClient['generatePromptIdeas']>[0];

    if (plotHint) {
      payload.central_plot_hint = plotHint.text;
    }

    const aiPayload = await this.aiClient.generatePromptIdeas(payload);
    const plotComponent = this.buildCentralComponent(genreComponent, aiPayload);
    const settingComponentAi = this.buildSettingComponent(genreComponent, settingComponent, aiPayload);
    return { plot: plotComponent, setting: settingComponentAi };
  }

  private fallbackPlotComponent(
    genreComponent: PromptComponentLike,
    settingComponent: PromptComponentLike,
    displayName: string | null,
    userKeywords: string[],
    peerKeywords: string[],
    keywordPool: string[],
    plotHint: PromptComponentLike | null
  ): PromptComponentLike {
    if (plotHint) {
      return plotHint;
    }

    const protagonist = this.composeProtagonist(userKeywords, displayName);
    const mission = this.composeMission(keywordPool, genreComponent.text, settingComponent.text);
    const stakes = this.composeStakes(keywordPool, settingComponent.text);
    const reviewLine = this.composeReviewLine(peerKeywords, userKeywords, displayName);

    const genrePhrase = this.cleanPhrase(genreComponent.text).toLowerCase();
    const settingPhrase = this.cleanPhrase(settingComponent.text).toLowerCase();
    const plotText = `In this ${genrePhrase} tale set in ${settingPhrase}, ${protagonist} must ${mission} ${stakes}. ${reviewLine}`.trim();

    return {
      language: genreComponent.language,
      componentType: PromptComponentType.central_plot,
      componentKey: `ai_${randomUUID().replace(/-/g, '').slice(0, 10)}`,
      text: plotText
    };
  }

  private fallbackComponents(
    genreComponent: PromptComponentLike,
    settingComponent: PromptComponentLike,
    displayName: string | null,
    userKeywords: string[],
    peerKeywords: string[],
    keywordPool: string[],
    plotHint: PromptComponentLike | null
  ): { plot: PromptComponentLike; setting: PromptComponentLike } {
    const plotComponent = this.fallbackPlotComponent(
      genreComponent,
      settingComponent,
      displayName,
      userKeywords,
      peerKeywords,
      keywordPool,
      plotHint
    );

    return { plot: plotComponent, setting: settingComponent };
  }

  async generate(
    genreComponent: PromptComponentLike,
    settingComponent: PromptComponentLike,
    userId?: string,
    plotHint: PromptComponentLike | null = null
  ): Promise<{ plot: PromptComponentLike; setting: PromptComponentLike }> {
    const displayName = await this.userDisplayName(userId);
    const userKeywords = await this.userKeywords(userId);
    const peerKeywords = await this.peerKeywords(userId);
    const fallbackKeywords = this.fallbackKeywords(genreComponent, settingComponent);
    const keywordPool = Array.from(
      new Set([...userKeywords, ...peerKeywords, ...fallbackKeywords, ...GENERIC_THEMES])
    );

    let aiPlot: PromptComponentLike | null = null;
    let aiSetting: PromptComponentLike | null = null;

    try {
      const result = await this.generateViaAi(
        genreComponent,
        settingComponent,
        plotHint,
        displayName,
        userKeywords,
        peerKeywords,
        keywordPool,
        userId
      );
      aiPlot = result.plot;
      aiSetting = result.setting;
    } catch (error) {
      if (error instanceof AIServiceError) {
        console.warn('AI prompt generation failed:', error.message);
      } else {
        console.warn('Unexpected error during AI prompt generation:', error);
      }
    }

    if (aiPlot && aiSetting) {
      return { plot: aiPlot, setting: aiSetting };
    }

    if (aiPlot && !aiSetting) {
      return { plot: aiPlot, setting: settingComponent };
    }

    if (!aiPlot && aiSetting) {
      const fallbackPlot = this.fallbackPlotComponent(
        genreComponent,
        settingComponent,
        displayName,
        userKeywords,
        peerKeywords,
        keywordPool,
        plotHint
      );
      return { plot: fallbackPlot, setting: aiSetting };
    }

    return this.fallbackComponents(
      genreComponent,
      settingComponent,
      displayName,
      userKeywords,
      peerKeywords,
      keywordPool,
      plotHint
    );
  }
}

export async function listComponentOptions(
  language: string,
  componentType: PromptComponentType
): Promise<PromptComponent[]> {
  const components = await prisma.promptComponent.findMany({
    where: { language, componentType },
    orderBy: { id: 'asc' }
  });

  if (components.length > 0) {
    return components;
  }

  if (language !== 'en') {
    const fallback = await prisma.promptComponent.findMany({
      where: { language: 'en', componentType },
      orderBy: { id: 'asc' }
    });

    if (fallback.length > 0) {
      return fallback;
    }
  }

  throw new PromptServiceError(
    `No ${componentType} components available for language ${language}`,
    404
  );
}

function chooseComponent(
  components: PromptComponent[],
  componentKey?: string | null
): PromptComponent {
  if (components.length === 0) {
    throw new PromptServiceError('No components available to choose from', 404);
  }

  if (componentKey) {
    const match = components.find((component) => component.componentKey === componentKey);
    if (!match) {
      throw new PromptServiceError(`Component ${componentKey} not found`, 404);
    }
    return match;
  }

  return randomChoice(components);
}

export interface GeneratePromptInput {
  language: string;
  genreKey?: string;
  centralPlotKey?: string;
  settingKey?: string;
  useAI?: boolean;
  userId?: string;
}

export async function generatePrompt({
  language,
  genreKey,
  centralPlotKey,
  settingKey,
  useAI = false,
  userId
}: GeneratePromptInput): Promise<Prompt> {
  const genres = await listComponentOptions(language, PromptComponentType.genre);
  const settings = await listComponentOptions(language, PromptComponentType.setting);

  const genreComponent = chooseComponent(genres, genreKey);

  let plotComponent: PromptComponentLike;
  let settingComponent: PromptComponentLike;

  if (useAI) {
    const baseSettingComponent = settingKey
      ? chooseComponent(settings, settingKey)
      : randomChoice(settings);

    let plotHint: PromptComponentLike | null = null;
    let plotComponents: PromptComponent[] | null = null;

    if (centralPlotKey) {
      plotComponents = await listComponentOptions(language, PromptComponentType.central_plot);
      plotHint = chooseComponent(plotComponents, centralPlotKey);
    }

    const composer = new AdaptivePromptComposer(language);

    try {
      const generated = await composer.generate(genreComponent, baseSettingComponent, userId, plotHint);
      plotComponent = generated.plot;
      settingComponent = generated.setting;
    } catch (error) {
      console.warn('Adaptive prompt generation failed:', error);
      const plots = plotComponents ?? (await listComponentOptions(language, PromptComponentType.central_plot));
      plotComponent = plotHint ?? chooseComponent(plots, centralPlotKey);
      settingComponent = baseSettingComponent;
    }
  } else {
    settingComponent = chooseComponent(settings, settingKey);
    const plots = await listComponentOptions(language, PromptComponentType.central_plot);
    plotComponent = chooseComponent(plots, centralPlotKey);
  }

  return prisma.prompt.create({
    data: {
      language: genreComponent.language,
      genreKey: genreComponent.componentKey,
      genreText: genreComponent.text,
      centralPlotKey: plotComponent.componentKey,
      centralPlotText: plotComponent.text,
      settingKey: settingComponent.componentKey,
      settingText: settingComponent.text
    }
  });
}

export interface PromptComponentResponse {
  id: number;
  language: string;
  component_type: PromptComponentType;
  component_key: string;
  text: string;
}

export function toPromptComponentResponse(component: PromptComponent): PromptComponentResponse {
  return {
    id: component.id,
    language: component.language,
    component_type: component.componentType,
    component_key: component.componentKey,
    text: component.text
  };
}

export interface PromptResponse {
  id: number;
  language: string;
  genre_key: string;
  genre_text: string;
  central_plot_key: string;
  central_plot_text: string;
  setting_key: string;
  setting_text: string;
  created_at: Date;
}

export function toPromptResponse(record: Prompt): PromptResponse {
  return {
    id: record.id,
    language: record.language,
    genre_key: record.genreKey,
    genre_text: record.genreText,
    central_plot_key: record.centralPlotKey,
    central_plot_text: record.centralPlotText,
    setting_key: record.settingKey,
    setting_text: record.settingText,
    created_at: record.createdAt
  };
}
