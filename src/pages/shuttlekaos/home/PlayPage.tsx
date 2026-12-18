import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Skeleton } from '@mantine/core';
import { getRouteApi } from '@tanstack/react-router';
import type { FC } from 'react';

import { useAuthReady, useProfile, useSessionUserId } from '~/components/auth/hooks';
import { LoadError } from '~/pages/board/LoadError';
import { SessionStatus, type Activity, type SessionSummary } from '~/shuttlekaos/model';
import { useActivity, useMyActiveSessions } from '~/shuttlekaos/queries';
import type { User } from '~/stores/auth';

import { firstName } from '../labels';
import { LoginPrompt } from '../LoginPrompt';
import { PublicSessions } from '../PublicSessions';
import { useKaosTitle } from '../useKaosTitle';
import { HowItWorks } from './HowItWorks';
import { JoinCode } from './JoinCode';
import { PageHead } from './PageHead';
import { PastSessions } from './PastSessions';
import { HomeSection, SessionGrid } from './SessionCards';
import { useFreshPlayer } from './useFreshPlayer';

import classes from './PlayPage.module.css';

const route = getRouteApi('/shuttlekaos/_home/');

const EMPTY_SUMMARIES: SessionSummary[] = [];
const BUSY_FROM_SESSIONS = 3;
const BLANK_LINE = '\u00A0';

const selectShown = ({ recent, total }: Activity) => {
  if (recent.sessions >= BUSY_FROM_SESSIONS) return { ...recent, lately: true };
  return total.sessions > 0 ? { ...total, lately: false } : null;
};

const selectFirstName = (user: User) => user.firstName ?? firstName(user.name);
const selectHall = ({ hall }: { hall?: string }) => hall ?? null;
const byStatus = (sessions: SessionSummary[]) => Map.groupBy(sessions, (s) => s.status);

const useActivityText = () => {
  const { t } = useLingui();
  const activity = useActivity({ select: selectShown });
  const shown = activity.data;
  if (!shown) return activity.isPending ? BLANK_LINE : undefined;
  const sessions = plural(shown.sessions, { one: '# session', other: '# sessions' });
  const matches = plural(shown.matches, { one: '# match', other: '# matches' });
  return shown.lately
    ? t({
        message: `${sessions} and ${matches} played in the last 30 days`,
        comment: 'Activity line on the ShuttleKaos home, e.g. 12 sessions and 86 matches played in the last 30 days',
      })
    : t({
        message: `${sessions} and ${matches} played so far`,
        comment: 'Activity line on the ShuttleKaos home, e.g. 3 sessions and 20 matches played so far',
      });
};

const Greeting: FC = () => {
  const userId = useSessionUserId();
  const name = useProfile({ select: selectFirstName }).data;
  const activity = useActivityText();
  return (
    <PageHead
      sub={activity}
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
  if (active.isPending) return <Skeleton height={120} radius="lg" aria-busy />;
  const running = active.data.get(SessionStatus.enum.running) ?? EMPTY_SUMMARIES;
  const waiting = active.data.get(SessionStatus.enum.open) ?? EMPTY_SUMMARIES;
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
  const navigate = route.useNavigate();
  const hall = route.useSearch({ select: selectHall });
  const setHall = (next: string | null) =>
    void navigate({ search: { hall: next ?? undefined }, replace: true, resetScroll: false });

  return (
    <>
      <Greeting />
      <JoinCode />
      {userId && <MySessions />}
      <HomeSection title={<Trans comment="Heading for sessions anyone can join">Public sessions</Trans>}>
        <PublicSessions hall={hall} onHallChange={setHall} />
      </HomeSection>
      <PastSessions hall={hall} onHallChange={setHall} />
      {fresh && <HowItWorks withAbout />}
      {ready && !userId && (
        <LoginPrompt>
          <Trans>Log in to start or join sessions and keep your history. Watching works without it.</Trans>
        </LoginPrompt>
      )}
    </>
  );
};
