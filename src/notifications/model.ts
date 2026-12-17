import type { I18n, MessageDescriptor } from '@lingui/core';
import type { LinkProps } from '@tanstack/react-router';
import type { FC, SVGProps } from 'react';
import { z } from 'zod';

const Notification = z.object({
  id: z.uuid(),
  kind: z.string(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
  actor: z.object({ profileId: z.uuid(), name: z.string(), avatarUrl: z.string().nullable() }).nullable(),
  data: z.record(z.string(), z.unknown()),
});
export type Notification = z.infer<typeof Notification>;

const isNotification = (item: Notification | null): item is Notification => item !== null;

export const Notifications = z.object({
  muted: z
    .array(z.string())
    .nullable()
    .transform((muted) => muted ?? []),
  unread: z.number().int(),
  items: z.array(Notification.nullable().catch(null)).transform((items) => items.filter(isNotification)),
});
export type Notifications = z.infer<typeof Notifications>;

export const textOf = (data: Notification['data'], key: string) => {
  const value = data[key];
  return typeof value === 'string' && value ? value : null;
};

export type NotificationView = {
  Icon: FC<SVGProps<SVGSVGElement>>;
  text: (notification: Notification, i18n: I18n) => string;
  detail?: (notification: Notification, i18n: I18n) => string | null;
  target?: (notification: Notification) => LinkProps | null;
  Actions?: FC<{ notification: Notification }>;
};

export type NoticeGroups = Record<string, MessageDescriptor>;
