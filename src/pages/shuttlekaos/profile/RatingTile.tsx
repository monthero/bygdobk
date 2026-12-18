import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { Skeleton } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import type { FC } from 'react';

import { ArrowRight } from '~/components/ui';
import { LoadError } from '~/pages/board/LoadError';
import { MIN_RANKED_MATCHES } from '~/shuttlekaos/rankings';
import { usePlayerRating, type PlayerRating } from '~/shuttlekaos/social';
import { wallNow } from '~/utils/dates';

import classes from './RatingTile.module.css';

const RatingBody: FC<{ rating: PlayerRating }> = ({ rating }) => {
  if (!rating) {
    const year = wallNow().year();
    return (
      <>
        <span className={classes.label}>
          <Trans comment="Label of the rating tile on a player profile">Rating</Trans>
        </span>
        <span className={classes.title}>
          <Trans>No ranked matches in {year}</Trans>
        </span>
      </>
    );
  }
  const { year, matches, won } = rating;
  const label = (
    <span className={classes.label}>
      <Trans comment="Label above a player's rating for one calendar year, e.g. 2026 rating">{year} rating</Trans>
    </span>
  );
  if (!rating.ranked) {
    return (
      <>
        {label}
        <span className={classes.title}>
          <Trans comment="A player has too few matches this year to get a rating">Not ranked yet</Trans>
        </span>
        <span className={classes.sub}>
          <Plural
            value={Math.max(MIN_RANKED_MATCHES - matches, 1)}
            one="# more match to get a rating"
            other="# more matches to get a rating"
          />
        </span>
      </>
    );
  }
  return (
    <>
      {label}
      <span className={classes.big}>{rating.rating}</span>
      <span className={classes.sub}>
        <Plural
          value={matches}
          one={`# match, ${won} won`}
          other={`# matches, ${won} won`}
          comment="Under a player's rating: ranked matches played and won this year"
        />
      </span>
    </>
  );
};

export const RatingTile: FC<{ profileId: string }> = ({ profileId }) => {
  const { t } = useLingui();
  const rating = usePlayerRating(profileId);

  if (rating.isPending) return <Skeleton height={128} radius="lg" aria-busy />;
  if (rating.isError) {
    return (
      <LoadError
        title={t`Couldn't load the rating`}
        error={rating.error}
        retrying={rating.isRefetching}
        onRetry={() => void rating.refetch()}
      />
    );
  }
  return (
    <Link to="/shuttlekaos/rangering" className={classes.tile}>
      <RatingBody rating={rating.data} />
      <span className={classes.more}>
        <Trans comment="Link on a player's rating tile: opens the Rankings tab">See the rankings</Trans>
        <ArrowRight aria-hidden />
      </span>
    </Link>
  );
};
