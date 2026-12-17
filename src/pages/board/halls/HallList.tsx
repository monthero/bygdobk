import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { Anchor, Badge, Button, Group, Paper, Skeleton, Stack, Text } from '@mantine/core';
import { memo, type FC } from 'react';

import { ArrowCounterClockwise, Check, Clock, EyeSlash, Flag, MapPin, Prohibit, X } from '~/components/ui';
import { formatWhen, notifyDone } from '~/pages/board/format';
import { CANCEL_REASONS, hallErrorMessage, REPORT_REASONS } from '~/pages/shuttlekaos/halls/labels';
import { areaText, mapsUrl, refreshLocations } from '~/pages/shuttlekaos/locations';
import { ReviewAction, useReviewLocation, type BoardLocation, type LocationReport } from '~/shuttlekaos/halls';
import { LocationStatus } from '~/shuttlekaos/places';

import { isOff } from './review';

import classes from './HallsPage.module.css';

const SKELETON_ROWS = [0, 1, 2];

const STATUS_LABELS: Record<LocationStatus, MessageDescriptor> = {
  [LocationStatus.enum.approved]: msg({ message: 'Approved', comment: 'Badge: everyone can pick this sports hall' }),
  [LocationStatus.enum.pending]: msg({
    message: 'Waiting',
    comment: 'Badge: a player added this sports hall and the board has not looked at it yet',
  }),
  [LocationStatus.enum.hidden]: msg({ message: 'Hidden', comment: 'Badge: this sports hall is not shown to players' }),
  [LocationStatus.enum.disabled]: msg({
    message: 'Disabled',
    comment: 'Badge: this sports hall can not be used for sessions',
  }),
};

const STATUS_COLORS: Record<LocationStatus, string> = {
  [LocationStatus.enum.approved]: 'green',
  [LocationStatus.enum.pending]: 'yellow',
  [LocationStatus.enum.hidden]: 'gray',
  [LocationStatus.enum.disabled]: 'red',
};

const STATUS_ICONS: Record<LocationStatus, FC> = {
  [LocationStatus.enum.approved]: Check,
  [LocationStatus.enum.pending]: Clock,
  [LocationStatus.enum.hidden]: EyeSlash,
  [LocationStatus.enum.disabled]: Prohibit,
};

const StatusBadge: FC<{ hall: BoardLocation }> = ({ hall: { status, statusReason } }) => {
  const { i18n } = useLingui();
  const Icon = STATUS_ICONS[status];
  const label = i18n._(STATUS_LABELS[status]);
  const reason = status === LocationStatus.enum.disabled && statusReason ? i18n._(CANCEL_REASONS[statusReason]) : null;
  return (
    <Badge color={STATUS_COLORS[status]} variant="light" leftSection={<Icon />} className={classes.halls__status}>
      {reason ? `${label} · ${reason}` : label}
    </Badge>
  );
};

const Added: FC<{ hall: BoardLocation }> = ({ hall: { createdByName, createdAt } }) => {
  const day = formatWhen(createdAt);
  if (!createdByName) return <Trans comment="When a sports hall was added to the list">Added {day}</Trans>;
  return (
    <Trans comment="Who added this sports hall, and when">
      Added by {createdByName} · {day}
    </Trans>
  );
};

