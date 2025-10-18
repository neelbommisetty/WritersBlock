import type {
  Genre,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-prompt-generator';

export type CatalogOption = {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
};

export type CatalogGroup = {
  readonly id: string;
  readonly label: string;
  readonly options: readonly CatalogOption[];
};

const formatGroupLabel = (value: string | undefined) => {
  if (!value) {
    return 'General';
  }

  return value
    .split(/[._-]/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ');
};

const resolveGenreGroupId = (genre: Genre) => {
  const [group] = genre.id.split('.');
  return group ?? genre.id;
};

const resolveGenreOptionId = (genre: Genre) => genre.id;

const resolveGenreLabel = (genre: Genre) => genre.name;

export const buildGenreGroups = (genres: readonly Genre[]): CatalogGroup[] => {
  const map = new Map<string, { id: string; label: string; options: CatalogOption[] }>();

  genres.forEach((genre) => {
    const groupId = resolveGenreGroupId(genre);
    const option: CatalogOption = {
      id: resolveGenreOptionId(genre),
      label: resolveGenreLabel(genre),
      description: genre.description,
    };

    const entry = map.get(groupId);
    if (entry) {
      entry.options.push(option);
    } else {
      map.set(groupId, {
        id: groupId,
        label: formatGroupLabel(groupId),
        options: [option],
      });
    }
  });

  return Array.from(map.values()).map((group) => ({
    ...group,
    options: [...group.options].sort((a, b) => a.label.localeCompare(b.label)),
  }));
};

export const buildGenreOptions = (genres: readonly Genre[]): CatalogOption[] =>
  [...genres]
    .map((genre) => ({
      id: genre.id,
      label: resolveGenreLabel(genre),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

export const resolvePlotPointLabel = (plotPoint: PlotPoint) =>
  plotPoint.plotPoint ?? plotPoint.id;

export const resolveWorldLabel = (world: WorldSetting) =>
  world.name ?? world.id ?? 'Unknown setting';

export const buildPlotPointOptions = (
  plotPoints: readonly PlotPoint[],
): CatalogOption[] =>
  [...plotPoints]
    .map((plot) => ({
      id: plot.id,
      label: resolvePlotPointLabel(plot),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

export const buildWorldSettingOptions = (
  worldSettings: readonly WorldSetting[],
): CatalogOption[] =>
  [...worldSettings]
    .map((setting) => ({
      id: setting.id,
      label: resolveWorldLabel(setting),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
