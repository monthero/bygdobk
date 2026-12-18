import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { ActionIcon, Button, Skeleton, Table, Text, Tooltip, VisuallyHidden } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Link, useNavigate } from '@tanstack/react-router';
import { memo, useState, type FC } from 'react';

import { useSessionUserId } from '~/components/auth/hooks';
import { ArrowCounterClockwise, X } from '~/components/ui';
import { LoadError } from '~/pages/board/LoadError';
import type { PastSession, SessionWinner } from '~/shuttlekaos/model';
import { PAST_PAGE_SIZE, usePastSessions } from '~/shuttlekaos/queries';
import { useUi } from '~/stores/ui';

import { BRAND, durationText, formatStart, sessionMinutes, stop, TABLE_QUERY } from '../labels';
import { useLocations } from '../locations';
import { SessionPager } from '../PublicSessions';
import { SessionLink, SessionRow, SessionTable } from '../SessionTable';
import { FormatCell } from '../SettingsSummary';
import { HomeSection } from './SessionCards';
import { FriendNames, WinnerNames } from './SessionPeople';

import tables from '../SessionTables.module.css';
import classes from './PastSessions.module.css';

const SKELETONS = [0, 1, 2];
const EMPTY: PastSession[] = [];

const hasProfile = (winner: SessionWinner) => winner.profileId !== null;
const selectOpenLogin = (s: ReturnType<typeof useUi.getState>) => s.openLogin;

type HallProps = { hall: string | null; onHallChange: (hall: string | null) => void };

const usePlayAgain = (code: string) => {
  const navigate = useNavigate();
  const userId = useSessionUserId();
  const openLogin = useUi(selectOpenLogin);
  return () => {
    if (!userId) {
      openLogin();
      return;
    }
    void navigate({ to: '/shuttlekaos/ny', search: { fra: code } });
  };
};

const Counts: FC<{ session: PastSession }> = ({ session }) => {
  const organizer = session.organizerName;
  return (
    <Text size="xs" c="dimmed" className={classes.counts}>
      <span>
        <Trans comment="Who organizes a session">By {organizer}</Trans>
      </span>
      <span>
        <Plural value={session.playerCount} one="# player" other="# players" />
      </span>
      <span>
        <Plural value={session.matchCount} one="# match" other="# matches" />
      </span>
    </Text>
  );
};

const playedText = (session: PastSession) => (session.startedAt ? formatStart(session.startedAt) : null);

const PastRow = memo<{ session: PastSession }>(({ session }) => (
  <li className={classes.row}>
    <Link to="/shuttlekaos/$code" params={{ code: session.shareCode }} className={classes.rowLink}>
      <span className={classes.rowTop}>
        <span className={classes.rowTitle}>{session.title || BRAND}</span>
        <span className={classes.rowDate}>{playedText(session)}</span>
      </span>
      <span className={classes.rowMeta}>
        <WinnerNames winners={session.winners} plain />
        <span>
          <Plural value={session.playerCount} one="# player" other="# players" />
        </span>
        {session.location && <span className={classes.rowHall}>{session.location.name}</span>}
      </span>
      <FriendNames names={session.friends} />
    </Link>
    <PlayAgainIcon session={session} size={44} />
  </li>
));

const PlayAgainIcon: FC<{ session: PastSession; size?: number }> = ({ session, size = 36 }) => {
  const { t } = useLingui();
  const playAgain = usePlayAgain(session.shareCode);
  const title = session.title || BRAND;
  return (
    <Tooltip label={t`Play again with the same setup`} withArrow>
      <ActionIcon
        variant="default"
        radius="xl"
        size={size}
        aria-label={t`Play ${title} again with the same setup`}
        onClick={playAgain}
      >
        <ArrowCounterClockwise />
      </ActionIcon>
    </Tooltip>
  );
};

