import { Trans, useLingui } from '@lingui/react/macro';
import { Container, Skeleton } from '@mantine/core';
import { getRouteApi } from '@tanstack/react-router';
import type { FC, ReactNode } from 'react';
import { z } from 'zod';

import { useAuthReady, useSessionUserId } from '~/components/auth/hooks';
import { Globe, LockSimple, Shuttle } from '~/components/ui';
import { LoadError } from '~/pages/board/LoadError';
import { ShuttleKaosError } from '~/shuttlekaos/queries';
import { usePlayerProfile, type PlayerProfile } from '~/shuttlekaos/social';
import { ShuttleKaosProblem } from '~/shuttlekaos/store';

import { BrandHeader } from '../BrandHeader';
import { LoginPrompt } from '../LoginPrompt';
import { EmptyPanel, StatsSkeleton, StatsView } from '../MyStats';
import { PlayerAvatar } from '../People';
import { useKaosTitle } from '../useKaosTitle';
import { FriendControl } from './FriendControl';
import { RatingTile } from './RatingTile';

import classes from './PlayerPage.module.css';

const route = getRouteApi('/shuttlekaos/spiller/$profileId');

const ProfileId = z.uuid();
const RETRIES = 2;
const AVATAR_SIZE = 56;

const isNotFound = (error: unknown) =>
  error instanceof ShuttleKaosError && error.problem === ShuttleKaosProblem.enum.notFound;

const retryUnlessNotFound = (failures: number, error: Error) => !isNotFound(error) && failures < RETRIES;

const PlayerStats: FC<{ profile: PlayerProfile }> = ({ profile }) => {
  if (!profile.statsVisible) {
    const shortName = profile.firstName ?? profile.name;
    return (
      <p className={classes.private}>
        <LockSimple aria-hidden />
        <Trans>{shortName} keeps their stats private.</Trans>
      </p>
    );
  }
  if (!profile.stats || profile.stats.totals.sessions === 0) {
    return <EmptyPanel title={<Trans>No public sessions yet</Trans>} />;
  }
  return (
    <>
      <p className={classes.note}>
        <Globe aria-hidden />
        <Trans comment="Note above a player's stats: they only count sessions that are public">
          Public sessions only
        </Trans>
      </p>
      <StatsView stats={profile.stats} />
    </>
  );
};

const Profile: FC<{ profile: PlayerProfile }> = ({ profile }) => (
  <>
    {profile.statsVisible && <RatingTile profileId={profile.profileId} />}
    <PlayerStats profile={profile} />
  </>
);

const ProfileSkeleton: FC = () => (
  <>
    <Skeleton height={136} radius="lg" aria-busy />
    <StatsSkeleton />
  </>
);

const SHUTTLE = <Shuttle />;

const NotFound: FC = () => (
  <EmptyPanel icon={SHUTTLE} title={<Trans>We can't find this player</Trans>}>
    <Trans>The link may be wrong, or the account is gone.</Trans>
  </EmptyPanel>
);

export const PlayerPage: FC = () => {
  const { t } = useLingui();
  const { profileId } = route.useParams();
  const ready = useAuthReady();
  const userId = useSessionUserId();
  const valid = ProfileId.safeParse(profileId).success;
  const profile = usePlayerProfile(profileId, { enabled: valid, retry: retryUnlessNotFound });
  useKaosTitle(profile.data?.name ?? t({ message: 'Player', comment: 'Browser tab title for a player profile' }));

  let body: ReactNode;
  if (ready && !userId) {
    body = (
      <LoginPrompt>
        <Trans>Log in to see players.</Trans>
      </LoginPrompt>
    );
  } else if (profile.data) {
    body = <Profile profile={profile.data} />;
  } else if (!valid || isNotFound(profile.error)) {
    body = <NotFound />;
  } else if (profile.isError) {
    body = (
      <LoadError
        title={t`Couldn't load this player`}
        error={profile.error}
        retrying={profile.isRefetching}
        onRetry={() => void profile.refetch()}
      />
    );
  } else {
    body = <ProfileSkeleton />;
  }

  const player = userId ? profile.data : undefined;
  const pageTitle = <Trans comment="Page title of a page showing one player and their stats">Player profile</Trans>;

  return (
    <>
      <BrandHeader
        back="previous"
        eyebrow={player && pageTitle}
        title={player ? player.name : pageTitle}
        media={player && <PlayerAvatar player={player} size={AVATAR_SIZE} />}
        actions={player && <FriendControl profile={player} />}
      />
      <Container size="md" py="lg" className={classes.page}>
        {body}
      </Container>
    </>
  );
};
