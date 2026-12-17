import { Trans, useLingui } from '@lingui/react/macro';
import { Button, Loader, Stack, Text } from '@mantine/core';
import type { UseQueryResult } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useState, type FC, type ReactNode } from 'react';

import {
  ArrowCounterClockwise,
  Check,
  ConfirmActions,
  ResponsiveModal,
  SearchInput,
  UserMinus,
  UserPlus,
} from '~/components/ui';
import { PlayerAvatar } from '~/pages/shuttlekaos/People';
import { PlayerLink } from '~/pages/shuttlekaos/PlayerLink';
import { useAccountLookup } from '~/pages/shuttlekaos/useAccountLookup';
import type { AccountMatch } from '~/shuttlekaos/model';
import {
  Friendship,
  useAnswerFriend,
  useFriends,
  useRemoveFriend,
  useRequestFriend,
  type Friend,
  type Friends,
} from '~/shuttlekaos/social';

import { useSessionUserId } from '../hooks';
import { friendErrorMessage } from './friends';

import classes from './FriendsModal.module.css';

type Person = Pick<Friend, 'profileId' | 'name' | 'avatarUrl'>;
type States = ReadonlyMap<string, Friendship>;

const friendshipStates = (lists: Friends) => {
  const states = new Map<string, Friendship>();
  for (const person of lists.friends) states.set(person.profileId, Friendship.enum.friends);
  for (const person of lists.incoming) states.set(person.profileId, Friendship.enum.incoming);
  for (const person of lists.outgoing) states.set(person.profileId, Friendship.enum.outgoing);
  return states;
};

const stateOf = (account: AccountMatch, states: States | undefined) => {
  if (states) return states.get(account.profileId) ?? Friendship.enum.none;
  return account.isFriend ? Friendship.enum.friends : Friendship.enum.none;
};

const PersonRow: FC<{ person: Person; error?: Error | null; children: ReactNode }> = ({ person, error, children }) => {
  const { i18n } = useLingui();
  return (
    <li className={classes.person}>
      <div className={classes.row}>
        <PlayerAvatar player={person} />
        <PlayerLink profileId={person.profileId} className={classes.name}>
          {person.name}
        </PlayerLink>
        <div className={classes.actions}>{children}</div>
      </div>
      {error && (
        <Text size="sm" c="red" role="alert">
          {i18n._(friendErrorMessage(error))}
        </Text>
      )}
    </li>
  );
};

const IncomingRow: FC<{ person: Person }> = ({ person }) => {
  const answer = useAnswerFriend();
  const accepting = answer.isPending ? answer.variables.accept : null;
  const reply = (accept: boolean) => answer.mutate({ profileId: person.profileId, accept });
  return (
    <PersonRow person={person} error={answer.error}>
      <Button
        size="xs"
        leftSection={<Check />}
        loading={accepting === true}
        disabled={accepting === false}
        onClick={() => reply(true)}
      >
        <Trans comment="Button: accept a friend request">Accept</Trans>
      </Button>
      <Button
        size="xs"
        variant="default"
        loading={accepting === false}
        disabled={accepting === true}
        onClick={() => reply(false)}
      >
        <Trans comment="Button: decline a friend request">Decline</Trans>
      </Button>
    </PersonRow>
  );
};

const FriendRow: FC<{ friend: Friend; onRemove: (friend: Friend) => void }> = ({ friend, onRemove }) => {
  const { t } = useLingui();
  const name = friend.name;
  return (
    <PersonRow person={friend}>
      <Button
        size="xs"
        variant="subtle"
        color="gray"
        aria-label={t`Remove ${name} from your friends`}
        onClick={() => onRemove(friend)}
      >
        <Trans comment="Button: remove this player from your friends">Remove</Trans>
      </Button>
    </PersonRow>
  );
};

const SentRow: FC<{ person: Person }> = ({ person }) => {
  const cancel = useRemoveFriend();
  return (
    <PersonRow person={person} error={cancel.error}>
      <Button size="xs" variant="default" loading={cancel.isPending} onClick={() => cancel.mutate(person.profileId)}>
        <Trans>Cancel request</Trans>
      </Button>
    </PersonRow>
  );
};

const AddRow: FC<{ person: Person }> = ({ person }) => {
  const request = useRequestFriend();
  return (
    <PersonRow person={person} error={request.error}>
      <Button
        size="xs"
        variant="light"
        leftSection={<UserPlus />}
        loading={request.isPending}
        onClick={() => request.mutate(person.profileId)}
      >
        <Trans>Add friend</Trans>
      </Button>
    </PersonRow>
  );
};

const ResultRow: FC<{ person: Person; state: Friendship }> = ({ person, state }) => {
  if (state === Friendship.enum.incoming) return <IncomingRow person={person} />;
  if (state === Friendship.enum.none) return <AddRow person={person} />;
  return (
    <PersonRow person={person}>
      <Text size="sm" c="dimmed">
        {state === Friendship.enum.friends ? (
          <Trans comment="Shown next to a player who is already your friend">Friends</Trans>
        ) : (
          <Trans comment="Shown next to a player you already sent a friend request to">Request sent</Trans>
        )}
      </Text>
    </PersonRow>
  );
};

