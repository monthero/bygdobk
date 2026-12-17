import type { NotificationView } from '~/notifications/model';
import { SHUTTLEKAOS_NOTIFICATIONS } from '~/pages/shuttlekaos/notifications/kinds';

export const NOTIFICATION_VIEWS: Partial<Record<string, NotificationView>> = { ...SHUTTLEKAOS_NOTIFICATIONS };
