import { z } from 'zod';

import { SessionLocation } from './model.ts';

export const PLACES_FUNCTION = 'shuttlekaos-places';
export const MIN_PLACE_QUERY = 3;
export const MAX_PLACE_QUERY = 100;

export const OsmId = z.string().regex(/^[NWR]\d+$/);

const Lat = z.number().min(-90).max(90);
const Lng = z.number().min(-180).max(180);

export const Place = z.object({
  osmId: OsmId,
  name: z.string().trim().min(1).max(80),
  address: z.string().trim().max(160).nullable(),
  lat: Lat,
  lng: Lng,
  region: z.string().trim().min(1).max(80).nullable(),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
});
export type Place = z.infer<typeof Place>;

export const LocationStatus = z.enum(['pending', 'approved', 'hidden', 'disabled']);
export type LocationStatus = z.infer<typeof LocationStatus>;

export const PlaceAction = z.enum(['search', 'add']);
export type PlaceAction = z.infer<typeof PlaceAction>;

export const PlacesRequest = z.discriminatedUnion('action', [
  z.object({
    action: z.literal(PlaceAction.enum.search),
    query: z.string().trim().min(MIN_PLACE_QUERY).max(MAX_PLACE_QUERY),
  }),
  z.object({
    action: z.literal(PlaceAction.enum.add),
    place: Place.pick({ osmId: true, name: true, lat: true, lng: true }),
    name: z.string().trim().min(1).max(80),
    indoor: z.boolean().default(true),
  }),
]);
export type PlacesRequest = z.infer<typeof PlacesRequest>;

export const PlaceSearchReply = z.object({ places: z.array(Place) });
export type PlaceSearchReply = z.infer<typeof PlaceSearchReply>;

export const AddedLocation = SessionLocation.extend({ status: LocationStatus });
export type AddedLocation = z.infer<typeof AddedLocation>;

export const PlaceAddReply = z.object({ location: AddedLocation });
export type PlaceAddReply = z.infer<typeof PlaceAddReply>;

export const PlacesProblem = z.enum(['loggedOut', 'invalid', 'notFound', 'notAllowed', 'tooMany', 'failed']);
export type PlacesProblem = z.infer<typeof PlacesProblem>;

export const PlacesFailure = z.object({ error: PlacesProblem });
export type PlacesFailure = z.infer<typeof PlacesFailure>;
