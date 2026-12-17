import { Trans, useLingui } from '@lingui/react/macro';
import { Button, Collapse, Stack, Switch, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useId, type FC } from 'react';

import { Bell, CaretDown } from '~/components/ui';
import type { Notifications } from '~/notifications/model';
import { useNotifications, useSetMuted } from '~/notifications/queries';

import { NOTICE_GROUPS } from './kinds';

import classes from './NotificationSettings.module.css';
import switchClasses from '~/components/auth/settingSwitch.module.css';

const SWITCH_CLASS_NAMES = { body: switchClasses.body, labelWrapper: switchClasses.label };
const GROUPS = Object.entries(NOTICE_GROUPS);

const selectMuted = (notifications: Notifications) => notifications.muted;

export const NotificationSettings: FC = () => {
  const { i18n } = useLingui();
  const panelId = useId();
  const [opened, { toggle }] = useDisclosure(false);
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
        <Stack gap="xs" className={classes.groups}>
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
          <Text size="xs" c="dimmed">
            <Trans>Notifications are kept for 30 days.</Trans>
          </Text>
          {change.isError && (
            <Text size="xs" c="red" role="alert">
              <Trans>Couldn't save. Try again.</Trans>
            </Text>
          )}
        </Stack>
      </Collapse>
    </Stack>
  );
};
