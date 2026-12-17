import { skipToken, useMutation, useQuery, type UseMutationOptions, type UseQueryOptions } from '@tanstack/react-query';

import { queryClient } from '~/cms/queryClient';
import { useSessionUserId } from '~/components/auth/hooks';
import { getSupabase } from '~/supabase/client';
import { createTopicWatcher, useTopicWatch } from '~/supabase/realtime';

import { Notifications } from './model';

export const NOTIFICATIONS_KEY = 'notifications';
const UNSUBSCRIBED_POLL_MS = 60_000;
const NUDGE_EVENT = 'changed';

type NotificationsKey = readonly [typeof NOTIFICATIONS_KEY, string | undefined];
type NotificationsOptions<T> = Omit<UseQueryOptions<Notifications, Error, T, NotificationsKey>, 'queryKey' | 'queryFn'>;
type ReadOptions = Omit<UseMutationOptions<void, Error, string[] | null>, 'mutationFn'>;
type MutedSnapshot = [readonly unknown[], Notifications | undefined][];
type MutedOptions = Omit<UseMutationOptions<void, Error, string[], MutedSnapshot>, 'mutationFn' | 'onMutate'>;

const userTopic = (userId: string) => `user:${userId}`;

const fetchNotifications = async () => {
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc('my_notifications');
  if (error) throw error;
  return Notifications.parse(data);
};

const readNotifications = async (ids: string[] | null) => {
  const supabase = await getSupabase();
  const { error } = await supabase.rpc('read_notifications', { p_ids: ids });
  if (error) throw error;
};

const setMuted = async (muted: string[]) => {
  const supabase = await getSupabase();
  const { error } = await supabase.rpc('set_muted_notifications', { p_muted: muted });
  if (error) throw error;
};

const refreshNotifications = () => queryClient.invalidateQueries({ queryKey: [NOTIFICATIONS_KEY] });

const nudgeListeners = new Set<() => void>();

export const onUserNudge = (listener: () => void) => {
  nudgeListeners.add(listener);
};

const handleNudge = () => {
  void refreshNotifications();
  for (const listener of nudgeListeners) listener();
};

const userWatcher = createTopicWatcher(userTopic, NUDGE_EVENT, handleNudge);

const selectUnread = (notifications: Notifications) => notifications.unread;

export const useNotifications = <T = Notifications>(options?: NotificationsOptions<T>) => {
  const userId = useSessionUserId();
  const subscribed = useTopicWatch(userWatcher, userId ?? '');
  return useQuery({
    queryKey: [NOTIFICATIONS_KEY, userId] as const,
    queryFn: userId ? fetchNotifications : skipToken,
    refetchInterval: subscribed ? false : UNSUBSCRIBED_POLL_MS,
    ...options,
  });
};

export const useUnreadCount = () => useNotifications({ select: selectUnread }).data ?? 0;

export const useReadNotifications = (options?: ReadOptions) =>
  useMutation({ mutationFn: readNotifications, onSettled: refreshNotifications, ...options });

const SAVE_MUTED_KEY = ['notifications-muted-save'] as const;

export const useSetMuted = (options?: MutedOptions) =>
  useMutation({
    mutationKey: SAVE_MUTED_KEY,
    mutationFn: setMuted,
    onMutate: async (muted) => {
      await queryClient.cancelQueries({ queryKey: [NOTIFICATIONS_KEY] });
      const snapshot = queryClient.getQueriesData<Notifications>({ queryKey: [NOTIFICATIONS_KEY] });
      queryClient.setQueriesData<Notifications>({ queryKey: [NOTIFICATIONS_KEY] }, (old) => old && { ...old, muted });
      return snapshot;
    },
    onError: (_error, _muted, snapshot) => {
      for (const [key, data] of snapshot ?? []) queryClient.setQueryData(key, data);
    },
    onSettled: async () => {
      // A refetch while another save is in flight would bring back the old value.
      if (queryClient.isMutating({ mutationKey: SAVE_MUTED_KEY }) === 1) await refreshNotifications();
    },
    ...options,
  });