const PastTable: FC<{ sessions: PastSession[] } & HallProps> = ({ sessions, hall, onHallChange }) => {
  const { t } = useLingui();
  return (
    <SessionTable
      head={
        <>
          <Table.Th>
            <Trans comment="Table heading: who won the session">Winner</Trans>
          </Table.Th>
          <Table.Th className={tables.num}>
            <VisuallyHidden>
              <Trans comment="Table heading for the Play again button">Play again</Trans>
            </VisuallyHidden>
          </Table.Th>
        </>
      }
    >
      {sessions.map((session) => {
        const minutes = sessionMinutes(session);
        const place = session.location;
        return (
          <SessionRow key={session.id} code={session.shareCode}>
            <Table.Td>
              <div className={tables.stacked}>
                {playedText(session)}
                {minutes !== null && minutes > 0 && (
                  <Text size="xs" c="dimmed">
                    {durationText(minutes)}
                  </Text>
                )}
              </div>
            </Table.Td>
            <Table.Td className={tables.main}>
              <SessionLink code={session.shareCode} title={session.title} />
              <Counts session={session} />
              <FriendNames names={session.friends} />
            </Table.Td>
            <Table.Td onClick={place && place.locationId !== hall ? stop : undefined}>
              {place && place.locationId !== hall ? (
                <Tooltip label={t`Show sessions at ${place.name}`} withArrow>
                  <button type="button" className={classes.hall} onClick={() => onHallChange(place.locationId)}>
                    {place.name}
                  </button>
                </Tooltip>
              ) : (
                (place?.name ?? '–')
              )}
            </Table.Td>
            <Table.Td>
              <FormatCell format={session.format} style={session.style} levels={session.levels} />
            </Table.Td>
            <Table.Td className={classes.winner} onClick={session.winners.some(hasProfile) ? stop : undefined}>
              {session.winners.length > 0 ? <WinnerNames winners={session.winners} /> : '–'}
            </Table.Td>
            <Table.Td className={tables.num} onClick={stop}>
              <PlayAgainIcon session={session} />
            </Table.Td>
          </SessionRow>
        );
      })}
    </SessionTable>
  );
};

export const PastSessions: FC<HallProps> = ({ hall, onHallChange }) => {
  const { t } = useLingui();
  const wide = useMediaQuery(TABLE_QUERY);
  const [paged, setPaged] = useState({ hall, page: 1 });
  const page = paged.hall === hall ? paged.page : 1;
  const past = usePastSessions(page, hall);
  const halls = useLocations().data;
  const sessions = past.data?.items ?? EMPTY;
  const hallName =
    halls?.find((listed) => listed.locationId === hall)?.name ??
    sessions.find((session) => session.location?.locationId === hall)?.location?.name;
  const pages = Math.ceil((past.data?.total ?? 0) / PAST_PAGE_SIZE);

  if (past.data?.total === 0 && !hall) return null;

  const clear = hall && (
    <Button
      size="xs"
      radius="xl"
      variant="light"
      color="brand"
      rightSection={<X />}
      aria-label={
        hallName ? t`Show past sessions at all halls, not only ${hallName}` : t`Show past sessions at all halls`
      }
      onClick={() => onHallChange(null)}
    >
      {hallName ?? <Trans comment="Filter chip while the hall name is loading">One hall</Trans>}
    </Button>
  );

  return (
    <HomeSection
      title={<Trans comment="Heading for public sessions that are over, newest first">Recently played</Trans>}
      action={clear}
    >
      {past.isPending && (
        <div className={classes.grid} aria-busy>
          {SKELETONS.map((i) => (
            <Skeleton key={i} height={wide ? 56 : 68} radius="lg" />
          ))}
        </div>
      )}
      {past.isError && (
        <LoadError
          title={t`Couldn't load past sessions`}
          error={past.error}
          retrying={past.isRefetching}
          onRetry={() => void past.refetch()}
        />
      )}
      {past.data?.total === 0 && (
        <Text c="dimmed">
          <Trans>No sessions played here yet.</Trans>
        </Text>
      )}
      {sessions.length > 0 && wide && <PastTable sessions={sessions} hall={hall} onHallChange={onHallChange} />}
      {sessions.length > 0 && !wide && (
        <ul className={classes.rows}>
          {sessions.map((session) => (
            <PastRow key={session.id} session={session} />
          ))}
        </ul>
      )}
      {pages > 1 && <SessionPager total={pages} value={page} onChange={(next) => setPaged({ hall, page: next })} />}
    </HomeSection>
  );
};
