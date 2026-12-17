import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { z } from 'zod';

import { UNREADABLE_PHOTO } from '~/components/auth/avatar';
import { MAX_HALL_PHOTOS } from '~/shuttlekaos/hallPhotos';
import { CancelReason, ReportReason } from '~/shuttlekaos/model';
import { ShuttleKaosError, shuttleKaosProblemMessage } from '~/shuttlekaos/queries';
import { ShuttleKaosProblem } from '~/shuttlekaos/store';

export const HALL_NAME_MAX = 80;
export const NOTE_MAX = 500;
export const NOTE_COUNT_FROM = 400;

export const noteCount = (note: string) =>
  note.length >= NOTE_COUNT_FROM ? `${note.length} / ${NOTE_MAX}` : undefined;

export const REPORT_REASONS: Record<ReportReason, MessageDescriptor> = {
  [ReportReason.enum.unsafe]: msg({ message: 'Unsafe', comment: 'Why a sports hall was reported or disabled' }),
  [ReportReason.enum.closed]: msg({ message: 'Closed or gone', comment: 'Why a sports hall was reported' }),
  [ReportReason.enum.wrong_place]: msg({
    message: 'Wrong place on the map',
    comment: 'Why a sports hall was reported',
  }),
  [ReportReason.enum.duplicate]: msg({
    message: 'Duplicate',
    comment: 'Why a sports hall was reported: it is in the list twice',
  }),
  [ReportReason.enum.photo]: msg({
    message: 'A photo is wrong',
    comment: 'Why a sports hall was reported: one of its photos shows something else or should not be there',
  }),
};

export const HallKind = z.enum(['indoor', 'outdoor']);
export type HallKind = z.infer<typeof HallKind>;

export const HALL_KINDS: Record<HallKind, MessageDescriptor> = {
  [HallKind.enum.indoor]: msg({ message: 'Indoor', comment: 'A place to play badminton that is inside a building' }),
  [HallKind.enum.outdoor]: msg({ message: 'Outdoor', comment: 'A place to play badminton that is outside' }),
};

export const CANCEL_REASONS: Record<CancelReason, MessageDescriptor> = {
  [CancelReason.enum.unsafe]: msg({ message: 'Unsafe', comment: 'Why a sports hall was reported or disabled' }),
  [CancelReason.enum.closed]: msg({ message: 'Closed', comment: 'Why a sports hall was disabled' }),
  [CancelReason.enum.other]: msg({ message: 'Other', context: 'Why a sports hall was disabled' }),
};

export const CANCEL_SENTENCES: Record<CancelReason, MessageDescriptor> = {
  [CancelReason.enum.unsafe]: msg`The hall was disabled as unsafe.`,
  [CancelReason.enum.closed]: msg`The hall is closed.`,
  [CancelReason.enum.other]: msg`The hall can't be used right now.`,
};

const HALL_ERRORS: Partial<Record<ShuttleKaosProblem, MessageDescriptor>> = {
  [ShuttleKaosProblem.enum.tooMany]: msg`That's a lot of reports for one day. Try again tomorrow.`,
  [ShuttleKaosProblem.enum.notFound]: msg`This hall is no longer listed.`,
  [ShuttleKaosProblem.enum.offline]: shuttleKaosProblemMessage(ShuttleKaosProblem.enum.offline),
};
const HALL_FAILED = msg`That didn't work. Try again.`;

export const hallErrorMessage = (error: unknown) =>
  (error instanceof ShuttleKaosError ? HALL_ERRORS[error.problem] : undefined) ?? HALL_FAILED;

const PHOTO_ERRORS: Partial<Record<ShuttleKaosProblem, MessageDescriptor>> = {
  [ShuttleKaosProblem.enum.invalid]: UNREADABLE_PHOTO,
  [ShuttleKaosProblem.enum.full]: msg`This hall already has ${MAX_HALL_PHOTOS} photos.`,
  [ShuttleKaosProblem.enum.tooMany]: msg`That's a lot of photos for one day. Try again tomorrow.`,
};

export const photoErrorMessage = (error: unknown) =>
  (error instanceof ShuttleKaosError ? PHOTO_ERRORS[error.problem] : undefined) ?? hallErrorMessage(error);
