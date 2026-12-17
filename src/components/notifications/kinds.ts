import { COMMENT_NOTICE_GROUPS, COMMENT_NOTIFICATIONS } from '~/components/comments/notifications';
import type { NoticeGroups, NotificationView } from '~/notifications/model';
import { SHUTTLEKAOS_NOTICE_GROUPS, SHUTTLEKAOS_NOTIFICATIONS } from '~/pages/shuttlekaos/notifications/kinds';

export const NOTIFICATION_VIEWS: Partial<Record<string, NotificationView>> = {
  ...SHUTTLEKAOS_NOTIFICATIONS,
  ...COMMENT_NOTIFICATIONS,
};

export const NOTICE_GROUPS: NoticeGroups = { ...SHUTTLEKAOS_NOTICE_GROUPS, ...COMMENT_NOTICE_GROUPS };
