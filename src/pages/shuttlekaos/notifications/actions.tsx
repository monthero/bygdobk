import { Trans, useLingui } from '@lingui/react/macro';
import { Button, Text } from '@mantine/core';
import { useCallback, type FC } from 'react';

import { Check } from '~/components/ui';
import { textOf, type Notification } from '~/notifications/model';
import { SessionStatus, type SessionSummary } from '~/shuttlekaos/model';
import { shuttleKaosErrorMessage, useLeaveSession, useMyActiveSessions } from '~/shuttlekaos/queries';
import { useAnswerFriend, useFriends } from '~/shuttlekaos/social';

import classes from './actions.module.css';

type Props = { notification: Notification };

const ActionError: FC<{ error: unknown }> = ({ error }) => {
  const { i18n } = useLingui();
  return (
    <Text size="sm" c="red" role="alert" className={classes.error}>
      {i18n._(shuttleKaosErrorMessage(error))}
    </Text>
  );
};

export const FriendActions: FC<Props> = ({ notification }) => {
  const profileId = notification.actor?.profileId;
  const friends = useFriends();
  const answer = useAnswerFriend();
  const answering = answer.isPending ? answer.variables.accept : null;

  if (!profileId || !friends.data?.incoming.some((friend) => friend.profileId === profileId)) return null;

  return (
    <div className={classes.actions}>
      <Button
        size="sm"
        radius="xl"
        loading={answering === true}
        disabled={answering === false}
        onClick={() => answer.mutate({ profileId, accept: true })}
      >
        <Trans comment="Button: say yes to a friend request">Accept</Trans>
      </Button>
      <Button
        size="sm"
        radius="xl"
        variant="default"
        loading={answering === false}
        disabled={answering === true}
        onClick={() => answer.mutate({ profileId, accept: false })}
      >
        <Trans comment="Button: say no to a friend request">Decline</Trans>
      </Button>
      {answer.isError && <ActionError error={answer.error} />}
    </div>
  );
};

export const LeaveAction: FC<Props> = ({ notification }) => {
  const code = textOf(notification.data, 'shareCode');
  const leave = useLeaveSession();
  const canLeave = useMyActiveSessions({
    select: useCallback(
      (sessions: SessionSummary[]) =>
        sessions.some((s) => s.shareCode === code && s.status === SessionStatus.enum.open && !s.isOwner),
      [code],
    ),
  }).data;

  if (leave.isSuccess) {
    return (
      <Text size="sm" c="dimmed" className={classes.actions}>
        <Check aria-hidden />
        <Trans comment="Shown after the player took themselves off a session">You left</Trans>
      </Text>
    );
  }
  if (!code || !canLeave) return null;

  return (
    <div className={classes.actions}>
      <Button size="sm" radius="xl" variant="default" loading={leave.isPending} onClick={() => leave.mutate(code)}>
        <Trans comment="Button: take me off a session someone added me to">Can't come</Trans>
      </Button>
      {leave.isError && <ActionError error={leave.error} />}
    </div>
  );
};
