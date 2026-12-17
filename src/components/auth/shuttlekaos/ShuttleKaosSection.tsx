import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Anchor, Badge, Button, Collapse, Group, SegmentedControl, Skeleton, Stack, Switch, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Link } from '@tanstack/react-router';
import { useId, type FC } from 'react';

import { Bell, CaretDown, CaretRight, Users } from '~/components/ui';
import { NoticeGroup } from '~/notifications/model';
import { useUnreadCount } from '~/notifications/queries';
import { StatsVisibility } from '~/shuttlekaos/model';
import { shuttleKaosErrorMessage } from '~/shuttlekaos/queries';
import {
  useFriends,
  useSetFindable,
  useSetMuted,
  useSetVisibility,
  useShuttleKaosSettings,
} from '~/shuttlekaos/social';

import { selectFriendCount, selectIncomingCount } from './friends';
import { useOptimisticSetting } from './settings';

import classes from './ShuttleKaosSection.module.css';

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

const NOTICE_LABELS: Record<NoticeGroup, MessageDescriptor> = {
  [NoticeGroup.enum.added]: msg({
    message: 'Added to a session',
    comment: 'Switch: notify me when an organizer adds me to a ShuttleKaos session',
  }),
  [NoticeGroup.enum.changes]: msg({
    message: 'Session moved or canceled',
    comment: 'Switch: notify me when a session I am in gets a new time or is canceled',
  }),
  [NoticeGroup.enum.friends]: msg({
    message: 'Friend requests',
    comment: 'Switch: notify me about new and accepted friend requests',
  }),
  [NoticeGroup.enum.halls]: msg({
    message: 'Halls and reports',
    comment: 'Switch: notify me about halls I added and reports I sent',
  }),
};

const SWITCH_CLASS_NAMES = { body: classes.switchBody, labelWrapper: classes.switchLabel };

const patchFindable = (findable: boolean) => ({ findable });
const patchVisibility = (visibility: StatsVisibility) => ({ visibility });
const patchMuted = (muted: NoticeGroup[]) => ({ muted });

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

const NoticeSettings: FC<{ muted: NoticeGroup[] }> = ({ muted }) => {
  const { i18n } = useLingui();
  const panelId = useId();
  const [opened, { toggle }] = useDisclosure(false);
  const change = useSetMuted(useOptimisticSetting(patchMuted));
  const off = new Set(muted);

  const notify = (group: NoticeGroup, on: boolean) =>
    change.mutate(NoticeGroup.options.filter((other) => (other === group ? !on : off.has(other))));

  return (
    <Stack gap={0}>
      <Button
        variant="default"
        justify="space-between"
        leftSection={<Bell />}
        rightSection={<CaretDown className={classes.caret} data-opened={opened || undefined} aria-hidden />}
        aria-expanded={opened}
        aria-controls={panelId}
        onClick={toggle}
      >
        <Trans>Notifications</Trans>
      </Button>
      <Collapse expanded={opened} id={panelId}>
        <Stack gap="xs" className={classes.notices}>
          {NoticeGroup.options.map((group) => (
            <Switch
              key={group}
              label={i18n._(NOTICE_LABELS[group])}
              labelPosition="left"
              classNames={SWITCH_CLASS_NAMES}
              checked={!off.has(group)}
              onChange={(e) => notify(group, e.currentTarget.checked)}
            />
          ))}
          <Text size="xs" c="dimmed">
            <Trans>Notifications are kept for 30 days.</Trans>
          </Text>
          {change.isError && <SaveError error={change.error} />}
        </Stack>
      </Collapse>
    </Stack>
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
      {saved && <NoticeSettings muted={saved.muted} />}
    </Stack>
  );
};