type ResultsProps = { matches: AccountMatch[]; searching: boolean; failed: boolean; states: States | undefined };

const SearchResults: FC<ResultsProps> = ({ matches, searching, failed, states }) => {
  if (matches.length > 0) {
    return (
      <ul className={classes.list}>
        {matches.map((account) => (
          <ResultRow key={account.profileId} person={account} state={stateOf(account, states)} />
        ))}
      </ul>
    );
  }
  if (searching) return <Loader size="sm" mx="auto" />;
  if (failed) {
    return (
      <Text size="sm" c="red" role="alert">
        <Trans>That didn't work. Try again.</Trans>
      </Text>
    );
  }
  return (
    <Text size="sm" c="dimmed">
      <Trans>No players found.</Trans>
    </Text>
  );
};

const Section: FC<{ title: ReactNode; children: ReactNode }> = ({ title, children }) => (
  <Stack gap={4}>
    <Text size="xs" fw={700} tt="uppercase" c="dimmed">
      {title}
    </Text>
    {children}
  </Stack>
);

const FriendLists: FC<{ friends: UseQueryResult<Friends>; onRemove: (friend: Friend) => void }> = ({
  friends,
  onRemove,
}) => {
  const lists = friends.data;
  if (!lists && friends.isError) {
    return (
      <Stack gap="xs" align="flex-start">
        <Text size="sm" c="red" role="alert">
          <Trans>Your friends didn't load.</Trans>
        </Text>
        <Button
          size="xs"
          variant="default"
          leftSection={<ArrowCounterClockwise />}
          loading={friends.isFetching}
          onClick={() => void friends.refetch()}
        >
          <Trans>Try again</Trans>
        </Button>
      </Stack>
    );
  }
  if (!lists) return <Loader size="sm" mx="auto" />;

  return (
    <>
      {lists.incoming.length > 0 && (
        <Section title={<Trans comment="Heading: friend requests other players sent you">Requests</Trans>}>
          <ul className={classes.list}>
            {lists.incoming.map((person) => (
              <IncomingRow key={person.profileId} person={person} />
            ))}
          </ul>
        </Section>
      )}
      <Section title={<Trans comment="Heading: the list of your ShuttleKaos friends">Friends</Trans>}>
        {lists.friends.length > 0 ? (
          <ul className={classes.list}>
            {lists.friends.map((friend) => (
              <FriendRow key={friend.profileId} friend={friend} onRemove={onRemove} />
            ))}
          </ul>
        ) : (
          <Text size="sm" c="dimmed">
            <Trans>No friends yet. Search above, or tap a player's name in a session.</Trans>
          </Text>
        )}
      </Section>
      {lists.outgoing.length > 0 && (
        <Section title={<Trans comment="Heading: friend requests you sent that are not answered yet">Sent</Trans>}>
          <ul className={classes.list}>
            {lists.outgoing.map((person) => (
              <SentRow key={person.profileId} person={person} />
            ))}
          </ul>
        </Section>
      )}
    </>
  );
};

const RemoveFriend: FC<{ friend: Friend; onDone: () => void }> = ({ friend, onDone }) => {
  const { i18n } = useLingui();
  const remove = useRemoveFriend();
  return (
    <Stack gap="md">
      <Text>
        <Trans>You can add each other again later.</Trans>
      </Text>
      <ConfirmActions
        confirmLabel={<Trans>Remove friend</Trans>}
        icon={<UserMinus />}
        pending={remove.isPending}
        error={remove.error ? i18n._(friendErrorMessage(remove.error)) : null}
        onCancel={onDone}
        onConfirm={() => remove.mutate(friend.profileId, { onSuccess: onDone })}
      />
    </Stack>
  );
};

const FriendsModal: FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useLingui();
  const router = useRouter();
  const userId = useSessionUserId();
  const friends = useFriends();
  const [text, setText] = useState('');
  const [removing, setRemoving] = useState<Friend | null>(null);
  const self = useMemo(() => new Set(userId ? [userId] : []), [userId]);
  const lookup = useAccountLookup(text, true, self);
  const states = useMemo(() => friends.data && friendshipStates(friends.data), [friends.data]);

  useEffect(
    () =>
      router.subscribe('onBeforeNavigate', (event) => {
        if (event.hrefChanged) onClose();
      }),
    [router, onClose],
  );

  if (removing) {
    const name = removing.name;
    return (
      <ResponsiveModal opened onClose={onClose} title={<Trans>Remove {name} from your friends?</Trans>}>
        <RemoveFriend friend={removing} onDone={() => setRemoving(null)} />
      </ResponsiveModal>
    );
  }

  return (
    <ResponsiveModal opened onClose={onClose} title={<Trans>ShuttleKaos friends</Trans>}>
      <Stack gap="md">
        <SearchInput value={text} onChange={setText} label={t`Find players`} />
        {lookup.active ? (
          <SearchResults matches={lookup.matches} searching={lookup.searching} failed={lookup.failed} states={states} />
        ) : (
          <FriendLists friends={friends} onRemove={setRemoving} />
        )}
      </Stack>
    </ResponsiveModal>
  );
};

export default FriendsModal;
