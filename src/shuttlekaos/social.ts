import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { queryClient } from '~/cms/queryClient';
import { useSessionUserId } from '~/components/auth/hooks';
import { NoticeGroup } from '~/notifications/model';
import { onUserNudge } from '~/notifications/queries';

import { StatsVisibility } from './model';
import { callRpc, Count, MyStats, type MutationOptions, type QueryOptions } from './queries';

export const SETTINGS_KEY = 'shuttlekaos-settings';
export const FRIENDS_KEY = 'shuttlekaos-friends';
export const PROFILE_KEY = 'shuttlekaos-profile';
export const RATING_KEY = 'shuttlekaos-rating';

const Settings = z.object({
  findable: z.boolean(),
  visibility: StatsVisibility,
  muted: z.array(NoticeGroup).catch([]),
});
export type ShuttleKaosSettings = z.infer<typeof Settings>;

export const Friendship = z.enum(['self', 'friends', 'outgoing', 'incoming', 'none']);
export type Friendship = z.infer<typeof Friendship>;

const Friend = z.object({
  profileId: z.uuid(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
  at: z.string(),
});
export type Friend = z.infer<typeof Friend>;

const Friends = z.object({ friends: z.array(Friend), incoming: z.array(Friend), outgoing: z.array(Friend) });
export type Friends = z.infer<typeof Friends>;

const PlayerProfile = z.object({
  profileId: z.uuid(),
  name: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  friendship: Friendship,
  statsVisible: z.boolean(),
  stats: MyStats.nullable(),
});
export type PlayerProfile = z.infer<typeof PlayerProfile>;

const MaybeRating = z
  .object({ year: Count, rating: Count, matches: Count, won: Count, ranked: z.boolean() })
  .nullable();
export type PlayerRating = z.infer<typeof MaybeRating>;

type SettingsKey = readonly [typeof SETTINGS_KEY, string | undefined];
type FriendsKey = readonly [typeof FRIENDS_KEY, string | undefined];
type ProfileKey = readonly [typeof PROFILE_KEY, string | undefined, string];
type RatingKey = readonly [typeof RATING_KEY, string | undefined, string];
type AnswerVariables = { profileId: string; accept: boolean };

const fetchSettings = async () => Settings.parse(await callRpc('my_shuttlekaos_settings'));

const setFindable = async (findable: boolean) => {
  await callRpc('set_shuttlekaos_findable', { p_findable: findable });
};

const setVisibility = async (visibility: StatsVisibility) => {
  await callRpc('set_shuttlekaos_visibility', { p_visibility: visibility });
};

const setMuted = async (muted: NoticeGroup[]) => {
  await callRpc('set_muted_notifications', { p_muted: muted });
};

const fetchFriends = async () => Friends.parse(await callRpc('my_shuttlekaos_friends'));

const requestFriend = async (profileId: string) =>
  Friendship.parse(await callRpc('request_shuttlekaos_friend', { p_profile: profileId }));

const answerFriend = async ({ profileId, accept }: AnswerVariables) => {
  await callRpc('answer_shuttlekaos_friend', { p_profile: profileId, p_accept: accept });
};

const removeFriend = async (profileId: string) => {
  await callRpc('remove_shuttlekaos_friend', { p_profile: profileId });
};

const fetchProfile = async (profileId: string) =>
  PlayerProfile.parse(await callRpc('shuttlekaos_profile', { p_profile: profileId }));

const fetchRating = async (profileId: string) =>
  MaybeRating.parse(await callRpc('shuttlekaos_rating', { p_profile: profileId }));

const refreshSettings = () => queryClient.invalidateQueries({ queryKey: [SETTINGS_KEY] });

export const refreshFriends = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: [FRIENDS_KEY] }),
    queryClient.invalidateQueries({ queryKey: [PROFILE_KEY] }),
  ]);

onUserNudge(() => void refreshFriends());

export const useShuttleKaosSettings = <T = ShuttleKaosSettings>(
  options?: QueryOptions<ShuttleKaosSettings, T, SettingsKey>,
) => {
  const userId = useSessionUserId();
  return useQuery({
    queryKey: [SETTINGS_KEY, userId] as const,
    queryFn: userId ? fetchSettings : skipToken,
    ...options,
  });
};

export const useSetFindable = (options?: MutationOptions<void, boolean>) =>
  useMutation({ mutationFn: setFindable, onSettled: refreshSettings, ...options });

export const useSetVisibility = (options?: MutationOptions<void, StatsVisibility>) =>
  useMutation({ mutationFn: setVisibility, onSettled: refreshSettings, ...options });

export const useSetMuted = (options?: MutationOptions<void, NoticeGroup[]>) =>
  useMutation({ mutationFn: setMuted, onSettled: refreshSettings, ...options });

export const useFriends = <T = Friends>(options?: QueryOptions<Friends, T, FriendsKey>) => {
  const userId = useSessionUserId();
  return useQuery({
    queryKey: [FRIENDS_KEY, userId] as const,
    queryFn: userId ? fetchFriends : skipToken,
    ...options,
  });
};

export const useRequestFriend = (options?: MutationOptions<Friendship, string>) =>
  useMutation({ mutationFn: requestFriend, onSettled: refreshFriends, ...options });

export const useAnswerFriend = (options?: MutationOptions<void, AnswerVariables>) =>
  useMutation({ mutationFn: answerFriend, onSettled: refreshFriends, ...options });

export const useRemoveFriend = (options?: MutationOptions<void, string>) =>
  useMutation({ mutationFn: removeFriend, onSettled: refreshFriends, ...options });

export const usePlayerProfile = <T = PlayerProfile>(
  profileId: string,
  options?: QueryOptions<PlayerProfile, T, ProfileKey>,
) => {
  const userId = useSessionUserId();
  return useQuery({
    queryKey: [PROFILE_KEY, userId, profileId] as const,
    queryFn: userId ? () => fetchProfile(profileId) : skipToken,
    ...options,
  });
};

export const usePlayerRating = <T = PlayerRating>(
  profileId: string,
  options?: QueryOptions<PlayerRating, T, RatingKey>,
) => {
  const userId = useSessionUserId();
  return useQuery({
    queryKey: [RATING_KEY, userId, profileId] as const,
    queryFn: userId ? () => fetchRating(profileId) : skipToken,
    ...options,
  });
};
