import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { queryClient } from '~/cms/queryClient';
import { ENV } from '~/env';
import { useAuth } from '~/stores/auth';
import { getSupabase } from '~/supabase/client';
import { encodeBitmap, PHOTO_EXTENSIONS, shrinkBitmap } from '~/utils/photos';

import { BOARD_LOCATIONS_KEY } from './halls';
import { callRpc, ShuttleKaosError, type MutationOptions, type QueryOptions } from './queries';
import { ShuttleKaosProblem } from './store';

const BUCKET = 'hall-photos';
const PHOTOS_KEY = 'shuttlekaos-hall-photos';
const PUBLIC_URL = `${ENV.VITE_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;
const LONG_EDGE = 1600;
const QUALITY = 0.8;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const CACHE_SECONDS = '31536000';
const STALE_MS = 600_000;

export const MAX_HALL_PHOTOS = 4;
export const HALL_PHOTO_ACCEPT = 'image/*';

const PhotoRow = z.object({
  id: z.uuid(),
  location_id: z.uuid(),
  path: z.string().nullable(),
  url: z.string().nullable(),
  credit: z.string().nullable(),
  source_url: z.string().nullable(),
  added_by: z.uuid().nullable(),
});

export type HallPhoto = {
  id: string;
  src: string;
  credit: string | null;
  sourceUrl: string | null;
  addedBy: string | null;
};
export type HallPhotos = Map<string, HallPhoto[]>;

export const hallPhotoSrc = ({ path, url }: { path: string | null; url: string | null }) =>
  path ? `${PUBLIC_URL}${path}` : (url ?? '');

const fetchPhotos = async (): Promise<HallPhotos> => {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('shuttlekaos_location_photos')
    .select('id, location_id, path, url, credit, source_url, added_by')
    .order('created_at');
  if (error) throw error;
  return Map.groupBy(z.array(PhotoRow).parse(data), (row) => row.location_id)
    .entries()
    .reduce<HallPhotos>(
      (byHall, [locationId, rows]) =>
        byHall.set(
          locationId,
          rows.map((row) => ({
            id: row.id,
            src: hallPhotoSrc(row),
            credit: row.credit,
            sourceUrl: row.source_url,
            addedBy: row.added_by,
          })),
        ),
      new Map(),
    );
};

type PhotosKey = readonly [typeof PHOTOS_KEY];

export const useHallPhotos = <T = HallPhotos>(options?: QueryOptions<HallPhotos, T, PhotosKey>) =>
  useQuery({ queryKey: [PHOTOS_KEY] as const, queryFn: fetchPhotos, staleTime: STALE_MS, ...options });

const refreshPhotos = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: [PHOTOS_KEY] }),
    queryClient.invalidateQueries({ queryKey: [BOARD_LOCATIONS_KEY] }),
  ]);

const fail = (problem: ShuttleKaosProblem, cause?: unknown) => new ShuttleKaosError(problem, {}, cause);

const resize = async (file: File) => {
  if (!file.type.startsWith('image/') || file.size > MAX_FILE_BYTES) throw fail(ShuttleKaosProblem.enum.invalid);
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await shrinkBitmap(await createImageBitmap(file), LONG_EDGE);
    const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const encoded = await encodeBitmap(bitmap, {
      width: Math.round(bitmap.width * scale),
      height: Math.round(bitmap.height * scale),
      quality: QUALITY,
    });
    if (!encoded) throw fail(ShuttleKaosProblem.enum.invalid);
    return encoded;
  } catch (error) {
    throw error instanceof ShuttleKaosError ? error : fail(ShuttleKaosProblem.enum.invalid, error);
  } finally {
    bitmap?.close();
  }
};

type AddVariables = { locationId: string; file: File };

const addPhoto = async ({ locationId, file }: AddVariables) => {
  const userId = useAuth.getState().session?.user.id;
  if (!userId) throw fail(ShuttleKaosProblem.enum.loggedOut);
  const { blob, type } = await resize(file);
  const path = `${userId}/${crypto.randomUUID()}.${PHOTO_EXTENSIONS[type]}`;
  const supabase = await getSupabase();
  const bucket = supabase.storage.from(BUCKET);
  const upload = await bucket.upload(path, blob, { contentType: type, cacheControl: CACHE_SECONDS });
  if (upload.error) throw fail(ShuttleKaosProblem.enum.failed, upload.error);
  try {
    await callRpc('add_shuttlekaos_location_photo', { p_location: locationId, p_path: path });
  } catch (error) {
    await bucket.remove([path]);
    throw error;
  }
};

const removePhoto = async (photoId: string) => {
  const path = z
    .string()
    .nullable()
    .parse(await callRpc('remove_shuttlekaos_location_photo', { p_id: photoId }));
  if (!path) return;
  const supabase = await getSupabase();
  await supabase.storage.from(BUCKET).remove([path]);
};

export const useAddHallPhoto = (options?: MutationOptions<void, AddVariables>) =>
  useMutation({ mutationFn: addPhoto, onSettled: refreshPhotos, ...options });

export const useRemoveHallPhoto = (options?: MutationOptions<void, string>) =>
  useMutation({ mutationFn: removePhoto, onSettled: refreshPhotos, ...options });
