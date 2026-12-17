import { dayjs, type Dayjs } from '~/utils/dates';

type Span = { start: Dayjs; end: Dayjs };

const DEFAULT_HOURS = [17, 18, 19, 20, 21];
const LAST_TIME = '23:59:59';
const GAP_PROPS = { 'data-gap': true };

const pad = (n: number) => String(n).padStart(2, '0');

const hourAfter = (d: Dayjs) => d.hour() + (d.minute() > 0 ? 1 : 0);

export const busyHours = (spans: Iterable<Span>): number[] => {
  const hours = new Set<number>();
  for (const { start, end } of spans) {
    if (!start.isSame(end, 'day')) continue;
    for (let hour = start.hour(); hour < hourAfter(end); hour++) hours.add(hour);
  }
  return hours.size > 0 ? [...hours].sort((a, b) => a - b) : DEFAULT_HOURS;
};

// The schedule draws one unbroken block of hours, so busy hours are packed into rows 0..n and labeled with their real time.
export const timeAxis = (hours: readonly number[]) => {
  const rowOf = new Map(hours.map((hour, row) => [hour, row]));

  const toAxis = (d: Dayjs) => {
    const row = rowOf.get(d.hour());
    return row === undefined ? undefined : d.hour(row);
  };

  const span = ({ start, end }: Span): Span | undefined => {
    if (!start.isSame(end, 'day')) return undefined;
    const lastMinute = end.subtract(1, 'minute');
    const from = toAxis(start);
    const to = toAxis(lastMinute);
    if (!from || !to || to.hour() - from.hour() !== lastMinute.hour() - start.hour()) return undefined;
    return { start: from, end: to.add(1, 'minute') };
  };

  const viewProps = {
    startTime: '00:00:00',
    endTime: hours.length < 24 ? `${pad(hours.length)}:00:00` : LAST_TIME,
    intervalMinutes: 60,
    slotLabelInterval: 60,
    slotLabelFormat: (value: string) => {
      const d = dayjs(value);
      return `${pad(hours.at(d.hour()) ?? d.hour())}:${pad(d.minute())}`;
    },
    getTimeSlotProps: ({ start }: { start: string }) => {
      const row = dayjs(start).hour();
      return row > 0 && hours.at(row) !== (hours.at(row - 1) ?? 0) + 1 ? GAP_PROPS : undefined;
    },
    getCurrentTime: () => {
      const now = dayjs();
      return (toAxis(now) ?? now.hour(23).minute(59)).toDate();
    },
  };

  return { span, viewProps };
};
