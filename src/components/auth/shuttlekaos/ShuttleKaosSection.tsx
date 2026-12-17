import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Anchor, Badge, Button, Group, SegmentedControl, Skeleton, Stack, Switch, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useId, type FC } from 'react';

import { CaretRight, Users } from '~/components/ui';
import { useUnreadCount } from '~/notifications/queries';
import { StatsVisibility } from '~/shuttlekaos/model';
import { shuttleKaosErrorMessage } from '~/shuttlekaos/queries';
import { useFriends, useSetFindable, useSetVisibility, useShuttleKaosSettings } from '~/shuttlekaos/social';

import { selectFriendCount, selectIncomingCount } from './friends';
import { useOptimisticSetting } from './settings';

import switchClasses from '../settingSwitch.module.css';

const VISIBILITY_LABELS: Record<StatsVisibility, MessageDescriptor> = {
  [StatsVisibility.enum.all]: msg({
    message: 'All',
    comment: 'Who sees my ShuttleKaos ranking and stats: every logged-in player',
  }),
  [StatsVisibility.enum.friends]: msg({
    message: 'Friends',
    comment: 'Who sees my ShuttleKaos ranking and stats: only my friends',
  }),
  [StatsVisibility.enum.nobody]: msg({
    message: 'No one',
    comment: 'Who sees my ShuttleKaos ranking and stats: nobody but me',
  }),
};

const VISIBILITY_HINTS: Record<StatsVisibility, MessageDescriptor> = {
  [StatsVisibility.enum.all]: msg`Every logged-in player can see you in rankings and open your stats.`,
  [StatsVisibility.enum.friends]: msg`Only your friends see you in rankings and your stats.`,
  [StatsVisibility.enum.nobody]: msg`You're hidden from rankings, and your stats are private.`,
};

const SWITCH_CLASS_NAMES = { body: switchClasses.body, labelWrapper: switchClasses.label };

const patchFindable = (findable: boolean) => ({ findable });
const patchVisibility = (visibility: StatsVisibility) => ({ visibility });

const SaveError: FC<{ error: unknown }> = ({ error }) => {
  const { i18n } = useLingui();
  return (
    <Text size="xs" c="red" role="alert">
      {i18n._(shuttleKaosErrorMessage(error))}
    </Text>
  );
};

const FindableSwitch: FC<{ findable: boolean }> = ({ findable }) => {
  const change = useSetFindable(useOptimisticSetting(patchFindable));
  return (
    <Stack gap={4}>
      <Switch
        label={<Trans>Others can add me</Trans>}
        description={<Trans>Organizers can find you by name when they set up a session.</Trans>}
        labelPosition="left"
        classNames={SWITCH_CLASS_NAMES}
        checked={findable}
        onChange={(e) => change.mutate(e.currentTarget.checked)}
      />
      {change.isError && <SaveError error={change.error} />}
    </Stack>
  );
};

const VisibilityChoice: FC<{ visibility: StatsVisibility }> = ({ visibility }) => {
  const { i18n } = useLingui();
  const labelId = useId();
  const change = useSetVisibility(useOptimisticSetting(patchVisibility));
  return (
    <Stack gap={6}>
      <Text size="sm" id={labelId}>
        <Trans>Who sees my ranking and stats</Trans>
      </Text>
      <SegmentedControl
        fullWidth
        size="xs"
        aria-labelledby={labelId}
        data={StatsVisibility.options.map((value) => ({ value, label: i18n._(VISIBILITY_LABELS[value]) }))}
        value={visibility}
        onChange={(next) => change.mutate(StatsVisibility.parse(next))}
      />
      <Text size="xs" c="dimmed">
        {i18n._(VISIBILITY_HINTS[visibility])}
      </Text>
      {change.isError && <SaveError error={change.error} />}
    </Stack>
  );
};

const FriendsRow: FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const { t } = useLingui();
  const count = useFriends({ select: selectFriendCount }).data;
  const incoming = useFriends({ select: selectIncomingCount }).data ?? 0;
  return (
    <Button
      variant="default"
      justify="space-between"
      leftSection={<Users />}
      rightSection={
        <Group gap={6} wrap="nowrap">
          {count !== undefined && (
            <Text span size="sm" c="dimmed" className="tabular">
              {count}
            </Text>
          )}
          {incoming > 0 && (
            <Badge
              size="sm"
              circle
              color="blue"
              aria-label={t`${plural(incoming, { one: '# friend request', other: '# friend requests' })}`}
            >
              {incoming}
            </Badge>
          )}
          <CaretRight aria-hidden />
        </Group>
      }
      onClick={onOpen}
    >
      <Trans comment="Row in the account menu that opens the list of your ShuttleKaos friends">Friends</Trans>
    </Button>
  );
};

type Props = { close: () => void; onOpenFriends: () => void };

export const ShuttleKaosSection: FC<Props> = ({ close, onOpenFriends }) => {
  const { t } = useLingui();
  const settings = useShuttleKaosSettings();
  const unread = useUnreadCount();
  const saved = settings.data;

  return (
    <Stack gap="sm">
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Text size="xs" fw={700} tt="uppercase" c="dimmed">
          ShuttleKaos
        </Text>
        {unread > 0 && (
          <Anchor component={Link} to="/shuttlekaos" size="xs" onClick={close}>
            {t`${plural(unread, { one: '# new notification', other: '# new notifications' })}`}
          </Anchor>
        )}
      </Group>
      {settings.isPending && (
        <Stack gap="xs" aria-busy>
          <Skeleton height={40} />
          <Skeleton height={30} />
        </Stack>
      )}
      {settings.isError && !saved && (
        <Group justify="space-between" gap="xs" wrap="nowrap">
          <Text size="sm" c="red" role="alert">
            <Trans>Your ShuttleKaos settings didn't load.</Trans>
          </Text>
          <Button
            size="compact-sm"
            variant="default"
            loading={settings.isFetching}
            onClick={() => void settings.refetch()}
          >
            <Trans>Try again</Trans>
          </Button>
        </Group>
      )}
      {saved && (
        <>
          <FindableSwitch findable={saved.findable} />
          <VisibilityChoice visibility={saved.visibility} />
        </>
      )}
      <FriendsRow onOpen={onOpenFriends} />
    </Stack>
  );
};
