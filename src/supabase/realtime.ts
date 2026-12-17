import type { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { useCallback, useSyncExternalStore } from 'react';

import { getSupabase } from './client';

const CLOSE_DELAY_MS = 1000;

type Watch = {
  subscribed: boolean;
  listeners: Set<() => void>;
  stop: () => void;
  closing?: ReturnType<typeof setTimeout>;
};

export type TopicWatcher = {
  watch: (key: string, listener: () => void) => () => void;
  isSubscribed: (key: string) => boolean;
};

// Not the enum value: importing it puts all of realtime-js in the entry bundle.
const isJoined = (status: `${REALTIME_SUBSCRIBE_STATES}`) => status === 'SUBSCRIBED';

export const createTopicWatcher = (
  topicOf: (key: string) => string,
  event: string,
  onNudge: (key: string, payload: unknown) => void,
): TopicWatcher => {
  const watches = new Map<string, Watch>();

  const open = (key: string) => {
    let stopped = false;
    const watch: Watch = { subscribed: false, listeners: new Set(), stop: () => (stopped = true) };
    void getSupabase().then((supabase) => {
      if (stopped) return;
      const channel = supabase
        .channel(topicOf(key))
        .on('broadcast', { event }, ({ payload }) => onNudge(key, payload))
        .subscribe((status) => {
          watch.subscribed = isJoined(status);
          for (const listener of watch.listeners) listener();
        });
      watch.stop = () => void supabase.removeChannel(channel);
    });
    return watch;
  };

  // Closing a little later lets a quick remount, such as React's strict mode, reuse the channel.
  const watch = (key: string, listener: () => void) => {
    if (!key) return () => undefined;
    const current = watches.get(key) ?? open(key);
    watches.set(key, current);
    clearTimeout(current.closing);
    current.listeners.add(listener);
    return () => {
      current.listeners.delete(listener);
      if (current.listeners.size > 0) return;
      current.closing = setTimeout(() => {
        current.stop();
        watches.delete(key);
      }, CLOSE_DELAY_MS);
    };
  };

  return { watch, isSubscribed: (key) => watches.get(key)?.subscribed ?? false };
};

export const useTopicWatch = (watcher: TopicWatcher, key: string) => {
  const subscribe = useCallback((listener: () => void) => watcher.watch(key, listener), [watcher, key]);
  const isSubscribed = useCallback(() => watcher.isSubscribed(key), [watcher, key]);
  return useSyncExternalStore(subscribe, isSubscribed);
};
