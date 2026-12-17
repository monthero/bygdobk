import { withSupabase, type SupabaseContext } from '@supabase/server';
import { z } from 'zod';

import {
  AddedLocation,
  Place,
  PlaceAction,
  PlacesProblem,
  PlacesRequest,
  type PlaceAddReply,
  type PlaceSearchReply,
} from '../../../src/shuttlekaos/places.ts';
import { reply, withCors } from '../_shared/http.ts';

type Admin = SupabaseContext['supabaseAdmin'];

const PHOTON_URL = 'https://photon.komoot.io/api/';
const PHOTON_TIMEOUT_MS = 8000;
const PHOTON_HEADERS = { 'User-Agent': 'court-finder/1.0' };
const SEARCH_LIMIT = 8;
const VERIFY_LIMIT = 20;
const MAX_BODY_BYTES = 4096;

const STATUS: Record<PlacesProblem, number> = {
  [PlacesProblem.enum.loggedOut]: 401,
  [PlacesProblem.enum.invalid]: 400,
  [PlacesProblem.enum.notFound]: 404,
  [PlacesProblem.enum.notAllowed]: 403,
  [PlacesProblem.enum.tooMany]: 429,
  [PlacesProblem.enum.failed]: 500,
};

const DB_PROBLEMS: Record<string, PlacesProblem> = {
  '42501': PlacesProblem.enum.notAllowed,
  PT429: PlacesProblem.enum.tooMany,
  '23514': PlacesProblem.enum.invalid,
  '23505': PlacesProblem.enum.invalid,
};

const Feature = z.object({
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
  properties: z.object({
    osm_type: z.string(),
    osm_id: z.number(),
    name: z.string().optional(),
    street: z.string().optional(),
    housenumber: z.string().optional(),
    postcode: z.string().optional(),
    city: z.string().optional(),
    county: z.string().optional(),
    state: z.string().optional(),
    countrycode: z.string().optional(),
  }),
});
type Feature = z.infer<typeof Feature>;

const Features = z.object({ features: z.array(z.unknown()) });
const DbError = z.object({ code: z.string() });

class Rejection extends Error {
  constructor(readonly problem: PlacesProblem) {
    super(problem);
  }
}

const fail = (problem: PlacesProblem) => reply(STATUS[problem], { error: problem });

const joined = (parts: (string | undefined)[], separator: string) => parts.filter(Boolean).join(separator);

const placeOf = ({ geometry, properties }: Feature) => {
  const street = joined([properties.street, properties.housenumber], ' ');
  const town = joined([properties.postcode, properties.city], ' ');
  return Place.safeParse({
    osmId: `${properties.osm_type}${properties.osm_id}`,
    name: (properties.name ?? street).slice(0, 80),
    address: joined([street, town], ', ').slice(0, 160) || null,
    lat: geometry.coordinates[1],
    lng: geometry.coordinates[0],
    region: (properties.state ?? properties.county ?? properties.city)?.slice(0, 80) ?? null,
    countryCode: properties.countrycode?.toUpperCase(),
  }).data;
};

const photon = async (query: string, limit: number, near?: { lat: number; lng: number }) => {
  const url = new URL(PHOTON_URL);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(limit));
  if (near) {
    url.searchParams.set('lat', String(near.lat));
    url.searchParams.set('lon', String(near.lng));
  }
  const res = await fetch(url, { headers: PHOTON_HEADERS, signal: AbortSignal.timeout(PHOTON_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Place search responded ${res.status}`);
  const places = new Map<string, Place>();
  for (const raw of Features.parse(await res.json()).features) {
    const feature = Feature.safeParse(raw);
    const place = feature.success ? placeOf(feature.data) : undefined;
    if (place && !places.has(place.osmId)) places.set(place.osmId, place);
  }
  return Array.from(places.values());
};

const search = async (query: string) => ({ places: await photon(query, SEARCH_LIMIT) }) satisfies PlaceSearchReply;

const add = async (
  admin: Admin,
  userId: string,
  picked: { osmId: string; name: string; lat: number; lng: number },
  name: string,
  indoor: boolean,
) => {
  const found = await photon(picked.name, VERIFY_LIMIT, picked);
  const place = found.find((candidate) => candidate.osmId === picked.osmId);
  if (!place) throw new Rejection(PlacesProblem.enum.notFound);
  const { data, error } = await admin.rpc('shuttlekaos_add_location', {
    p_owner: userId,
    p_name: name,
    p_address: place.address,
    p_lat: place.lat,
    p_lng: place.lng,
    p_region: place.region,
    p_country: place.countryCode,
    p_osm_id: place.osmId,
    p_indoor: indoor,
  });
  if (error) {
    const db = DbError.safeParse(error);
    const problem = db.success ? DB_PROBLEMS[db.data.code] : undefined;
    throw problem ? new Rejection(problem) : error;
  }
  return { location: AddedLocation.parse(data) } satisfies PlaceAddReply;
};

const handle = withSupabase({ auth: 'user', cors: 'disabled', errors: { detailed: false } }, async (req, ctx) => {
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });
  const userId = ctx.userClaims?.id;
  if (!userId) return fail(PlacesProblem.enum.loggedOut);

  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return fail(PlacesProblem.enum.invalid);
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(PlacesProblem.enum.invalid);
  }
  const parsed = PlacesRequest.safeParse(body);
  if (!parsed.success) return fail(PlacesProblem.enum.invalid);

  try {
    const request = parsed.data;
    if (request.action === PlaceAction.enum.search) return reply(200, await search(request.query));
    return reply(200, await add(ctx.supabaseAdmin, userId, request.place, request.name, request.indoor));
  } catch (error) {
    if (error instanceof Rejection) return fail(error.problem);
    console.error('ShuttleKaos place action failed', error);
    return fail(PlacesProblem.enum.failed);
  }
});

export default withCors(handle);
