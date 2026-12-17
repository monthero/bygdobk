import { useMutation, useQuery, type UseMutationOptions, type UseQueryOptions } from '@tanstack/react-query';
import Fuse, { type IFuseOptions } from 'fuse.js';
import { z } from 'zod';

import { queryClient } from '~/cms/queryClient';
import { currentLocale } from '~/i18n/current';
import { intlLocale } from '~/i18n/locales';
import type { SessionLocation } from '~/shuttlekaos/model';
import { LocationStatus } from '~/shuttlekaos/places';
import { getSupabase } from '~/supabase/client';
import { foldAe } from '~/utils/search';

const LOCATIONS_KEY = 'shuttlekaos-locations';
const NEAR_KM = 0.5;
const EARTH_RADIUS_KM = 6371;
const POSITION_TIMEOUT_MS = 15_000;
const POSITION_MAX_AGE_MS = 60_000;
const STALE_MS = 3_600_000;

const LocationRow = z.object({
  id: z.uuid(),
  name: z.string(),
  address: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  sort_order: z.number(),
  status: LocationStatus,
  is_indoor: z.boolean(),
});

export type ListedLocation = SessionLocation & { status: LocationStatus; indoor: boolean };

type Searchable = Pick<SessionLocation, 'name' | 'address'>;

const toLocation = (row: z.infer<typeof LocationRow>): ListedLocation => ({
  locationId: row.id,
  name: row.name,
  address: row.address,
  lat: row.lat,
  lng: row.lng,
  status: row.status,
  indoor: row.is_indoor,
});

export const sessionLocation = ({ locationId, name, address, lat, lng }: SessionLocation): SessionLocation => ({
  locationId,
  name,
  address,
  lat,
  lng,
});

const fetchLocations = async () => {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('shuttlekaos_locations')
    .select('id, name, address, lat, lng, sort_order, status, is_indoor')
    .order('sort_order');
  if (error) throw error;
  return z
    .array(LocationRow)
    .parse(data)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'nb'))
    .map(toLocation);
};

type LocationsKey = readonly [typeof LOCATIONS_KEY];

export const useLocations = <T = ListedLocation[]>(
  options?: Omit<UseQueryOptions<ListedLocation[], Error, T, LocationsKey>, 'queryKey' | 'queryFn'>,
) => useQuery({ queryKey: [LOCATIONS_KEY] as const, queryFn: fetchLocations, staleTime: STALE_MS, ...options });

export const refreshLocations = () => queryClient.invalidateQueries({ queryKey: [LOCATIONS_KEY] });

const FUSE_OPTIONS: IFuseOptions<Searchable> = {
  keys: [
    { name: 'name', weight: 2, getFn: (location) => foldAe(location.name) },
    { name: 'address', weight: 1, getFn: (location) => foldAe(location.address ?? '') },
  ],
  threshold: 0.35,
  ignoreLocation: true,
  ignoreDiacritics: true,
  useTokenSearch: true,
  tokenMatch: 'all',
};

export const filterLocations = <T extends Searchable>(locations: T[], query: string) => {
  const text = query.trim();
  if (!text) return locations;
  return new Fuse<T>(locations, FUSE_OPTIONS).search(foldAe(text)).map((result) => result.item);
};

const COUNTRY_CODE = /^[A-Z]{2}$/;
const REGION_NAMES = new Map<string, Intl.DisplayNames>();

export const countryName = (code: string) => {
  if (!COUNTRY_CODE.test(code)) return code;
  const tag = intlLocale(currentLocale());
  let names = REGION_NAMES.get(tag);
  if (!names) {
    names = new Intl.DisplayNames(tag, { type: 'region' });
    REGION_NAMES.set(tag, names);
  }
  return names.of(code) ?? code;
};

export const areaText = ({ region, countryCode }: { region: string | null; countryCode: string | null }) =>
  [region, countryCode && countryName(countryCode)].filter(Boolean).join(', ');

export const mapsUrl = (location: Pick<SessionLocation, 'lat' | 'lng'>) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location.lat},${location.lng}`)}`;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export const distanceKm = (lat: number, lng: number, location: SessionLocation) => {
  const dLat = toRadians(location.lat - lat);
  const dLng = toRadians(location.lng - lng);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(lat)) * Math.cos(toRadians(location.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
};

const nearest = (locations: SessionLocation[], lat: number, lng: number) => {
  let best: { location: SessionLocation; km: number } | null = null;
  for (const location of locations) {
    const km = distanceKm(lat, lng, location);
    if (!best || km < best.km) best = { location, km };
  }
  return best && best.km <= NEAR_KM ? sessionLocation(best.location) : null;
};

export const currentPosition = () =>
  new Promise<GeolocationPosition>((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation is not available'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: POSITION_TIMEOUT_MS,
      maximumAge: POSITION_MAX_AGE_MS,
    });
  });

const locateNearest = async () => {
  const [position, locations] = await Promise.all([
    currentPosition(),
    queryClient.fetchQuery({ queryKey: [LOCATIONS_KEY], queryFn: fetchLocations, staleTime: STALE_MS }),
  ]);
  return nearest(locations, position.coords.latitude, position.coords.longitude);
};

export const isLocationDenied = (error: unknown) =>
  typeof GeolocationPositionError !== 'undefined' &&
  error instanceof GeolocationPositionError &&
  error.code === GeolocationPositionError.PERMISSION_DENIED;

export const useNearestLocation = (options?: Omit<UseMutationOptions<SessionLocation | null>, 'mutationFn'>) =>
  useMutation({ mutationFn: locateNearest, ...options });
