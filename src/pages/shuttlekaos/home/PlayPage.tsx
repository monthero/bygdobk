import { Trans, useLingui } from '@lingui/react/macro';
import type { FC } from 'react';

import { useAuthReady, useProfile, useSessionUserId } from '~/components/auth/hooks';
import { LoadError } from '~/pages/board/LoadError';
import { SessionStatus, type SessionSummary } from '~/shuttlekaos/model';
import { useMyActiveSessions } from '~/shuttlekaos/queries';
import type { User } from '~/stores/auth';

import { firstName } from '../labels';
import { LoginPrompt } from '../LoginPrompt';
import { PublicSessions } from '../PublicSessions';
import { useKaosTitle } from '../useKaosTitle';
import { HowItWorks } from './HowItWorks';
import { JoinCode } from './JoinCode';
import { PageHead } from './PageHead';
import { HomeSection, SessionGrid } from './SessionCards';
import { useFreshPlayer } from './useFreshPlayer';

import classes from './PlayPage.module.css';

const EMPTY_SUMMARIES: SessionSummary[] = [];

const selectFirstName = (user: User) => user.firstName ?? firstName(user.name);
const byStatus = (sessions: SessionSummary[]) => Map.groupBy(sessions, (s) => s.status);

const Greeting: FC = () => {
  const userId = useSessionUserId();
  const name = useProfile({ select: selectFirstName }).data;
  return (
    <PageHead
      eyebrow={
        userId && name ? (
          <Trans comment="Greeting with your first name">Hi {name}</Trans>
        ) : (
          <Trans comment="Greeting when we don't know your name">Welcome</Trans>
        )
      }
      title={<Trans>Ready for chaos?</Trans>}
    />
  );
};

const MySessions: FC = () => {
  const { t } = useLingui();
  const active = useMyActiveSessions({ select: byStatus });

  if (active.isError) {
    return (
      <LoadError
        title={t`Couldn't load your sessions`}
        error={active.error}
        retrying={active.isRefetching}
        onRetry={() => void active.refetch()}
      />
    );
  }
  const running = active.data?.get(SessionStatus.enum.running) ?? EMPTY_SUMMARIES;
  const waiting = active.data?.get(SessionStatus.enum.open) ?? EMPTY_SUMMARIES;
  if (running.length === 0 && waiting.length === 0) return null;
  return (
    <div className={classes.mine}>
      {running.length > 0 && (
        <HomeSection title={<Trans comment="Heading for your sessions being played right now">Playing now</Trans>}>
          <SessionGrid summaries={running} />
        </HomeSection>
      )}
      {waiting.length > 0 && (
        <HomeSection title={<Trans comment="Heading for your sessions that haven't started">Waiting to start</Trans>}>
          <SessionGrid summaries={waiting} />
        </HomeSection>
      )}
    </div>
  );
};

export const PlayPage: FC = () => {
  const { t } = useLingui();
  useKaosTitle(
    t({ message: 'Play', context: 'ShuttleKaos: play games', comment: 'Browser tab title for the ShuttleKaos home' }),
  );
  const ready = useAuthReady();
  const userId = useSessionUserId();
  const fresh = useFreshPlayer();

  return (
    <>
      <Greeting />
      {userId && <MySessions />}
      <JoinCode />
      {fresh && <HowItWorks withAbout />}
      <HomeSection title={<Trans comment="Heading for sessions anyone can join">Public sessions</Trans>}>
        <PublicSessions />
      </HomeSection>
      {ready && !userId && (
        <LoginPrompt>
          <Trans>Log in to start or join sessions and keep your history. Watching works without it.</Trans>
        </LoginPrompt>
      )}
    </>
  );
};
