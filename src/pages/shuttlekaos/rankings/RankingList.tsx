import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { Badge, Skeleton, Stack, VisuallyHidden } from '@mantine/core';
import type { FC, ReactNode } from 'react';

import { Info } from '~/components/ui';
import { numberFormat } from '~/i18n/current';
import { LoadError } from '~/pages/board/LoadError';
import { StatsVisibility } from '~/shuttlekaos/model';
import { MIN_RANKED_MATCHES, useRankings, type RankingPick, type RankingRow } from '~/shuttlekaos/rankings';
import { useShuttleKaosSettings, type ShuttleKaosSettings } from '~/shuttlekaos/social';

import { RESULT_LABELS } from '../labels';
import { PlayerAvatar } from '../People';
import { PlaceChip } from '../PlaceChip';
import { PlayerLink } from '../PlayerLink';

import classes from './Rankings.module.css';

const TOP_PLACES = 3;
const PERCENT: Intl.NumberFormatOptions = { style: 'percent' };
const SKELETON_ROWS = [0, 1, 2, 3, 4, 5];

const selectVisibility = (settings: ShuttleKaosSettings) => settings.visibility;

export const RankingSkeleton: FC = () => (
  <Stack gap={6} aria-busy>
    {SKELETON_ROWS.map((i) => (
      <Skeleton key={i} height={54} radius="md" />
    ))}
  </Stack>
);

const Row: FC<{ row: RankingRow }> = ({ row }) => {
  const { i18n } = useLingui();
  const { rank, matches, won, form } = row;
  const winRate = matches > 0 ? numberFormat(PERCENT).format(won / matches) : '–';
  return (
    <li className={classes.row} data-me={row.isMe || undefined}>
      <span className={classes.rank}>{rank <= TOP_PLACES ? <PlaceChip rank={rank} /> : rank}</span>
      <span className={classes.avatar}>
        <PlayerAvatar player={row} size={36} />
      </span>
      <span className={classes.player}>
        <PlayerLink profileId={row.profileId} className={classes.name}>
          {row.name}
        </PlayerLink>
        {row.isFriend && (
          <Badge size="xs" variant="light" color="brand" className={classes.tag}>
            <Trans comment="Small tag next to a player in the rankings who is your friend">Friend</Trans>
          </Badge>
        )}
      </span>
      <span className={classes.form}>
        <VisuallyHidden>
          <Plural
            value={form.length}
            one="Last match"
            other="Last # matches"
            comment="Heading for a player's latest match results"
          />
        </VisuallyHidden>
        {form.map((result, index) => (
          <span key={index} className={classes.result} data-result={result}>
            <span aria-hidden>{i18n._(RESULT_LABELS[result].short)}</span>
            <VisuallyHidden>{i18n._(RESULT_LABELS[result].label)}</VisuallyHidden>
          </span>
        ))}
      </span>
      <span className={classes.meta}>
        <span>
          <Plural value={matches} one="# match" other="# matches" comment="Rankings row: matches played this year" />
        </span>
        <span>
          <Trans comment="Rankings row: share of matches won, e.g. 58% won">{winRate} won</Trans>
        </span>
      </span>
      <span className={classes.rating}>
        <VisuallyHidden>
          <Trans comment="Read out before a player's rating number">Rating</Trans>{' '}
        </VisuallyHidden>
        {row.rating}
      </span>
    </li>
  );
};

const ViewerNote: FC<{ unlisted: boolean }> = ({ unlisted }) => {
  const visibility = useShuttleKaosSettings({ select: selectVisibility });
  let text: ReactNode;
  if (visibility.data === StatsVisibility.enum.nobody) {
    text = <Trans>You're hidden from rankings. You can change that in your account menu.</Trans>;
  } else if (visibility.data === StatsVisibility.enum.friends) {
    text = <Trans>Only your friends see you here.</Trans>;
  } else if (unlisted && !visibility.isPending) {
    text = <Trans>You're not on this list yet.</Trans>;
  } else {
    return null;
  }
  return (
    <p className={classes.viewer}>
      <Info aria-hidden />
      {text}
    </p>
  );
};

export const RankingList: FC<{ pick: RankingPick }> = ({ pick }) => {
  const { t } = useLingui();
  const rankings = useRankings(pick);

  if (rankings.isError) {
    return (
      <LoadError
        title={t`Couldn't load the rankings`}
        error={rankings.error}
        retrying={rankings.isRefetching}
        onRetry={() => void rankings.refetch()}
      />
    );
  }
  if (!rankings.data) return <RankingSkeleton />;

  const { rows, me, total } = rankings.data;
  const year = String(rankings.data.year);
  const shown = rows.length;
  const pinned = me && !rows.some((r) => r.isMe) ? me : null;

  return (
    <section className={classes.panel}>
      <div className={classes.notes}>
        <p className={classes.note}>
          <Trans>
            Ratings count public sessions in {year}. Play {MIN_RANKED_MATCHES} matches to get on the list.
          </Trans>
        </p>
        <ViewerNote unlisted={!me && shown > 0} />
      </div>
      {shown === 0 ? (
        <p className={classes.nobody}>
          <Trans>Nobody is ranked here yet.</Trans>
        </p>
      ) : (
        <ol className={`${classes.list} tabular`}>
          {rows.map((row) => (
            <Row key={row.profileId} row={row} />
          ))}
          {pinned && (
            <>
              <li className={classes.gap} aria-hidden />
              <Row row={pinned} />
            </>
          )}
        </ol>
      )}
      {total > shown && shown > 0 && (
        <p className={classes.more}>
          <Trans comment="Under the rankings list when it is cut off, e.g. Top 100 of 240 players">
            Top {shown} of {total} players
          </Trans>
        </p>
      )}
    </section>
  );
};
