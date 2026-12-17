import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { ActionIcon, Indicator, Skeleton, Text } from '@mantine/core';
import { useEffect, useState, type FC } from 'react';

import { useSessionUserId } from '~/components/auth/hooks';
import { Bell, ResponsivePanel, Shuttle, type PanelVariant } from '~/components/ui';
import type { Notification } from '~/notifications/model';
import { useNotifications, useReadNotifications, useUnreadCount } from '~/notifications/queries';
import { LoadError } from '~/pages/board/LoadError';

import { NOTIFICATION_VIEWS } from './kinds';
import { NotificationItem } from './NotificationItem';

import classes from './NotificationBell.module.css';

const PANEL_WIDTH = 380;
const MAX_BADGE_COUNT = 9;
const SKELETON_ROWS = [0, 1, 2];
const EMPTY_ITEMS: Notification[] = [];
const NO_IDS: ReadonlySet<string> = new Set();

const NotificationList: FC<{ variant: PanelVariant; close: () => void }> = ({ variant, close }) => {
  const { t } = useLingui();
  const notifications = useNotifications();
  const { mutate: markRead } = useReadNotifications();
  const [fresh, setFresh] = useState(NO_IDS);
  const items = notifications.data?.items ?? EMPTY_ITEMS;
  const unread = notifications.data?.unread ?? 0;

  if (items.some((item) => !item.readAt && !fresh.has(item.id))) {
    setFresh(
      new Set(
        items
          .values()
          .filter((item) => !item.readAt || fresh.has(item.id))
          .map((item) => item.id),
      ),
    );
  }

  useEffect(() => {
    if (unread > 0) markRead(null);
  }, [unread, markRead]);

  if (!notifications.data) {
    if (notifications.isError) {
      return (
        <LoadError
          title={t`Couldn't load your notifications`}
          error={notifications.error}
          retrying={notifications.isRefetching}
          onRetry={() => void notifications.refetch()}
        />
      );
    }
    return (
      <div className={classes.skeleton} aria-busy>
        {SKELETON_ROWS.map((row) => (
          <div key={row} className={classes.skeletonRow}>
            <Skeleton circle height={36} />
            <div className={classes.skeletonText}>
              <Skeleton height={12} width="80%" />
              <Skeleton height={10} width="40%" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className={classes.empty}>
        <Shuttle aria-hidden className={classes.emptyIcon} />
        <Text fw={700}>
          <Trans comment="Shown when the player has no notifications">Nothing new</Trans>
        </Text>
        <Text size="sm" c="dimmed">
          <Trans comment="Playful nudge under 'Nothing new' in the empty notification list">Go play!</Trans>
        </Text>
      </div>
    );
  }

  return (
    <ul className={classes.list} data-variant={variant}>
      {items.map((item) => {
        const view = NOTIFICATION_VIEWS[item.kind];
        return (
          view && (
            <NotificationItem
              key={item.id}
              notification={item}
              view={view}
              unread={fresh.has(item.id)}
              onNavigate={close}
            />
          )
        );
      })}
    </ul>
  );
};

export const NotificationBell: FC = () => {
  const { t } = useLingui();
  const userId = useSessionUserId();
  const unread = useUnreadCount();

  if (!userId) return null;

  const label =
    unread > 0
      ? t`${plural(unread, { one: 'Notifications, # unread', other: 'Notifications, # unread' })}`
      : t`Notifications`;

  return (
    <ResponsivePanel
      title={<Trans>Notifications</Trans>}
      closeLabel={t`Close notifications`}
      width={PANEL_WIDTH}
      renderTarget={(props) => (
        <ActionIcon variant="default" size="lg" radius="md" aria-label={label} className={classes.bell} {...props}>
          <Indicator
            label={unread > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : unread}
            disabled={unread === 0}
            size={18}
            color="red"
            withBorder
            aria-hidden
            className={classes.badge}
          >
            <Bell />
          </Indicator>
        </ActionIcon>
      )}
    >
      {({ variant, close }) => <NotificationList variant={variant} close={close} />}
    </ResponsivePanel>
  );
};
