import startCase from 'lodash-es/startCase';

import { Genre, WorldSetting } from './types';

function normalise(value?: string): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function fallbackFromId(identifier: string | undefined, replacement: string): string | undefined {
  if (typeof identifier !== 'string') {
    return undefined;
  }

  const trimmed = identifier.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  const humanised = startCase(trimmed).trim();
  return humanised.length > 0 ? humanised : replacement;
}

export function getGenreLabel(genre: Genre): string {
  return (
    normalise(genre.genre) ??
    normalise((genre as { name?: string }).name) ??
    fallbackFromId(genre.id, 'story') ??
    'story'
  );
}

export function getSettingLabel(setting: WorldSetting): string {
  return (
    normalise(setting.setting) ??
    normalise((setting as { name?: string }).name) ??
    fallbackFromId(setting.id, 'setting') ??
    'setting'
  );
}
