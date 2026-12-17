import { Trans, useLingui } from '@lingui/react/macro';
import { VisuallyHidden } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { memo } from 'react';

import { PersonAvatar } from '~/components/auth/PersonAvatar';
import type { Notification, NotificationView } from '~/notifications/model';
import { DAY_AND_TIME, dayjs, formatDate, timeAgo } from '~/utils/dates';

import classes from './NotificationItem.module.css';

const AVATAR_SIZE = 36;

type Props = { notification: Notification; view: NotificationView; unread: boolean; onNavigate: () => void };

export const NotificationItem = memo<Props>(({ notification, view, unread, onNavigate }) => {
  const { i18n } = useLingui();
  const { actor, createdAt } = notification;
  const { Icon, Actions } = view;
  const link = view.target?.(notification);
  const detail = view.detail?.(notification, i18n);

  const content = (
    <>
      {actor ? (
        <PersonAvatar name={actor.name} avatarUrl={actor.avatarUrl} size={AVATAR_SIZE} />
      ) : (
        <span className={classes.icon} aria-hidden>
          <Icon />
        </span>
      )}
      <span className={classes.text}>
        <span className={classes.sentence}>{view.text(notification, i18n)}</span>
        {detail && <span className={classes.detail}>{detail}</span>}
        <time className={classes.ago} dateTime={createdAt} title={formatDate(dayjs(createdAt), DAY_AND_TIME)}>
          {timeAgo(createdAt)}
        </time>
      </span>
      {unread && (
        <span className={classes.dot}>
          <VisuallyHidden>
            <Trans comment="Marks a notification the player has not seen before">New</Trans>
          </VisuallyHidden>
        </span>
      )}
    </>
  );

  return (
    <li className={classes.item} data-unread={unread || undefined}>
      {link ? (
        <Link {...link} className={classes.main} onClick={onNavigate}>
          {content}
        </Link>
      ) : (
        <div className={classes.main}>{content}</div>
      )}
      {Actions && <Actions notification={notification} />}
    </li>
  );
});
