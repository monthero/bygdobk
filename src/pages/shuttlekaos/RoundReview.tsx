import { Plural, Trans } from '@lingui/react/macro';
import { Alert, Button, Stack, Text } from '@mantine/core';
import { useMemo, type FC } from 'react';

import { Check, PencilSimple, ResponsiveModal, StickyFooter, Warning } from '~/components/ui';
import type { Game, Round, Settings } from '~/shuttlekaos/model';

import { CourtCard } from './CourtCard';
import type { PlayerMap } from './labels';

import classes from './RoundReview.module.css';

const scoreText = (games: Game[]) => games.map(([home, away]) => `${home}–${away}`).join(', ');

const scoresOf = (round: Round) => new Map(round.matches.map((match) => [match.id, scoreText(match.games)]));

type Props = {
  round: Round;
  before: Round;
  settings: Settings;
  players: PlayerMap;
  left: number;
  pending: boolean;
  failed: boolean;
  onScore: (matchId: string, games: Game[]) => void;
  onEdit: (matchId: string) => void;
  onConfirm: () => void;
  onClose: () => void;
};

export const RoundReview: FC<Props> = ({
  round,
  before,
  settings,
  players,
  left,
  pending,
  failed,
  onScore,
  onEdit,
  onConfirm,
  onClose,
}) => {
  const earlier = useMemo(() => scoresOf(before), [before]);
  const number = round.number;

  return (
    <ResponsiveModal opened onClose={onClose} title={<Trans>Check round {number}</Trans>}>
      <Stack gap="md">
        <Text size="sm" c="dimmed">
          <Trans>Spot a mistake? Fix it here, then confirm.</Trans>
        </Text>
        <ul className={classes.list}>
          {round.matches.map((match) => {
            const was = earlier.get(match.id);
            return (
              <li key={match.id} className={classes.item}>
                <CourtCard match={match} settings={settings} players={players} onScore={onScore} onEdit={onEdit} />
                {was !== undefined && match.games.length > 0 && was !== scoreText(match.games) && (
                  <Text size="sm" className={classes.changed}>
                    <PencilSimple aria-hidden />
                    <Trans comment="Under a match whose score was just edited, e.g. Changed from 21–15">
                      Changed from {was}
                    </Trans>
                  </Text>
                )}
              </li>
            );
          })}
        </ul>
        <StickyFooter>
          {failed && !pending && (
            <Alert color="red" variant="light" icon={<Warning />}>
              <Trans>The last change didn't save. Check the scores and try again.</Trans>
            </Alert>
          )}
          {left > 0 && (
            <Text size="sm" c="dimmed" fw={600} ta="center">
              <Plural value={left} one="# court still needs a score." other="# courts still need a score." />
            </Text>
          )}
          <Button size="lg" fullWidth leftSection={<Check />} disabled={left > 0} loading={pending} onClick={onConfirm}>
            <Trans>Confirm round scores</Trans>
          </Button>
          <Button variant="subtle" color="gray" fullWidth h={44} onClick={onClose}>
            <Trans comment="Closes the score check without confirming">Not now</Trans>
          </Button>
        </StickyFooter>
      </Stack>
    </ResponsiveModal>
  );
};
