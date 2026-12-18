import { Trans, useLingui } from '@lingui/react/macro';
import { Stack, Switch, Text } from '@mantine/core';
import type { FC } from 'react';

import type { Notifications } from '~/notifications/model';
import { useNotifications, useSetMuted } from '~/notifications/queries';

import { NOTICE_GROUPS } from './kinds';

import switchClasses from '~/components/auth/settingSwitch.module.css';

const SWITCH_CLASS_NAMES = { body: `${switchClasses.body} ${switchClasses.row}`, labelWrapper: switchClasses.label };
const GROUPS = Object.entries(NOTICE_GROUPS);

const selectMuted = (notifications: Notifications) => notifications.muted;

export const NotificationSettings: FC = () => {
  const { i18n } = useLingui();
  const muted = useNotifications({ select: selectMuted }).data;
  const change = useSetMuted();

  if (!muted) return null;

  const off = new Set(muted);
  const setGroup = (group: string, on: boolean) => {
    const next = new Set(off);
    if (on) next.delete(group);
    else next.add(group);
    change.mutate([...next]);
  };

  return (
    <Stack gap="xs">
      <Text size="xs" fw={700} tt="uppercase" c="dimmed">
        <Trans>Notifications</Trans>
      </Text>
      <Stack gap={0}>
        {GROUPS.map(([group, label]) => (
          <Switch
            key={group}
            label={i18n._(label)}
            labelPosition="left"
            classNames={SWITCH_CLASS_NAMES}
            checked={!off.has(group)}
            onChange={(e) => setGroup(group, e.currentTarget.checked)}
          />
        ))}
      </Stack>
      <Text size="xs" c="dimmed">
        <Trans>Notifications are kept for 30 days.</Trans>
      </Text>
      {change.isError && (
        <Text size="xs" c="red" role="alert">
          <Trans>Couldn't save. Try again.</Trans>
        </Text>
      )}
    </Stack>
  );
};
