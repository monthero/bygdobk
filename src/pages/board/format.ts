import type { DateFormatter } from '@mantine/dates';
import { notifications } from '@mantine/notifications';
import { createElement } from 'react';

import { seasonOf } from '~/cms/calendar';
import { Check, Warning } from '~/components/ui';
import { date, formatDate, SHORT_DATE, today, wallTime } from '~/utils/dates';

export const seasonById = (id: string) => seasonOf(date(`${id.slice(0, 4)}-08-01`));

const formatDay = (iso: string) => formatDate(date(iso), SHORT_DATE);

const DAY_MONTH: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };

export const formatWhen = (iso: string) => {
  const day = wallTime(iso);
  return formatDate(day, day.isSame(today(), 'year') ? DAY_MONTH : SHORT_DATE);
};

export const DAY_FORMATTER: DateFormatter = ({ date: value }) => (typeof value === 'string' ? formatDay(value) : '');

const DONE_ICON = createElement(Check);
const FAILED_ICON = createElement(Warning);

export const notifyDone = (message: string) => notifications.show({ message, color: 'teal', icon: DONE_ICON });

export const notifyFailed = (message: string) => notifications.show({ message, color: 'red', icon: FAILED_ICON });
