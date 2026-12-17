import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';

import { currentLocale, type Translate } from '~/i18n/current';
import { intlLocale } from '~/i18n/locales';
import { Continent, RankingScope, type RankingScopes } from '~/shuttlekaos/rankings';

export type LevelOption = { id: string; scope: RankingScope; key: string | null; label: string };

const FRIENDS = msg({ message: 'Friends', comment: 'Rankings level: you and your friends' });
const WORLD = msg({ message: 'World', comment: 'Rankings level: every player' });

const CONTINENT_LABELS: Record<Continent, MessageDescriptor> = {
  [Continent.enum.AF]: msg`Africa`,
  [Continent.enum.AN]: msg`Antarctica`,
  [Continent.enum.AS]: msg`Asia`,
  [Continent.enum.EU]: msg`Europe`,
  [Continent.enum.NA]: msg`North America`,
  [Continent.enum.OC]: msg`Oceania`,
  [Continent.enum.SA]: msg`South America`,
};

const option = (scope: RankingScope, key: string | null, label: string): LevelOption => ({
  id: `${scope}:${key ?? ''}`,
  scope,
  key,
  label,
});

export const buildLevels = (scopes: RankingScopes, translate: Translate): LevelOption[] => {
  const countryNames = new Intl.DisplayNames(intlLocale(currentLocale()), { type: 'region' });
  const countryName = (code: string) => countryNames.of(code) ?? code;
  const manyCountries = new Set(scopes.regions.map((r) => r.countryCode)).size > 1;

  const levels: LevelOption[] = [];
  if (scopes.friends) levels.push(option(RankingScope.enum.friends, null, translate(FRIENDS)));
  for (const { key, region, countryCode } of scopes.regions) {
    const label = manyCountries ? `${region}, ${countryName(countryCode)}` : region;
    levels.push(option(RankingScope.enum.region, key, label));
  }
  for (const code of scopes.countries) levels.push(option(RankingScope.enum.country, code, countryName(code)));
  for (const code of scopes.continents) {
    levels.push(option(RankingScope.enum.continent, code, translate(CONTINENT_LABELS[code])));
  }
  if (scopes.world) levels.push(option(RankingScope.enum.world, null, translate(WORLD)));
  return levels;
};

export const defaultLevel = (levels: LevelOption[], myRegion: string | null) =>
  levels.find((l) => l.scope === RankingScope.enum.region && l.key === myRegion) ?? levels.at(0) ?? null;
