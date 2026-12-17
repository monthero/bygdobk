import { z } from 'zod';

import type { BoardLocation } from '~/shuttlekaos/halls';
import { LocationStatus } from '~/shuttlekaos/places';

export const HallFilter = z.enum(['review', 'all', 'off']);
export type HallFilter = z.infer<typeof HallFilter>;

export const HallDialog = z.enum(['disable', 'dismiss']);
export type HallDialog = z.infer<typeof HallDialog>;

const OFF = new Set<LocationStatus>([LocationStatus.enum.hidden, LocationStatus.enum.disabled]);

export const isOff = (hall: BoardLocation) => OFF.has(hall.status);

export const needsReview = (hall: BoardLocation) =>
  hall.status === LocationStatus.enum.pending || hall.reports.length > 0;

export const HALL_FILTERS: Record<HallFilter, (hall: BoardLocation) => boolean> = {
  [HallFilter.enum.review]: needsReview,
  [HallFilter.enum.all]: () => true,
  [HallFilter.enum.off]: isOff,
};

export const selectReviewCount = (halls: BoardLocation[]) => halls.filter(needsReview).length;
