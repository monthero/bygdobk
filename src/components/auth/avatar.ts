import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { clamp } from '@mantine/hooks';
import { useMutation, type UseMutationOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { queryClient } from '~/cms/queryClient';
import { useAuth, type User } from '~/stores/auth';
import { getSupabase, type Supabase } from '~/supabase/client';
import { encodeBitmap, PHOTO_EXTENSIONS, shrinkBitmap } from '~/utils/photos';

import { profileKey } from './hooks';

const BUCKET = 'avatars';
const SIZE = 256;
const QUALITY = 0.85;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const CACHE_SECONDS = '31536000';

export const AVATAR_ACCEPT = 'image/*';
export const AVATAR_IMAGE_PROPS = { referrerPolicy: 'no-referrer' } as const;

export type CropArea = { x: number; y: number; width: number; height: number };

const AvatarProblem = z.enum(['notImage', 'tooLarge', 'unreadable', 'saveFailed', 'removeFailed']);
type AvatarProblem = z.infer<typeof AvatarProblem>;

const MESSAGES: Record<AvatarProblem, MessageDescriptor> = {
  [AvatarProblem.enum.notImage]: msg`That's not a photo. Pick an image file.`,
  [AvatarProblem.enum.tooLarge]: msg`That photo is over 15 MB. Pick a smaller one.`,
  [AvatarProblem.enum.unreadable]: msg`We couldn't open that photo. Try another one.`,
  [AvatarProblem.enum.saveFailed]: msg`Couldn't save your photo. Try again.`,
  [AvatarProblem.enum.removeFailed]: msg`Couldn't remove your photo. Try again.`,
};

class AvatarError extends Error {
  readonly problem: AvatarProblem;

  constructor(problem: AvatarProblem) {
    super(problem);
    this.problem = problem;
  }
}

export const avatarErrorMessage = (error: unknown) =>
  MESSAGES[error instanceof AvatarError ? error.problem : AvatarProblem.enum.saveFailed];

const fileProblem = (file: File) => {
  if (!file.type.startsWith('image/')) return AvatarProblem.enum.notImage;
  if (file.size > MAX_FILE_BYTES) return AvatarProblem.enum.tooLarge;
  return undefined;
};

export const avatarFileError = (file: File) => {
  const problem = fileProblem(file);
  return problem && MESSAGES[problem];
};

export const UNREADABLE_PHOTO = MESSAGES[AvatarProblem.enum.unreadable];

const readCrop = async (file: File, area: CropArea) => {
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file);
    const x = clamp(area.x, 0, bitmap.width - 1);
    const y = clamp(area.y, 0, bitmap.height - 1);
    const width = clamp(area.width, 1, bitmap.width - x);
    const height = clamp(area.height, 1, bitmap.height - y);
    return await shrinkBitmap(await createImageBitmap(bitmap, x, y, width, height), SIZE);
  } catch {
    throw new AvatarError(AvatarProblem.enum.unreadable);
  } finally {
    bitmap?.close();
  }
};

const cropImage = async (file: File, area: CropArea) => {
  const crop = await readCrop(file, area);
  const encoded = await encodeBitmap(crop, { width: SIZE, height: SIZE, quality: QUALITY });
  crop.close();
  if (!encoded) throw new AvatarError(AvatarProblem.enum.unreadable);
  return encoded;
};

type Bucket = ReturnType<Supabase['storage']['from']>;

const ownPath = (bucket: Bucket, url: string | null | undefined, userId: string) => {
  const prefix = bucket.getPublicUrl(`${userId}/`).data.publicUrl;
  return url?.startsWith(prefix) ? `${userId}/${url.slice(prefix.length)}` : undefined;
};

const removeFile = async (bucket: Bucket, path: string | undefined) => {
  if (path) await bucket.remove([path]);
};

const currentUser = () => {
  const userId = useAuth.getState().session?.user.id;
  if (!userId) throw new AvatarError(AvatarProblem.enum.saveFailed);
  return { userId, avatarUrl: queryClient.getQueryData<User>(profileKey(userId))?.avatarUrl };
};

const patchAvatar = (userId: string, avatarUrl: string | null) =>
  queryClient.setQueryData<User>(profileKey(userId), (old) => old && { ...old, avatarUrl });

type ChangeAvatar = { file: File; area: CropArea };

const changeAvatar = async ({ file, area }: ChangeAvatar) => {
  const problem = fileProblem(file);
  if (problem) throw new AvatarError(problem);
  const { userId, avatarUrl: previous } = currentUser();
  const { blob, type } = await cropImage(file, area);
  const path = `${userId}/${crypto.randomUUID()}.${PHOTO_EXTENSIONS[type]}`;
  const supabase = await getSupabase();
  const bucket = supabase.storage.from(BUCKET);
  const upload = await bucket.upload(path, blob, { contentType: type, cacheControl: CACHE_SECONDS });
  if (upload.error) throw new AvatarError(AvatarProblem.enum.saveFailed);
  const avatarUrl = bucket.getPublicUrl(path).data.publicUrl;
  const { error } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', userId);
  if (error) {
    await removeFile(bucket, path);
    throw new AvatarError(AvatarProblem.enum.saveFailed);
  }
  patchAvatar(userId, avatarUrl);
  await removeFile(bucket, ownPath(bucket, previous, userId));
};

const removeAvatar = async () => {
  const { userId, avatarUrl: previous } = currentUser();
  const supabase = await getSupabase();
  const bucket = supabase.storage.from(BUCKET);
  const { data, error } = await supabase.rpc('remove_avatar');
  if (error) throw new AvatarError(AvatarProblem.enum.removeFailed);
  patchAvatar(userId, z.string().nullable().catch(null).parse(data));
  await removeFile(bucket, ownPath(bucket, previous, userId));
};

type Options<TVariables> = Omit<UseMutationOptions<void, Error, TVariables>, 'mutationFn'>;

export const useChangeAvatar = (options?: Options<ChangeAvatar>) =>
  useMutation({ mutationFn: changeAvatar, ...options });

export const useRemoveAvatar = (options?: Options<void>) => useMutation({ mutationFn: removeAvatar, ...options });

export const loadAvatarCropper = () => import('./AvatarCropper');
