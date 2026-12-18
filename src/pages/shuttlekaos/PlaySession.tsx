import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { ActionIcon, Alert, Box, Button, CloseButton, Group, Stack, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';

import {
  ArrowLeft,
  ArrowRight,
  ArrowUUpLeft,
  Check,
  FlagCheckered,
  Play,
  ResponsiveModal,
  ShareNetwork,
  Trophy,
} from '~/components/ui';
import { numberFormat } from '~/i18n/current';
import {
  addRound,
  canAddRound,
  canUndoRound,
  finishSession,
  gamesProblem,
  isRoundComplete,
  roundsLeft,
  setScore,
  undoRound,
} from '~/shuttlekaos/engine';
import { SessionStatus, type Game, type Match, type Round, type Session } from '~/shuttlekaos/model';
import type { SessionView as SessionData } from '~/shuttlekaos/queries';
import { SESSION_IDLE_MINUTES } from '~/shuttlekaos/store';
import { useUi } from '~/stores/ui';

import { LiveBadge } from './Fallbacks';
import { FocusToggle } from './FocusToggle';
import { StickyBar } from './FormParts';
import { endedAutomatically, playerMap, resume, shownSession, YOU } from './labels';
import { ClaimNotice } from './LinkPlayers';
import { RoundDone } from './RoundDone';
import { RoundReview } from './RoundReview';
import { ScoreSheet } from './ScoreSheet';
import { SessionChat } from './SessionChat';
import { SessionMenu } from './SessionMenu';
import { SessionView } from './SessionView';
import { ShareButton } from './ShareButton';
import { useSessionSave } from './useSessionSave';
import { useShareSession } from './useShareSession';

const HOURS_PER_MINUTE = 1 / 60;
const IDLE_HOURS: Intl.NumberFormatOptions = { style: 'unit', unit: 'hour', unitDisplay: 'long' };
const EMPTY_MATCHES: Match[] = [];

const lastDoneRound = (session: Session) =>
  session.rounds.findLast((r) => isRoundComplete(session, r.number))?.number ?? 0;

const openCourts = (session: Session) =>
  (session.rounds.at(-1)?.matches ?? EMPTY_MATCHES).filter((m) => gamesProblem(session.settings, m.games) !== null)
    .length;

const AutoEndedNotice: FC<{ onResume: () => void; pending: boolean }> = ({ onResume, pending }) => {
  const idle = numberFormat(IDLE_HOURS).format(SESSION_IDLE_MINUTES * HOURS_PER_MINUTE);
  return (
    <Alert color="yellow" variant="light" icon={<FlagCheckered />}>
      <Group justify="space-between" gap="sm">
        <Text size="sm" flex={1} miw="16ch">
          <Trans>This session ended by itself after {idle} without new scores.</Trans>
        </Text>
        <Button size="sm" variant="white" color="dark" leftSection={<Play />} loading={pending} onClick={onResume}>
          <Trans>Keep playing</Trans>
        </Button>
      </Group>
    </Alert>
  );
};

const RoundDoneBanner: FC<{ round: number; onOpen: () => void; onDismiss: () => void }> = ({
  round,
  onOpen,
  onDismiss,
}) => (
  <Alert color="teal" variant="light" icon={<Trophy />} withCloseButton={false}>
    <Group justify="space-between" gap="xs" wrap="nowrap">
      <Button variant="subtle" color="teal" size="compact-md" h={44} rightSection={<ArrowRight />} onClick={onOpen}>
        <Trans>Round {round} done – see standings</Trans>
      </Button>
      <CloseButton onClick={onDismiss} />
    </Group>
  </Alert>
);

const RoundBar: FC<{
  session: Session;
  pending: boolean;
  onNext: () => void;
  onFinish: () => void;
  onUndo: () => void;
  onReview?: () => void;
}> = ({ session, pending, onNext, onFinish, onUndo, onReview }) => {
  const [asking, ask] = useDisclosure(false);
  const left = openCourts(session);
  const lastPlanned = roundsLeft(session) === 0;
  const canUndo = canUndoRound(session);
  const round = session.rounds.at(-1)?.number ?? 0;

  let reason = null;
  if (left > 0) {
    reason = <Plural value={left} one="# court still needs a score." other="# courts still need a score." />;
  } else if (onReview) reason = <Trans>All scores are in. Check them before you move on.</Trans>;
  else if (lastPlanned) reason = <Trans>That was the last round. Time for the results!</Trans>;

  let action: ReactNode = (
    <Button
      size="lg"
      fullWidth
      rightSection={<ArrowRight />}
      disabled={!canAddRound(session)}
      loading={pending}
      onClick={onNext}
    >
      <Trans>Next round</Trans>
    </Button>
  );
  if (onReview) {
    action = (
      <Button size="lg" fullWidth leftSection={<Check />} onClick={onReview}>
        <Trans>Check round scores</Trans>
      </Button>
    );
  } else if (lastPlanned) {
    action = (
      <Button
        size="lg"
        fullWidth
        leftSection={<FlagCheckered />}
        disabled={left > 0}
        loading={pending}
        onClick={onFinish}
      >
        <Trans>Finish session</Trans>
      </Button>
    );
  }

  return (
    <>
      <StickyBar reason={reason}>
        <Group gap="sm" wrap="nowrap" grow={canUndo}>
          {canUndo && (
            <Button size="lg" variant="default" leftSection={<ArrowUUpLeft />} onClick={ask.open}>
              <Trans>Undo round</Trans>
            </Button>
          )}
          {action}
        </Group>
      </StickyBar>
      <ResponsiveModal opened={asking} onClose={ask.close} title={<Trans>Take back round {round}?</Trans>}>
        <Stack gap="md">
          <Text>
            <Trans>The new draw goes away and you're back on the previous round.</Trans>
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={ask.close} data-autofocus>
              <Trans>Cancel</Trans>
            </Button>
            <Button
              leftSection={<ArrowUUpLeft />}
              loading={pending}
              onClick={() => {
                onUndo();
                ask.close();
              }}
            >
              <Trans>Undo round</Trans>
            </Button>
          </Group>
        </Stack>
      </ResponsiveModal>
    </>
  );
};

const selectSetAutoHide = (s: ReturnType<typeof useUi.getState>) => s.setAutoHideHeader;
const selectSetFocus = (s: ReturnType<typeof useUi.getState>) => s.setFocusMode;

const LobbyBar: FC<{ code: string; title: string }> = ({ code, title }) => {
  const { t } = useLingui();
  const { share, label } = useShareSession(true);
  return (
    <StickyBar>
      <Group gap="sm" wrap="nowrap">
        <ActionIcon
          component={Link}
          to="/shuttlekaos"
          variant="default"
          size={50}
          radius="md"
          aria-label={t({
            message: 'Back to lobby',
            comment: 'Button on a finished session, goes to the ShuttleKaos start page',
          })}
        >
          <ArrowLeft />
        </ActionIcon>
        <Button size="lg" flex={1} leftSection={<ShareNetwork />} onClick={() => share(code, title)}>
          {label}
        </Button>
      </Group>
    </StickyBar>
  );
};

export const PlaySession: FC<{ view: SessionData }> = ({ view }) => {
  const { isOwner, myPlayerId, shareCode, session: stored } = view;
  const save = useSessionSave();
  const session = shownSession(stored);
  const { i18n } = useLingui();
  const you = i18n._(YOU);
  const players = useMemo(() => playerMap(session.players, myPlayerId, you), [session.players, myPlayerId, you]);
  const running = session.status === SessionStatus.enum.running;
  const [editing, setEditing] = useState<string | null>(null);
  const [doneRound, setDoneRound] = useState<number | null>(null);
  const [reviewDue, setReviewDue] = useState(false);
  const [reviewed, setReviewed] = useState<Round | null>(null);
  const [confirmedRound, setConfirmedRound] = useState<number | null>(null);
  const latestDone = lastDoneRound(session);
  const [seenRound, setSeenRound] = useState(latestDone);
  const autoFinished = useRef(false);
  const setAutoHideHeader = useUi(selectSetAutoHide);
  const setFocusMode = useUi(selectSetFocus);

  useEffect(() => {
    setAutoHideHeader(true);
    return () => {
      setAutoHideHeader(false);
      setFocusMode(false);
    };
  }, [setAutoHideHeader, setFocusMode]);

  useEffect(() => {
    if (!isOwner || session === stored || autoFinished.current) return;
    autoFinished.current = true;
    save.mutate(session);
  }, [isOwner, session, stored, save]);

  const match = editing ? session.rounds.flatMap((r) => r.matches).find((m) => m.id === editing) : undefined;
  const current = session.rounds.at(-1);
  const canScore = isOwner && running;
  const complete = current !== undefined && isRoundComplete(session, current.number);
  const unconfirmed = canScore && complete && current.number !== confirmedRound;

  // The optimistic score reaches the cache a tick after the tap.
  if (reviewDue && complete) {
    setReviewDue(false);
    setReviewed(current);
  }

  const saveScore = (matchId: string, games: Game[]) => {
    const next = setScore(session, matchId, games);
    save.mutate(next);
    setEditing(null);
    if (current && !complete && isRoundComplete(next, current.number)) {
      setConfirmedRound(null);
      if (!reviewed) setReviewDue(true);
    }
  };

  const confirm = () => {
    if (!current) return;
    setConfirmedRound(current.number);
    setReviewed(null);
    setDoneRound(current.number);
  };

  const next = () => {
    save.mutate(addRound(session), { onSuccess: () => setDoneRound(null) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const undo = () => save.mutate(undoRound(session), { onSuccess: () => setDoneRound(null) });

  const finish = () => {
    save.mutate(finishSession(session), { onSuccess: () => setDoneRound(null) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showBanner = !isOwner && running && latestDone > seenRound && doneRound === null;

  return (
    <>
      <SessionView
        session={session}
        highlight={myPlayerId}
        onScore={canScore ? saveScore : undefined}
        onEdit={canScore ? setEditing : undefined}
        actions={
          <>
            {!isOwner && running && (
              <Box visibleFrom="sm">
                <LiveBadge size="lg" />
              </Box>
            )}
            <SessionChat view={view} />
            <FocusToggle />
            <ShareButton
              code={shareCode}
              title={session.title}
              finished={session.status === SessionStatus.enum.finished}
            />
            <SessionMenu view={view} hasOpenCourts={openCourts(session) > 0} onEnd={isOwner ? finish : undefined} />
          </>
        }
        notice={
          <>
            {isOwner && !running && endedAutomatically(session) && (
              <AutoEndedNotice pending={save.isPending} onResume={() => save.mutate(resume(session))} />
            )}
            <ClaimNotice view={view} session={session} />
            {showBanner && (
              <RoundDoneBanner
                round={latestDone}
                onOpen={() => setDoneRound(latestDone)}
                onDismiss={() => setSeenRound(latestDone)}
              />
            )}
          </>
        }
        footer={
          running ? (
            isOwner && (
              <RoundBar
                session={session}
                pending={save.isPending}
                onNext={next}
                onFinish={finish}
                onUndo={undo}
                onReview={unconfirmed ? () => setReviewed(current) : undefined}
              />
            )
          ) : (
            <LobbyBar code={shareCode} title={session.title} />
          )
        }
      />

      {reviewed && canScore && current && (
        <RoundReview
          round={current}
          before={reviewed}
          settings={session.settings}
          players={players}
          left={openCourts(session)}
          pending={save.isPending}
          failed={save.isError}
          onScore={saveScore}
          onEdit={setEditing}
          onConfirm={confirm}
          onClose={() => setReviewed(null)}
        />
      )}

      {match && (
        <ScoreSheet
          key={match.id}
          settings={session.settings}
          match={match}
          players={players}
          onSave={(games) => saveScore(match.id, games)}
          onClose={() => setEditing(null)}
        />
      )}

      {doneRound !== null && (
        <RoundDone
          session={session}
          round={doneRound}
          players={players}
          last={roundsLeft(session) === 0}
          pending={save.isPending}
          onNext={canScore ? next : undefined}
          onFinish={canScore ? finish : undefined}
          onClose={() => {
            setDoneRound(null);
            setSeenRound(latestDone);
          }}
        />
      )}
    </>
  );
};
