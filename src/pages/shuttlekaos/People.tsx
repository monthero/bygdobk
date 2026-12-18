import { Avatar, type MantineSize } from '@mantine/core';
import { memo, type FC } from 'react';

import { PersonAvatar } from '~/components/auth/PersonAvatar';
import { listFormat } from '~/i18n/current';

import { isMe, namesOf, type ShownPlayer } from './labels';
import { PlayerLink } from './PlayerLink';

import classes from './People.module.css';

type AvatarProps = { player: Pick<ShownPlayer, 'name' | 'avatarUrl' | 'realName'>; size?: MantineSize | number };

export const PlayerAvatar: FC<AvatarProps> = ({ player, size }) => (
  <PersonAvatar
    name={player.realName ?? player.name}
    avatarUrl={player.avatarUrl}
    size={size}
    data-me={isMe(player) || undefined}
  />
);

type Named = Pick<ShownPlayer, 'name' | 'realName' | 'profileId'>;

export const LinkedNames: FC<{ players: Named[] }> = ({ players }) => {
  const sorted = players.toSorted((a, b) => Number(isMe(b)) - Number(isMe(a)));
  const queue = sorted.values();
  return listFormat()
    .formatToParts(sorted.map((p) => p.name))
    .map((part, index) => {
      if (part.type !== 'element') return part.value;
      return (
        <PlayerLink key={index} profileId={queue.next().value?.profileId}>
          {part.value}
        </PlayerLink>
      );
    });
};

type Props = {
  players: ShownPlayer[];
  size?: MantineSize | number;
  stacked?: boolean;
  end?: boolean;
  linked?: boolean;
  wrap?: boolean;
};

export const PlayerNames = memo<Props>(({ players, size = 'sm', stacked, end, linked, wrap }) => {
  if (stacked) {
    return (
      <span className={classes.lines} data-end={end || undefined} data-wrap={wrap || undefined}>
        {players.map((p) => (
          <span key={p.id} className={classes.entrant}>
            <PlayerAvatar player={p} size={size} />
            <span className={classes.name} data-me={isMe(p) || undefined}>
              {linked ? <PlayerLink profileId={p.profileId}>{p.name}</PlayerLink> : p.name}
            </span>
          </span>
        ))}
      </span>
    );
  }
  return (
    <span className={classes.entrant}>
      <Avatar.Group spacing={4} className={classes.avatars}>
        {players.map((p) => (
          <PlayerAvatar key={p.id} player={p} size={size} />
        ))}
      </Avatar.Group>
      <span className={classes.name} data-me={players.some(isMe) || undefined}>
        {linked ? <LinkedNames players={players} /> : namesOf(players)}
      </span>
    </span>
  );
});
