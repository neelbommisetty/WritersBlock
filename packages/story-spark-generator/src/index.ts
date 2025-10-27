export {
  StorySparkGenInput,
  StorySparkGenOutput,
} from './story-spark/storySparkSchemas.js';

export type {
  StorySparkGenInputType,
  StorySparkGenOutputType,
} from './story-spark/storySparkSchemas.js';

export { generateStorySpark } from './generateStorySpark.js';
export type { GenerateStorySparkOptions, GenerateStorySparkResult } from './generateStorySpark.js';

export type {
  Genre,
  NoveltyType,
  PlotPoint,
  StorySparkCatalogs,
  WorldSetting,
} from './presets/index.js';

export {
  GenreSchema,
  GenresFileSchema,
  PlotPointSchema,
  PlotPointsFileSchema,
  WorldSettingSchema,
  WorldSettingsFileSchema,
  NoveltySchema,
} from './presets/index.js';
