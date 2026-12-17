import { Trans, useLingui } from '@lingui/react/macro';
import { Badge, Group as Row, Paper, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';

import '@mantine/schedule/styles.css';
import { Schedule, type ScheduleEventData, type ScheduleLabelsOverride, type ScheduleProps } from '@mantine/schedule';
import { memo, useCallback, useMemo } from 'react';

import { affects, isTraining, occurrences, type CalendarEvent, type Occurrence, type Season } from '~/cms/calendar';
import { useSiteContent } from '~/cms/content';
import { useGroups } from '~/cms/siteData';
import { AddressLink } from '~/components/ui';
import { GROUP_COLORS, type Group } from '~/data/club';
import { EVENT_KINDS } from '~/data/events';
import {
  CLOCK,
  date,
  dayjs,
  formatDate,
  formatDateRange,
  ISO_DAY,
  LONG_DATE,
  SHORT_DATE,
  today,
  weekdayName,
  type Dayjs,
} from '~/utils/dates';
import { plannedSessions, seasonTraining, weeklySessions } from '~/utils/training';

import { busyHours, timeAxis } from './timeAxis';

import classes from './TrainingSchedule.module.css';

const PHONE_QUERY = '(max-width: 47.99em)';
const SYNC_QUERY = { getInitialValueInEffect: false };
const VIEW_CLASS_NAMES = { headerControl: classes.headerControl };

type WeekViewProps = NonNullable<ScheduleProps['weekViewProps']>;
type RenderEvent = NonNullable<WeekViewProps['renderEvent']>;
type Payload = { off?: string; faded?: boolean };
type TimeAxis = ReturnType<typeof timeAxis>;

const renderWeekLabel: WeekViewProps['renderWeekLabel'] = ({ weekStart, weekEnd }) =>
  formatDateRange(date(weekStart), date(weekEnd), SHORT_DATE);

const payloadOf = (event: ScheduleEventData): Payload => event.payload ?? {};

const renderEvent: RenderEvent = (event, props) => {
  const { off, faded } = payloadOf(event);
  return (
    <UnstyledButton
      {...props}
      className={`${props.className ?? ''} ${classes.event}`}
      data-off={off ? true : undefined}
      data-faded={faded || undefined}
    />
  );
};

const dayHeader: NonNullable<ScheduleProps['dayViewProps']>['headerFormat'] = (day) => formatDate(date(day), LONG_DATE);

const scheduleTime = (d: Dayjs) => d.format('YYYY-MM-DD HH:mm:ss');

const WEEKDAY_CLOCK: Intl.DateTimeFormatOptions = { weekday: 'short', ...CLOCK };

const timeOf = ({ event, start, end }: Occurrence) => {
  if (!event.startTime && !event.endTime) return undefined;
  if (!event.endTime) return formatDate(start, CLOCK);
  return formatDateRange(start, end, start.isSame(end, 'day') ? CLOCK : WEEKDAY_CLOCK);
};

const placement = ({ start, end }: { start: Dayjs; end: Dayjs }, axis: TimeAxis) =>
  axis.span({ start, end }) ?? { start: start.startOf('day'), end: end.subtract(1, 'second').endOf('day') };

const otherEvents = (events: readonly CalendarEvent[], season: Season, group: Group | undefined, axis: TimeAxis) =>
  events
    .values()
    .filter((e) => !isTraining(e) && (!group || affects(e, group)))
    .flatMap((e) => occurrences(e, season.start, season.end))
    .map((occurrence): ScheduleEventData<Payload> => {
      const { event, day } = occurrence;
      const { start, end } = placement(occurrence, axis);
      const time = timeOf(occurrence);
      return {
        id: `${event.id}-${day.format(ISO_DAY)}`,
        title: [event.title, time].filter(Boolean).join(' · '),
        start: scheduleTime(start),
        end: scheduleTime(end),
        color: EVENT_KINDS[event.kind].color,
        variant: 'light',
        payload: { faded: true },
      };
    })
    .toArray();

type Props = { season: Season; group?: Group };

const DayList = memo<Props>(({ season, group }) => {
  const groups = useGroups();
  const { events } = useSiteContent();
  const days = useMemo(
    () =>
      Map.groupBy(
        weeklySessions(seasonTraining(events, season)).filter((s) => !group || s.group === group),
        (s) => s.weekday,
      ),
    [events, season, group],
  );

  return (
    <Paper withBorder radius="lg" p="md">
      <Stack gap="md">
        {days.size === 0 && (
          <Text c="dimmed">
            <Trans>No training times yet.</Trans>
          </Text>
        )}
        {Array.from(days, ([weekday, sessions]) => (
          <Stack key={weekday} gap={8}>
            <Title order={3} size="h4" className="capitalize-first">
              {weekdayName(weekday)}
            </Title>
            {sessions.map((s) => (
              <Row key={`${s.group}-${s.start}-${s.venue?.name}`} justify="space-between" wrap="nowrap" gap="sm">
                <Stack gap={2}>
                  <Row gap={8} wrap="nowrap">
                    <Badge color={GROUP_COLORS[s.group]} variant="light">
                      {groups[s.group].name}
                    </Badge>
                    {groups[s.group].coached && (
                      <Text size="sm" c="dimmed">
                        <Trans>With coach</Trans>
                      </Text>
                    )}
                  </Row>
                  {s.venue && (
                    <Text size="sm" c="dimmed">
                      <AddressLink place={s.venue} />
                    </Text>
                  )}
                </Stack>
                <Text fw={600} className="tabular">
                  {s.start}–{s.end}
                </Text>
              </Row>
            ))}
          </Stack>
        ))}
      </Stack>
    </Paper>
  );
});

const WeekSchedule = memo<Props>(({ season, group }) => {
  const { t } = useLingui();
  const { events } = useSiteContent();
  const groups = useGroups();

  const sessions = useMemo(() => plannedSessions(events, season.start, season.end, group), [events, season, group]);
  const axis = useMemo(() => timeAxis(busyHours(sessions)), [sessions]);

  const scheduleEvents = useMemo<ScheduleEventData<Payload>[]>(
    () => [
      ...sessions.map((s): ScheduleEventData<Payload> => {
        const { start, end } = placement(s, axis);
        return {
          id: `${s.event.id}-${s.day.format(ISO_DAY)}`,
          title: [groups[s.group].name, s.event.venue?.name].filter(Boolean).join(' · '),
          start: scheduleTime(start),
          end: scheduleTime(end),
          color: s.off ? 'gray' : GROUP_COLORS[s.group],
          variant: 'light',
          payload: { off: s.off?.title },
        };
      }),
      ...otherEvents(events, season, group, axis),
    ],
    [sessions, groups, events, season, group, axis],
  );

  const renderEventBody = useCallback(
    (event: ScheduleEventData) => {
      const reason = payloadOf(event).off;
      return (
        <>
          <span className={classes.title}>{event.title}</span>
          {reason && <span className={classes.offNote}>{t`No training: ${reason}`}</span>}
        </>
      );
    },
    [t],
  );

  const labels = useMemo<ScheduleLabelsOverride>(
    () => ({
      day: t`Day`,
      week: t`Week`,
      month: t`Month`,
      year: t`Year`,
      allDay: t`All day`,
      today: t`This week`,
      next: t`Next`,
      previous: t`Previous`,
      noEvents: t`No training`,
      agenda: t`List`,
      weekday: t`Weekday`,
      timeSlot: t`Time slot`,
      more: t`More`,
      moreLabel: (count) => t`+${count} more`,
      selectMonth: t`Select month`,
      selectYear: t`Select year`,
      switchToDayView: t`Switch to day view`,
      switchToWeekView: t`Switch to week view`,
      switchToMonthView: t`Switch to month view`,
      switchToYearView: t`Switch to year view`,
      viewSelectLabel: t`Calendar view`,
    }),
    [t],
  );

  const weekViewProps = useMemo<ScheduleProps['weekViewProps']>(
    () => ({
      ...axis.viewProps,
      renderWeekLabel,
      renderEvent,
      highlightToday: true,
      withWeekNumber: true,
      slotHeight: 48,
      classNames: VIEW_CLASS_NAMES,
    }),
    [axis],
  );

  const dayViewProps = useMemo<ScheduleProps['dayViewProps']>(
    () => ({ ...axis.viewProps, headerFormat: dayHeader, classNames: VIEW_CLASS_NAMES, renderEvent }),
    [axis],
  );

  const now = today();
  const inSeason = !now.isBefore(season.start, 'day') && !now.isAfter(season.end, 'day');
  const opening = (inSeason ? now : season.start).format(ISO_DAY);

  return (
    <Schedule
      key={season.id}
      events={scheduleEvents}
      defaultDate={opening}
      defaultView="week"
      mode="static"
      labels={labels}
      locale={dayjs.locale()}
      renderEventBody={renderEventBody}
      weekViewProps={weekViewProps}
      dayViewProps={dayViewProps}
      className={classes.schedule}
    />
  );
});

export const TrainingSchedule = memo<Props>((props) => {
  const phone = useMediaQuery(PHONE_QUERY, false, SYNC_QUERY);
  return phone ? <DayList season={props.season} group={props.group} /> : <WeekSchedule {...props} />;
});
