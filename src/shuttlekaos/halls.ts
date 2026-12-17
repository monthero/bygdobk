import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { queryClient } from '~/cms/queryClient';
import { useIsAdmin, useSessionUserId } from '~/components/auth/hooks';
import { onUserNudge } from '~/notifications/queries';
import { getSupabase } from '~/supabase/client';

import { CancelReason, ReportReason } from './model';
import {
  LocationStatus,
  MIN_PLACE_QUERY,
  PlaceAction,
  PlaceAddReply,
  PlaceSearchReply,
  PLACES_FUNCTION,
  PlacesFailure,
  PlacesProblem,
  type AddedLocation,
  type Place,
  type PlacesRequest,
} from './places';
import { callRpc, Count, type MutationOptions, type QueryOptions } from './queries';

export const PLACES_KEY = 'shuttlekaos-places';
export const BOARD_LOCATIONS_KEY = 'shuttlekaos-board-locations';

export const ReviewAction = z.enum(['approve', 'hide', 'disable', 'dismiss']);
export type ReviewAction = z.infer<typeof ReviewAction>;

const LocationReport = z.object({
  id: z.uuid(),
  reason: ReportReason,
  note: z.string().nullable(),
  reporterName: z.string().nullable(),
  createdAt: z.string(),
});
export type LocationReport = z.infer<typeof LocationReport>;

const BoardPhoto = z.object({
  id: z.uuid(),
  path: z.string().nullable(),
  url: z.string().nullable(),
  credit: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  addedByName: z.string().nullable(),
});
export type BoardPhoto = z.infer<typeof BoardPhoto>;

const BoardLocation = z.object({
  id: z.uuid(),
  name: z.string(),
  address: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  region: z.string().nullable(),
  countryCode: z.string().nullable(),
  status: LocationStatus,
  isIndoor: z.boolean(),
  photos: z.array(BoardPhoto),
  statusReason: CancelReason.nullable(),
  createdAt: z.string(),
  createdByName: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  upcomingSessions: Count,
  reports: z.array(LocationReport),
});
export type BoardLocation = z.infer<typeof BoardLocation>;

const BoardLocations = z.array(BoardLocation);

export class PlacesError extends Error {
  readonly problem: PlacesProblem;

  constructor(problem: PlacesProblem, cause?: unknown) {
    super(problem, { cause });
    this.problem = problem;
  }
}

type PlacesKey = readonly [typeof PLACES_KEY, string];
type BoardLocationsKey = readonly [typeof BOARD_LOCATIONS_KEY, string | undefined];
type AddVariables = { place: Place; name: string; indoor: boolean };
type IndoorVariables = { locationId: string; indoor: boolean };
type ReportVariables = { locationId: string; reason: ReportReason; note: string };
type ReviewVariables = { locationId: string; action: ReviewAction; reason?: CancelReason; note?: string };

const placesProblem = async (error: unknown): Promise<PlacesProblem> => {
  if (error instanceof FunctionsFetchError) return PlacesProblem.enum.failed;
  if (!(error instanceof FunctionsHttpError) || !(error.context instanceof Response)) return PlacesProblem.enum.failed;
  const body = PlacesFailure.safeParse(await error.context.json().catch(() => null));
  return body.success ? body.data.error : PlacesProblem.enum.failed;
};

const callPlaces = async (request: PlacesRequest): Promise<unknown> => {
  const supabase = await getSupabase();
  const { data, error } = await supabase.functions.invoke(PLACES_FUNCTION, { body: request });
  if (error) throw new PlacesError(await placesProblem(error), error);
  return data;
};

const searchPlaces = async (query: string) =>
  PlaceSearchReply.parse(await callPlaces({ action: PlaceAction.enum.search, query })).places;

const addPlace = async ({ place, name, indoor }: AddVariables) =>
  PlaceAddReply.parse(
    await callPlaces({
      action: PlaceAction.enum.add,
      place: { osmId: place.osmId, name: place.name, lat: place.lat, lng: place.lng },
      name,
      indoor,
    }),
  ).location;

const reportLocation = async ({ locationId, reason, note }: ReportVariables) => {
  await callRpc('report_shuttlekaos_location', { p_location: locationId, p_reason: reason, p_note: note });
};

const refreshBoardLocations = () => queryClient.invalidateQueries({ queryKey: [BOARD_LOCATIONS_KEY] });

onUserNudge(() => void refreshBoardLocations());

const fetchBoardLocations = async () => BoardLocations.parse(await callRpc('board_shuttlekaos_locations'));

const reviewLocation = async ({ locationId, action, reason, note }: ReviewVariables) => {
  await callRpc('review_shuttlekaos_location', {
    p_location: locationId,
    p_action: action,
    p_reason: reason ?? null,
    p_note: note ?? null,
  });
};

const setIndoor = async ({ locationId, indoor }: IndoorVariables) => {
  await callRpc('set_shuttlekaos_location_indoor', { p_location: locationId, p_indoor: indoor });
};

export const usePlaceSearch = <T = Place[]>(query: string, options?: QueryOptions<Place[], T, PlacesKey>) => {
  const term = query.trim();
  return useQuery({
    queryKey: [PLACES_KEY, term] as const,
    queryFn: term.length >= MIN_PLACE_QUERY ? () => searchPlaces(term) : skipToken,
    staleTime: Infinity,
    ...options,
  });
};

export const useAddPlace = (options?: MutationOptions<AddedLocation, AddVariables>) =>
  useMutation({ mutationFn: addPlace, ...options });

export const useReportLocation = (options?: MutationOptions<void, ReportVariables>) =>
  useMutation({ mutationFn: reportLocation, ...options });

export const useBoardLocations = <T = BoardLocation[]>(
  options?: QueryOptions<BoardLocation[], T, BoardLocationsKey>,
) => {
  const userId = useSessionUserId();
  const isAdmin = useIsAdmin();
  return useQuery({
    queryKey: [BOARD_LOCATIONS_KEY, userId] as const,
    queryFn: userId && isAdmin ? fetchBoardLocations : skipToken,
    ...options,
  });
};

export const useReviewLocation = (options?: MutationOptions<void, ReviewVariables>) =>
  useMutation({
    mutationFn: reviewLocation,
    onSettled: refreshBoardLocations,
    ...options,
  });

export const useSetIndoor = (options?: MutationOptions<void, IndoorVariables>) =>
  useMutation({ mutationFn: setIndoor, onSettled: refreshBoardLocations, ...options });
