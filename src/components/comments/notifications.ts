import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { linkOptions } from '@tanstack/react-router';

import { contentQuery } from '~/cms/content';
import { queryClient } from '~/cms/queryClient';
import { commentAnchor } from '~/comments/queries';
import { ChatCircle } from '~/components/ui';
import { currentLocale } from '~/i18n/current';
import { SOMEONE } from '~/notifications/labels';
import { textOf, type NoticeGroups, type Notification, type NotificationView } from '~/notifications/model';

const REPLIED = msg({
  message: '{actor} replied to your comment',
  comment: 'Notification. actor is the name of the person who replied',
});

const commented = ({ data }: Notification) => {
  const content = queryClient.getQueryData(contentQuery(currentLocale()).queryKey);
  const targetId = textOf(data, 'targetId');
  if (!content || !targetId) return null;
  const hash = commentAnchor(textOf(data, 'commentId') ?? '');
  const post = content.news.find((p) => p.id === targetId);
  if (post) {
    return { title: post.title, link: linkOptions({ to: '/nyheter/$slug', params: { slug: post.slug }, hash }) };
  }
  const event = content.events.find((e) => e.id === targetId);
  if (!event?.slug || !event.title) return null;
  return { title: event.title, link: linkOptions({ to: '/arrangementer/$slug', params: { slug: event.slug }, hash }) };
};

export const COMMENT_NOTIFICATIONS: Record<string, NotificationView> = {
  comment_reply: {
    Icon: ChatCircle,
    text: ({ actor }: Notification, i18n: I18n) =>
      i18n._({ ...REPLIED, values: { actor: actor?.name || i18n._(SOMEONE) } }),
    detail: (notification) => commented(notification)?.title ?? null,
    target: (notification) => commented(notification)?.link ?? null,
  },
};

export const COMMENT_NOTICE_GROUPS: NoticeGroups = {
  replies: msg({
    message: 'Replies to my comments',
    comment: 'Switch: notify me when someone replies to a comment I wrote on a news post or event',
  }),
};
