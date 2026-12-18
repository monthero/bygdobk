import { Trans, useLingui } from '@lingui/react/macro';
import { ActionIcon, Anchor, Badge, Button, FileButton, Group, Stack, Text, Tooltip } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Link } from '@tanstack/react-router';
import { useState, type FC } from 'react';

import { useIsAdmin, useSessionUserId } from '~/components/auth/hooks';
import { ArrowRight, Camera, MapPin, Plus, ResponsiveModal, Trash } from '~/components/ui';
import { notifyDone } from '~/pages/board/format';
import {
  HALL_PHOTO_ACCEPT,
  MAX_HALL_PHOTOS,
  useAddHallPhoto,
  useHallPhotos,
  useRemoveHallPhoto,
  type HallPhoto,
} from '~/shuttlekaos/hallPhotos';
import type { SessionLocation } from '~/shuttlekaos/model';

import { useLocations } from '../locations';
import { HALL_KINDS, HallKind, photoErrorMessage } from './labels';

import classes from './HallPhotos.module.css';

const NO_PHOTOS: HallPhoto[] = [];

type Hall = Pick<SessionLocation, 'locationId' | 'name'>;

const usePhotosOf = (locationId: string) => useHallPhotos().data?.get(locationId) ?? NO_PHOTOS;

const useHallKind = (locationId: string) => {
  const hall = useLocations().data?.find((location) => location.locationId === locationId);
  if (!hall) return null;
  return hall.indoor ? HallKind.enum.indoor : HallKind.enum.outdoor;
};

export const OutdoorBadge: FC<{ locationId: string }> = ({ locationId }) => {
  const { i18n } = useLingui();
  if (useHallKind(locationId) !== HallKind.enum.outdoor) return null;
  return (
    <Badge size="sm" variant="light" color="teal" className={classes.badge}>
      {i18n._(HALL_KINDS[HallKind.enum.outdoor])}
    </Badge>
  );
};

export const HallCover: FC<{ locationId: string; className?: string }> = ({ locationId, className }) => {
  const cover = usePhotosOf(locationId).at(0);
  if (!cover) {
    return (
      <span className={classes.coverEmpty} aria-hidden>
        <MapPin className={className} />
      </span>
    );
  }
  return <img src={cover.src} alt="" loading="lazy" decoding="async" className={classes.cover} />;
};

const Gallery: FC<{ hall: Hall; sessionsLink?: boolean }> = ({ hall, sessionsLink }) => {
  const { t, i18n } = useLingui();
  const userId = useSessionUserId();
  const isAdmin = useIsAdmin();
  const photos = usePhotosOf(hall.locationId);
  const kind = useHallKind(hall.locationId);
  const [picked, setPicked] = useState<string | null>(null);
  const add = useAddHallPhoto();
  const remove = useRemoveHallPhoto();
  const shown = photos.find((photo) => photo.id === picked) ?? photos.at(0);
  const canAdd = userId !== undefined && photos.length < MAX_HALL_PHOTOS;
  const canRemove = shown !== undefined && (isAdmin || (userId !== undefined && shown.addedBy === userId));
  const error = add.error ?? remove.error;

  const upload = (file: File | null) => {
    if (!file) return;
    remove.reset();
    add.mutate({ locationId: hall.locationId, file }, { onSuccess: () => notifyDone(t`Photo added. Thanks!`) });
  };

  const removeShown = () => {
    if (!shown) return;
    add.reset();
    remove.mutate(shown.id, { onSuccess: () => setPicked(null) });
  };

  return (
    <Stack gap="sm">
      {kind && (
        <Text size="sm" c="dimmed">
          {i18n._(HALL_KINDS[kind])}
        </Text>
      )}
      {shown ? (
        <figure className={classes.figure}>
          <img src={shown.src} alt={t`Photo of ${hall.name}`} className={classes.photo} />
          {shown.credit && (
            <figcaption className={classes.credit}>
              <Trans comment="Credit line under a photo. The name of the photographer and the license follow">
                Photo:
              </Trans>{' '}
              {shown.sourceUrl ? (
                <Anchor href={shown.sourceUrl} target="_blank" rel="noopener noreferrer" inherit>
                  {shown.credit}
                </Anchor>
              ) : (
                shown.credit
              )}
            </figcaption>
          )}
        </figure>
      ) : (
        <div className={classes.empty}>
          <Camera aria-hidden />
          <Text size="sm">
            {userId ? (
              <Trans>No photos yet. Add one so people know what to expect.</Trans>
            ) : (
              <Trans>No photos yet.</Trans>
            )}
          </Text>
        </div>
      )}
      {photos.length > 1 && (
        <ul className={classes.thumbs}>
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <button
                type="button"
                className={classes.thumb}
                aria-label={t`Show photo ${index + 1}`}
                aria-pressed={photo.id === shown?.id}
                onClick={() => setPicked(photo.id)}
              >
                <img src={photo.src} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <Text size="sm" c="red" role="alert">
          {i18n._(photoErrorMessage(error))}
        </Text>
      )}
      {(canAdd || canRemove) && (
        <Group justify="space-between" gap="xs">
          {canRemove ? (
            <Button
              variant="subtle"
              color="red"
              leftSection={<Trash />}
              loading={remove.isPending}
              disabled={add.isPending}
              onClick={removeShown}
            >
              <Trans comment="Button: delete the hall photo that is shown">Remove photo</Trans>
            </Button>
          ) : (
            <span />
          )}
          {canAdd && (
            <FileButton accept={HALL_PHOTO_ACCEPT} onChange={upload}>
              {(props) => (
                <Button {...props} leftSection={<Plus />} loading={add.isPending} disabled={remove.isPending}>
                  <Trans comment="Button: upload a photo of a sports hall">Add photo</Trans>
                </Button>
              )}
            </FileButton>
          )}
        </Group>
      )}
      {canAdd && (
        <Text size="xs" c="dimmed">
          <Trans>Add photos you took yourself. Show the hall, not the people in it.</Trans>
        </Text>
      )}
      {sessionsLink && (
        <Button
          variant="default"
          rightSection={<ArrowRight />}
          renderRoot={(props) => <Link {...props} to="/shuttlekaos" search={{ hall: hall.locationId }} />}
        >
          <Trans comment="Link from a hall's photos to the list of sessions played at that hall">
            Sessions at this hall
          </Trans>
        </Button>
      )}
    </Stack>
  );
};

export const HallPhotosButton: FC<{ hall: Hall; sessionsLink?: boolean }> = ({ hall, sessionsLink }) => {
  const { t } = useLingui();
  const userId = useSessionUserId();
  const [opened, controls] = useDisclosure(false);
  const photos = usePhotosOf(hall.locationId);
  const cover = photos.at(0);
  if (!cover && !userId) return null;
  const label = cover ? t`Photos of ${hall.name}` : t`Add a photo of ${hall.name}`;

  return (
    <>
      <Tooltip label={label} withArrow>
        {cover ? (
          <button type="button" className={classes.trigger} aria-label={label} onClick={controls.open}>
            <img src={cover.src} alt="" loading="lazy" />
            {photos.length > 1 && <span className={classes.count}>{photos.length}</span>}
          </button>
        ) : (
          <ActionIcon
            variant="subtle"
            color="gray"
            radius="xl"
            size={26}
            className={classes.add}
            aria-label={label}
            onClick={controls.open}
          >
            <Camera />
          </ActionIcon>
        )}
      </Tooltip>
      <ResponsiveModal opened={opened} onClose={controls.close} title={hall.name}>
        <Gallery hall={hall} sessionsLink={sessionsLink} />
      </ResponsiveModal>
    </>
  );
};
