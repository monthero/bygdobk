import { useRef } from 'react';

import { queryClient } from '~/cms/queryClient';
import type { MutationOptions } from '~/shuttlekaos/queries';
import { SETTINGS_KEY, type ShuttleKaosSettings } from '~/shuttlekaos/social';

import { useSessionUserId } from '../hooks';

const SAVE_KEY = ['shuttlekaos-settings-save'] as const;

export const useOptimisticSetting = <T>(
  patch: (value: T) => Partial<ShuttleKaosSettings>,
): MutationOptions<void, T> => {
  const userId = useSessionUserId();
  const previous = useRef<ShuttleKaosSettings>(undefined);
  const key = [SETTINGS_KEY, userId] as const;
  return {
    mutationKey: SAVE_KEY,
    onMutate: async (value) => {
      await queryClient.cancelQueries({ queryKey: key });
      previous.current = queryClient.getQueryData<ShuttleKaosSettings>(key);
      queryClient.setQueryData<ShuttleKaosSettings>(key, (old) => old && { ...old, ...patch(value) });
    },
    onError: () => {
      queryClient.setQueryData(key, previous.current);
    },
    onSettled: async () => {
      // A refetch while another save is in flight would bring back the old value.
      if (queryClient.isMutating({ mutationKey: SAVE_KEY }) === 1) {
        await queryClient.invalidateQueries({ queryKey: [SETTINGS_KEY] });
      }
    },
  };
};
