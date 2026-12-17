import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import {
  Anchor,
  Badge,
  Button,
  FileButton,
  Group,
  Loader,
  Paper,
  Popover,
  SegmentedControl,
  Skeleton,
  Text,
} from '@mantine/core';
import { memo, type FC } from 'react';

import { ArrowCounterClockwise, Check, Clock, EyeSlash, Flag, MapPin, Plus, Prohibit, X } from '~/components/ui';
import { formatWhen, notifyDone, notifyFailed } from '~/pages/board/format';
import {
  CANCEL_REASONS,
  HALL_KINDS,
  hallErrorMessage,
  HallKind,
  photoErrorMessage,
  REPORT_REASONS,
} from '~/pages/shuttlekaos/halls/labels';
import { areaText, mapsUrl, refreshLocations } from '~/pages/shuttlekaos/locations';
import {
  HALL_PHOTO_ACCEPT,
  hallPhotoSrc,
  MAX_HALL_PHOTOS,
  useAddHallPhoto,
  useRemoveHallPhoto,
} from '~/shuttlekaos/hallPhotos';
import {
  ReviewAction,
  useReviewLocation,
  useSetIndoor,
  type BoardLocation,
  type BoardPhoto,
  type LocationReport,
} from '~/shuttlekaos/halls';
import { LocationStatus } from '~/shuttlekaos/places';

import { isOff } from './review';

import classes from './HallsPage.module.css';

const SKELETON_CARDS = [0, 1, 2, 3, 4, 5];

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

const HallPhoto: FC<{ photo: BoardPhoto; hallName: string }> = ({ photo, hallName }) => {
  const { t } = useLingui();
  const remove = useRemoveHallPhoto();
  const src = hallPhotoSrc(photo);
  const by = photo.addedByName ?? photo.credit;
  return (
    <li className={classes.photos__item}>
      <a href={src} target="_blank" rel="noopener noreferrer" title={by ?? undefined}>
        <img src={src} alt={t`Photo of ${hallName}`} loading="lazy" className={classes.photos__image} />
      </a>
      <Popover withArrow shadow="md" position="top">
        <Popover.Target>
          <Button size="compact-xs" variant="subtle" color="red" loading={remove.isPending}>
            <Trans comment="Button under a hall photo on the board screen: delete the photo">Remove</Trans>
          </Button>
        </Popover.Target>
        <Popover.Dropdown>
          <Group gap="xs">
            <Text size="sm">
              <Trans>Remove this photo?</Trans>
            </Text>
            <Button
              size="compact-sm"
              color="red"
              onClick={() => remove.mutate(photo.id, { onSuccess: () => void refreshLocations() })}
            >
              <Trans comment="Button under a hall photo on the board screen: delete the photo">Remove</Trans>
            </Button>
          </Group>
        </Popover.Dropdown>
      </Popover>
    </li>
  );
};

const AddPhoto: FC<{ hall: BoardLocation }> = ({ hall }) => {
  const { t, i18n } = useLingui();
  const add = useAddHallPhoto();

  const upload = (file: File | null) => {
    if (!file) return;
    add.mutate(
      { locationId: hall.id, file },
      {
        onSuccess: () => {
          notifyDone(t`Photo added. Thanks!`);
          void refreshLocations();
        },
        onError: (error) => notifyFailed(i18n._(photoErrorMessage(error))),
      },
    );
  };

  return (
    <li className={classes.photos__item}>
      <FileButton accept={HALL_PHOTO_ACCEPT} onChange={upload}>
        {(props) => (
          <button {...props} type="button" className={classes.photos__add} disabled={add.isPending}>
            <span className={classes.photos__slot}>{add.isPending ? <Loader size="xs" /> : <Plus aria-hidden />}</span>
            <Trans comment="Button: upload a photo of a sports hall">Add photo</Trans>
          </button>
        )}
      </FileButton>
    </li>
  );
};

const KindSwitch: FC<{ hall: BoardLocation }> = ({ hall }) => {
  const { t, i18n } = useLingui();
  const setIndoor = useSetIndoor();
  return (
    <SegmentedControl
      size="xs"
      aria-label={t`Indoor or outdoor`}
      className={classes.halls__kind}
      disabled={setIndoor.isPending}
      value={hall.isIndoor ? HallKind.enum.indoor : HallKind.enum.outdoor}
      data={HallKind.options.map((value) => ({ value, label: i18n._(HALL_KINDS[value]) }))}
      onChange={(value) =>
        setIndoor.mutate(
          { locationId: hall.id, indoor: value === HallKind.enum.indoor },
          { onSuccess: () => void refreshLocations() },
        )
      }
    />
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
    <Paper withBorder radius="md" component="li" className={classes.halls__item}>
      <div className={classes.halls__what}>
        <div className={classes.halls__head}>
          <Text fw={600} className={classes.halls__name}>
            {name}
          </Text>
          <StatusBadge hall={hall} />
        </div>
        <Anchor href={mapsUrl(hall)} target="_blank" rel="noopener noreferrer" size="sm" className={classes.halls__map}>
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

      <KindSwitch hall={hall} />

      <ul className={classes.photos}>
        {hall.photos.map((photo) => (
          <HallPhoto key={photo.id} photo={photo} hallName={name} />
        ))}
        {hall.photos.length < MAX_HALL_PHOTOS && <AddPhoto hall={hall} />}
      </ul>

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

      <Group gap="xs" className={classes.halls__actions}>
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
    </Paper>
  );
});

type ListProps = { halls: BoardLocation[]; onDisable: AskHandler; onDismiss: AskHandler };

export const HallList: FC<ListProps> = ({ halls, onDisable, onDismiss }) => (
  <ul className={classes.halls}>
    {halls.map((hall) => (
      <HallItem key={hall.id} hall={hall} onDisable={onDisable} onDismiss={onDismiss} />
    ))}
  </ul>
);

export const HallListSkeleton: FC = () => (
  <div className={classes.halls} aria-busy>
    {SKELETON_CARDS.map((i) => (
      <Skeleton key={i} height={168} radius="md" />
    ))}
  </div>
);
