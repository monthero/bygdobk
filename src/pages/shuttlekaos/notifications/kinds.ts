import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { linkOptions } from '@tanstack/react-router';
import { z } from 'zod';

import {
  CalendarDots,
  CalendarPlus,
  CalendarX,
  CheckCircle,
  Handshake,
  MapPin,
  ShieldCheck,
  Trash,
  UserPlus,
  Warning,
} from '~/components/ui';
import { SOMEONE } from '~/notifications/labels';
import { textOf, type NoticeGroups, type Notification, type NotificationView } from '~/notifications/model';
import { CancelReason, ReportOutcome, ReportReason } from '~/shuttlekaos/model';

import { CANCEL_SENTENCES, REPORT_REASONS } from '../halls/labels';
import { sessionTimeText } from '../labels';
import { FriendActions, LeaveAction } from './actions';

const ShuttleKaosNotice = z.enum([
  'added_to_session',
  'session_moved',
  'session_canceled',
  'session_deleted',
  'friend_request',
  'friend_accepted',
  'hall_approved',
  'report_reviewed',
  'hall_to_review',
  'hall_reported',
]);
type ShuttleKaosNotice = z.infer<typeof ShuttleKaosNotice>;

const THE_ORGANIZER = msg({
  message: 'The organizer',
  comment: 'Starts a sentence in place of the organizer name, e.g. The organizer deleted a session',
});
const THE_HALL = msg({ message: 'The hall', comment: 'Used in place of the name of a sports hall we do not know' });

const REVIEWED: Record<ReportOutcome, MessageDescriptor> = {
  [ReportOutcome.enum.disabled]: msg({
    message: 'Thanks for the report. {hallName} is now disabled.',
    comment: 'Notification to a player who reported a sports hall. hallName is the name of the hall',
  }),
  [ReportOutcome.enum.hidden]: msg({
    message: 'Thanks for the report. {hallName} was taken off the list.',
    comment: 'Notification to a player who reported a sports hall. hallName is the name of the hall',
  }),
  [ReportOutcome.enum.dismissed]: msg({
    message: 'We checked your report of {hallName}. The hall stays open.',
    comment: 'Notification to a player who reported a sports hall. The hall stays in use',
  }),
};
const REVIEWED_UNKNOWN = msg({
  message: 'We checked your report of {hallName}.',
  comment: 'Notification to a player who reported a sports hall. hallName is the name of the hall',
});

const sentence =
  (pick: (notification: Notification) => MessageDescriptor) => (notification: Notification, i18n: I18n) => {
    const { actor, data } = notification;
    return i18n._({
      ...pick(notification),
      values: {
        actor: actor?.name || i18n._(SOMEONE),
        organizer: textOf(data, 'organizerName') || actor?.name || i18n._(THE_ORGANIZER),
        title: textOf(data, 'title'),
        hallName: textOf(data, 'hallName') || i18n._(THE_HALL),
      },
    });
  };

const always = (message: MessageDescriptor) => sentence(() => message);

const byTitle = (titled: MessageDescriptor, untitled: MessageDescriptor) =>
  sentence(({ data }) => (textOf(data, 'title') ? titled : untitled));

const reviewed = sentence(({ data }) => {
  const outcome = ReportOutcome.safeParse(data.outcome).data;
  return outcome ? REVIEWED[outcome] : REVIEWED_UNKNOWN;
});

const whenAndWhere = ({ data }: Notification) => {
  const when = sessionTimeText({ startedAt: textOf(data, 'startedAt'), scheduledAt: textOf(data, 'scheduledAt') });
  return [when, textOf(data, 'hallName')].filter(Boolean).join(' · ') || null;
};

const cancelDetail = ({ data }: Notification, i18n: I18n) =>
  i18n._(CANCEL_SENTENCES[CancelReason.safeParse(data.reason).data ?? CancelReason.enum.other]);

const reportDetail = ({ data }: Notification, i18n: I18n) => {
  const reason = ReportReason.safeParse(data.reason).data;
  return reason ? i18n._(REPORT_REASONS[reason]) : null;
};

const sessionTarget = ({ data }: Notification) => {
  const code = textOf(data, 'shareCode');
  return code ? linkOptions({ to: '/shuttlekaos/$code', params: { code } }) : null;
};

