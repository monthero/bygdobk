import { Trans, useLingui } from '@lingui/react/macro';
import { Chip, Select } from '@mantine/core';
import { useMemo, useState, type FC, type ReactNode } from 'react';
import Ranking from '~icons/ph/ranking';

import { useAuthReady, useSessionUserId } from '~/components/auth/hooks';
import { LoadError } from '~/pages/board/LoadError';
import { RankingScope, useRankingScopes } from '~/shuttlekaos/rankings';

import { PageHead } from '../home/PageHead';
import { LoginPrompt } from '../LoginPrompt';
import { useKaosTitle } from '../useKaosTitle';
import { buildLevels, defaultLevel, type LevelOption } from './levels';
import { RankingList, RankingSkeleton } from './RankingList';

import stats from '../MyStats.module.css';
import classes from './Rankings.module.css';

const MAX_REGION_CHIPS = 3;
const REGION_GROUP = 'regions';
const EMPTY_LEVELS: LevelOption[] = [];
const EMPTY_YEARS: number[] = [];

const isRegion = (level: LevelOption) => level.scope === RankingScope.enum.region;

type PickerProps = {
  levels: LevelOption[];
  value: LevelOption;
  myRegion: string | null;
  onChange: (id: string) => void;
};

const LevelPicker: FC<PickerProps> = ({ levels, value, myRegion, onChange }) => {
  const { t } = useLingui();
  const regions = levels.filter(isRegion);
  const grouped = regions.length > MAX_REGION_CHIPS;
  const regionLabel = t({ message: 'Region', comment: 'Rankings level: one region, picked in the list next to it' });
  const all: Pick<LevelOption, 'id' | 'label'>[] = levels;
  const chips = grouped
    ? all.toSpliced(levels.findIndex(isRegion), regions.length, { id: REGION_GROUP, label: regionLabel })
    : all;

  const pick = (id: string) => {
    if (id !== REGION_GROUP) {
      onChange(id);
      return;
    }
    const region = defaultLevel(regions, myRegion);
    if (region) onChange(region.id);
  };

  return (
    <div className={classes.levels}>
      <div
        className={classes.chips}
        role="radiogroup"
        aria-label={t({ message: 'Level', comment: 'Label for the rankings level picker (friends, region, country…)' })}
      >
        <Chip.Group value={grouped && isRegion(value) ? REGION_GROUP : value.id} onChange={pick}>
          {chips.map(({ id, label }) => (
            <Chip key={id} value={id} size="md" radius="xl" color="brand" autoContrast>
              {label}
            </Chip>
          ))}
        </Chip.Group>
      </div>
      {grouped && isRegion(value) && (
        <Select
          className={classes.region}
          data={regions.map(({ id, label }) => ({ value: id, label }))}
          value={value.id}
          onChange={(id) => id && onChange(id)}
          allowDeselect={false}
          aria-label={regionLabel}
          size="sm"
          radius="xl"
        />
      )}
    </div>
  );
};

const NoRankings: FC = () => (
  <div className={stats.empty}>
    <span className={stats.empty__art} aria-hidden>
      <Ranking />
    </span>
    <h2 className={stats.empty__title}>
      <Trans comment="Title when there are no rankings to show">No rankings yet</Trans>
    </h2>
    <p className={stats.empty__text}>
      <Trans>Rankings show up once public sessions with a hall have been played.</Trans>
    </p>
  </div>
);

const Board: FC = () => {
  const { t, i18n } = useLingui();
  const [year, setYear] = useState<number | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const current = useRankingScopes(null);
  const scopes = useRankingScopes(year);

  const levels = useMemo(
    () => (scopes.data ? buildLevels(scopes.data, (descriptor) => i18n._(descriptor)) : EMPTY_LEVELS),
    [scopes.data, i18n],
  );
  const myRegion = scopes.data?.myRegion ?? null;
  const level = levels.find((l) => l.id === pickedId) ?? defaultLevel(levels, myRegion);
  const years = current.data?.years ?? EMPTY_YEARS;
  const currentYear = current.data?.year;

  const pickYear = (value: string | null) => {
    if (value) setYear(Number(value) === currentYear ? null : Number(value));
  };

  let body: ReactNode;
  if (scopes.isError) {
    body = (
      <LoadError
        title={t`Couldn't load the rankings`}
        error={scopes.error}
        retrying={scopes.isRefetching}
        onRetry={() => void scopes.refetch()}
      />
    );
  } else if (!scopes.data) {
    body = <RankingSkeleton />;
  } else if (level) {
    body = <RankingList pick={{ scope: level.scope, key: level.key, year }} />;
  } else {
    body = <NoRankings />;
  }

  return (
    <div className={classes.board}>
      <div className={classes.toolbar}>
        {level && <LevelPicker levels={levels} value={level} myRegion={myRegion} onChange={setPickedId} />}
        {years.length > 1 && currentYear !== undefined && (
          <Select
            className={classes.year}
            data={years.map(String)}
            value={String(year ?? currentYear)}
            onChange={pickYear}
            allowDeselect={false}
            aria-label={t({ message: 'Year', comment: 'Label for the rankings year picker' })}
            size="sm"
            radius="xl"
          />
        )}
      </div>
      {body}
    </div>
  );
};

export const RankingsPage: FC = () => {
  const { t } = useLingui();
  useKaosTitle(t({ message: 'Rankings', comment: 'Browser tab title for the ShuttleKaos rankings' }));
  const ready = useAuthReady();
  const userId = useSessionUserId();

  return (
    <>
      <PageHead
        title={<Trans comment="Page title: player rankings by rating">Rankings</Trans>}
        sub={<Trans>See who tops the list among your friends, in your region and beyond.</Trans>}
      />
      {ready && !userId ? (
        <LoginPrompt>
          <Trans>Log in to see the rankings.</Trans>
        </LoginPrompt>
      ) : (
        <Board />
      )}
    </>
  );
};