const Report: FC<{ report: LocationReport }> = ({ report: { reason, note, reporterName, createdAt } }) => {
  const { i18n } = useLingui();
  const day = formatWhen(createdAt);
  return (
    <li className={classes.reports__item}>
      <Text size="sm" fw={600}>
        {i18n._(REPORT_REASONS[reason])}
      </Text>
      {note && (
        <Text size="sm" className={classes.reports__note}>
          {note}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        {reporterName ? (
          <Trans comment="Who reported a sports hall, and when">
            Reported by {reporterName} · {day}
          </Trans>
        ) : (
          <Trans comment="When a sports hall was reported">Reported {day}</Trans>
        )}
      </Text>
    </li>
  );
};

type AskHandler = (hall: BoardLocation) => void;
type ItemProps = { hall: BoardLocation; onDisable: AskHandler; onDismiss: AskHandler };

const HallItem = memo<ItemProps>(({ hall, onDisable, onDismiss }) => {
  const { t, i18n } = useLingui();
  const review = useReviewLocation();
  const running = review.isPending ? review.variables.action : null;
  const name = hall.name;
  const area = areaText(hall);
  const pending = hall.status === LocationStatus.enum.pending;
  const approved = hall.status === LocationStatus.enum.approved;

  const run = (action: ReviewAction, done: string) =>
    review.mutate(
      { locationId: hall.id, action },
      {
        onSuccess: () => {
          notifyDone(done);
          void refreshLocations();
        },
      },
    );

  const stateOf = (action: ReviewAction) => ({
    loading: running === action,
    disabled: running !== null && running !== action,
  });

  const approve = () => run(ReviewAction.enum.approve, t`${name} is approved`);
  const hide = () => run(ReviewAction.enum.hide, t`${name} is hidden`);

  return (
    <li className={classes.halls__item}>
      <div className={classes.halls__head}>
        <div className={classes.halls__what}>
          <Text fw={600} className={classes.halls__name}>
            {name}
          </Text>
          <Anchor
            href={mapsUrl(hall)}
            target="_blank"
            rel="noopener noreferrer"
            size="sm"
            className={classes.halls__map}
          >
            <MapPin aria-hidden />
            {hall.address ?? <Trans>Open in maps</Trans>}
          </Anchor>
          {area && (
            <Text size="sm" c="dimmed">
              {area}
            </Text>
          )}
          <Text size="xs" c="dimmed">
            <Added hall={hall} />
            {' · '}
            {hall.upcomingSessions > 0 ? (
              <Plural value={hall.upcomingSessions} one="# upcoming session" other="# upcoming sessions" />
            ) : (
              <Trans>No upcoming sessions</Trans>
            )}
          </Text>
        </div>
        <StatusBadge hall={hall} />
      </div>

      {hall.reports.length > 0 && (
        <div className={classes.reports}>
          <Text size="sm" fw={700} className={classes.reports__title}>
            <Flag aria-hidden />
            <Plural value={hall.reports.length} one="# open report" other="# open reports" />
          </Text>
          <ul className={classes.reports__list}>
            {hall.reports.map((report) => (
              <Report key={report.id} report={report} />
            ))}
          </ul>
        </div>
      )}

      <Group gap="xs">
        {pending && (
          <>
            <Button
              size="xs"
              radius="xl"
              leftSection={<Check />}
              {...stateOf(ReviewAction.enum.approve)}
              onClick={approve}
            >
              <Trans comment="Button: let everyone use a sports hall a player added">Approve</Trans>
            </Button>
            <Button
              size="xs"
              radius="xl"
              variant="default"
              leftSection={<X />}
              {...stateOf(ReviewAction.enum.hide)}
              onClick={hide}
            >
              <Trans comment="Button: say no to a sports hall a player added">Reject</Trans>
            </Button>
          </>
        )}
        {approved && (
          <>
            <Button
              size="xs"
              radius="xl"
              variant="light"
              color="red"
              leftSection={<Prohibit />}
              disabled={running !== null}
              onClick={() => onDisable(hall)}
            >
              <Trans comment="Button: stop a sports hall from being used">Disable</Trans>
            </Button>
            <Button
              size="xs"
              radius="xl"
              variant="default"
              leftSection={<EyeSlash />}
              {...stateOf(ReviewAction.enum.hide)}
              onClick={hide}
            >
              <Trans comment="Button: take a sports hall out of the list players pick from">Hide</Trans>
            </Button>
          </>
        )}
        {isOff(hall) && (
          <Button
            size="xs"
            radius="xl"
            variant="default"
            leftSection={<ArrowCounterClockwise />}
            {...stateOf(ReviewAction.enum.approve)}
            onClick={() => run(ReviewAction.enum.approve, t`${name} is back in the list`)}
          >
            <Trans comment="Button: let players use a hidden or disabled sports hall again">Enable again</Trans>
          </Button>
        )}
        {hall.reports.length > 0 && (
          <Button
            size="xs"
            radius="xl"
            variant="default"
            leftSection={<X />}
            disabled={running !== null}
            onClick={() => onDismiss(hall)}
          >
            <Trans>Dismiss reports</Trans>
          </Button>
        )}
      </Group>
      {review.isError && (
        <Text size="sm" c="red" role="alert">
          {i18n._(hallErrorMessage(review.error))}
        </Text>
      )}
    </li>
  );
});

type ListProps = { halls: BoardLocation[]; onDisable: AskHandler; onDismiss: AskHandler };

export const HallList: FC<ListProps> = ({ halls, onDisable, onDismiss }) => (
  <Paper withBorder radius="md" component="ul" className={classes.halls}>
    {halls.map((hall) => (
      <HallItem key={hall.id} hall={hall} onDisable={onDisable} onDismiss={onDismiss} />
    ))}
  </Paper>
);

export const HallListSkeleton: FC = () => (
  <Stack gap="xs" aria-busy>
    {SKELETON_ROWS.map((i) => (
      <Skeleton key={i} height={112} radius="md" />
    ))}
  </Stack>
);