const profileTarget = ({ actor }: Notification) =>
  actor ? linkOptions({ to: '/shuttlekaos/spiller/$profileId', params: { profileId: actor.profileId } }) : null;

const hallsTarget = () => linkOptions({ to: '/styret/haller' });

const newSessionTarget = () => linkOptions({ to: '/shuttlekaos/ny' });

export const SHUTTLEKAOS_NOTIFICATIONS: Record<ShuttleKaosNotice, NotificationView> = {
  [ShuttleKaosNotice.enum.added_to_session]: {
    Icon: CalendarPlus,
    text: byTitle(
      msg({ message: '{actor} added you to {title}', comment: 'Notification. title is the name of a session' }),
      msg({ message: '{actor} added you to a session', comment: 'Notification about a session with no name' }),
    ),
    detail: whenAndWhere,
    target: sessionTarget,
    Actions: LeaveAction,
  },
  [ShuttleKaosNotice.enum.session_moved]: {
    Icon: CalendarDots,
    text: byTitle(
      msg({ message: '{title} has a new time or place', comment: 'Notification. title is the name of a session' }),
      msg({ message: 'A session has a new time or place', comment: 'Notification about a session with no name' }),
    ),
    detail: whenAndWhere,
    target: sessionTarget,
  },
  [ShuttleKaosNotice.enum.session_canceled]: {
    Icon: CalendarX,
    text: byTitle(
      msg({ message: '{title} was canceled', comment: 'Notification. title is the name of a session' }),
      msg({ message: 'A session was canceled', comment: 'Notification about a session with no name' }),
    ),
    detail: cancelDetail,
    target: sessionTarget,
  },
  [ShuttleKaosNotice.enum.session_deleted]: {
    Icon: Trash,
    text: byTitle(
      msg({ message: '{organizer} deleted {title}', comment: 'Notification. title is the name of a session' }),
      msg({ message: '{organizer} deleted a session', comment: 'Notification about a session with no name' }),
    ),
    detail: whenAndWhere,
  },
  [ShuttleKaosNotice.enum.friend_request]: {
    Icon: UserPlus,
    text: always(msg({ message: '{actor} wants to be friends', comment: 'Notification about a friend request' })),
    target: profileTarget,
    Actions: FriendActions,
  },
  [ShuttleKaosNotice.enum.friend_accepted]: {
    Icon: Handshake,
    text: always(msg({ message: 'You and {actor} are now friends', comment: 'Notification. actor is a player name' })),
    target: profileTarget,
  },
  [ShuttleKaosNotice.enum.hall_approved]: {
    Icon: CheckCircle,
    text: always(
      msg({
        message: '{hallName} is approved. Everyone can pick it now.',
        comment: 'Notification to the player who added a sports hall. hallName is the name of the hall',
      }),
    ),
    target: newSessionTarget,
  },
  [ShuttleKaosNotice.enum.report_reviewed]: {
    Icon: ShieldCheck,
    text: reviewed,
  },
  [ShuttleKaosNotice.enum.hall_to_review]: {
    Icon: MapPin,
    text: always(
      msg({
        message: "{actor} added {hallName}. It's waiting for approval.",
        comment: 'Notification to board members. hallName is the name of a sports hall',
      }),
    ),
    target: hallsTarget,
  },
  [ShuttleKaosNotice.enum.hall_reported]: {
    Icon: Warning,
    text: always(
      msg({
        message: '{actor} reported {hallName}',
        comment: 'Notification to board members. hallName is the name of a sports hall',
      }),
    ),
    detail: reportDetail,
    target: hallsTarget,
  },
};

export const SHUTTLEKAOS_NOTICE_GROUPS: NoticeGroups = {
  added: msg({
    message: 'Added to a session',
    comment: 'Switch: notify me when an organizer adds me to a ShuttleKaos session',
  }),
  changes: msg({
    message: 'Session moved or canceled',
    comment: 'Switch: notify me when a session I am in gets a new time or is canceled',
  }),
  friends: msg({
    message: 'Friend requests',
    comment: 'Switch: notify me about new and accepted friend requests',
  }),
  halls: msg({
    message: 'Halls and reports',
    comment: 'Switch: notify me about halls I added and reports I sent',
  }),
};
