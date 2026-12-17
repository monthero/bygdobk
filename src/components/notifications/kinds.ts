import type { NoticeGroups, NotificationView } from '~/notifications/model';
import { SHUTTLEKAOS_NOTICE_GROUPS, SHUTTLEKAOS_NOTIFICATIONS } from '~/pages/shuttlekaos/notifications/kinds';

export const NOTIFICATION_VIEWS: Partial<Record<string, NotificationView>> = { ...SHUTTLEKAOS_NOTIFICATIONS };

export const NOTICE_GROUPS: NoticeGroups = SHUTTLEKAOS_NOTICE_GROUPS;
