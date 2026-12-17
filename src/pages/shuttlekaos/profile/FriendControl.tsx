import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Badge, Button, Stack, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Link } from '@tanstack/react-router';
import type { FC } from 'react';

import { ArrowRight, Check, ConfirmActions, ResponsiveModal, UserMinus, UserPlus, X } from '~/components/ui';
import { StatsVisibility } from '~/shuttlekaos/model';
import { ShuttleKaosError } from '~/shuttlekaos/queries';
import {
  Friendship,
  useAnswerFriend,
  useRemoveFriend,
  useRequestFriend,
  useShuttleKaosSettings,
  type PlayerProfile,
  type ShuttleKaosSettings,
} from '~/shuttlekaos/social';
import { ShuttleKaosProblem } from '~/shuttlekaos/store';

import classes from './FriendControl.module.css';

const TOO_MANY = msg`That's a lot of friend requests for one day. Try again tomorrow.`;
const FAILED = msg`That didn't work. Try again.`;

const friendErrorMessage = (error: Error) =>
  error instanceof ShuttleKaosError && error.problem === ShuttleKaosProblem.enum.tooMany ? TOO_MANY : FAILED;

const FriendError: FC<{ error: Error | null }> = ({ error }) => {
  const { i18n } = useLingui();
  if (!error) return null;
  return (
    <Text size="sm" c="red" role="alert">
      {i18n._(friendErrorMessage(error))}
    </Text>
  );
};

const SELF_NOTES: Record<StatsVisibility, MessageDescriptor> = {
  [StatsVisibility.enum.all]: msg({
    message: 'This is how others see you.',
    comment: 'Note on your own player profile',
  }),
  [StatsVisibility.enum.friends]: msg({
    message: 'Only your friends see your rating and stats.',
    comment: 'Note on your own player profile',
  }),
  [StatsVisibility.enum.nobody]: msg({
    message: 'Only you see your rating and stats.',
    comment: 'Note on your own player profile',
  }),
};

const selectVisibility = (settings: ShuttleKaosSettings) => settings.visibility;

type ControlProps = { profileId: string; shortName: string };

const SelfNote: FC = () => {
  const { i18n } = useLingui();
  const visibility = useShuttleKaosSettings({ select: selectVisibility }).data;
  return (
    <>
      {visibility && (
        <Text size="sm" c="dimmed">
          {i18n._(SELF_NOTES[visibility])}
        </Text>
      )}
      <Button
        variant="default"
        h={44}
        rightSection={<ArrowRight />}
        renderRoot={(props) => <Link {...props} to="/shuttlekaos/statistikk" />}
      >
        <Trans>See your full stats</Trans>
      </Button>
    </>
  );
};

const AddFriend: FC<ControlProps> = ({ profileId }) => {
  const request = useRequestFriend();
  return (
    <>
      <Button h={44} leftSection={<UserPlus />} loading={request.isPending} onClick={() => request.mutate(profileId)}>
        <Trans>Add friend</Trans>
      </Button>
      <FriendError error={request.error} />
    </>
  );
};

const RequestSent: FC<ControlProps> = ({ profileId }) => {
  const remove = useRemoveFriend();
  return (
    <>
      <div className={classes.row}>
        <Button h={44} leftSection={<Check />} disabled>
          <Trans comment="State on a player profile: you asked this player to be friends and they have not answered">
            Request sent
          </Trans>
        </Button>
        <Button
          variant="subtle"
          color="gray"
          size="sm"
          loading={remove.isPending}
          onClick={() => remove.mutate(profileId)}
        >
          <Trans>Cancel request</Trans>
        </Button>
      </div>
      <FriendError error={remove.error} />
    </>
  );
};

const AnswerRequest: FC<ControlProps> = ({ profileId, shortName }) => {
  const answer = useAnswerFriend();
  const accepting = answer.isPending && answer.variables.accept;
  const declining = answer.isPending && !answer.variables.accept;
  return (
    <>
      <Text size="sm">
        <Trans comment="On a player profile: this player sent you a friend request">
          {shortName} wants to be friends.
        </Trans>
      </Text>
      <div className={classes.row}>
        <Button
          h={44}
          leftSection={<Check />}
          loading={accepting}
          disabled={declining}
          onClick={() => answer.mutate({ profileId, accept: true })}
        >
          <Trans comment="Button: accept a friend request">Accept</Trans>
        </Button>
        <Button
          h={44}
          variant="default"
          leftSection={<X />}
          loading={declining}
          disabled={accepting}
          onClick={() => answer.mutate({ profileId, accept: false })}
        >
          <Trans comment="Button: decline a friend request">Decline</Trans>
        </Button>
      </div>
      <FriendError error={answer.error} />
    </>
  );
};

const Friends: FC<ControlProps> = ({ profileId, shortName }) => {
  const { i18n } = useLingui();
  const [confirming, { open, close }] = useDisclosure(false);
  const remove = useRemoveFriend();

  const dismiss = () => {
    close();
    remove.reset();
  };

  return (
    <>
      <div className={classes.row}>
        <Badge size="lg" color="green" variant="light" leftSection={<Check />}>
          <Trans comment="Badge on a player profile: you and this player are friends">Friends</Trans>
        </Badge>
        <Button variant="subtle" color="gray" size="sm" onClick={open}>
          <Trans>Remove friend</Trans>
        </Button>
      </div>
      <ResponsiveModal opened={confirming} onClose={dismiss} title={<Trans>Remove {shortName} as a friend?</Trans>}>
        <Stack gap="md">
          <Text>
            <Trans>You can add each other again later.</Trans>
          </Text>
          <ConfirmActions
            confirmLabel={<Trans>Remove friend</Trans>}
            icon={<UserMinus />}
            pending={remove.isPending}
            error={remove.error ? i18n._(friendErrorMessage(remove.error)) : null}
            onCancel={dismiss}
            onConfirm={() => remove.mutate(profileId)}
          />
        </Stack>
      </ResponsiveModal>
    </>
  );
};

const CONTROLS: Record<Friendship, FC<ControlProps>> = {
  [Friendship.enum.self]: SelfNote,
  [Friendship.enum.friends]: Friends,
  [Friendship.enum.outgoing]: RequestSent,
  [Friendship.enum.incoming]: AnswerRequest,
  [Friendship.enum.none]: AddFriend,
};

export const FriendControl: FC<{ profile: PlayerProfile }> = ({ profile }) => {
  const Control = CONTROLS[profile.friendship];
  return (
    <div className={classes.control}>
      <Control profileId={profile.profileId} shortName={profile.firstName ?? profile.name} />
    </div>
  );
};
