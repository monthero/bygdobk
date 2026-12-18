import { Trans } from '@lingui/react/macro';
import { VisuallyHidden } from '@mantine/core';
import { Fragment, type FC } from 'react';

import { Trophy, UsersThree } from '~/components/ui';
import type { SessionWinner } from '~/shuttlekaos/model';

import { PlayerLink } from '../PlayerLink';

import classes from './SessionPeople.module.css';

const SHOWN = 2;

const More: FC<{ count: number }> = ({ count }) => count > 0 && <span className={classes.more}>+{count}</span>;

export const FriendNames: FC<{ names: string[] }> = ({ names }) =>
  names.length > 0 && (
    <span className={classes.people} data-kind="friends">
      <UsersThree aria-hidden />
      <VisuallyHidden>
        <Trans comment="Read before the names of your friends who are in a session">Friends here:</Trans>
      </VisuallyHidden>
      <span className={classes.names}>{names.slice(0, SHOWN).join(', ')}</span>
      <More count={names.length - SHOWN} />
    </span>
  );

export const WinnerNames: FC<{ winners: SessionWinner[]; plain?: boolean }> = ({ winners, plain }) =>
  winners.length > 0 && (
    <span className={classes.people} data-kind="winners">
      <Trophy aria-hidden />
      <VisuallyHidden>
        <Trans comment="Read before the name of the player who won a session">Winner:</Trans>
      </VisuallyHidden>
      <span className={classes.names}>
        {winners.slice(0, SHOWN).map((winner, index) => (
          <Fragment key={winner.name}>
            {index > 0 && ', '}
            {plain ? winner.name : <PlayerLink profileId={winner.profileId}>{winner.name}</PlayerLink>}
          </Fragment>
        ))}
      </span>
      <More count={winners.length - SHOWN} />
    </span>
  );
