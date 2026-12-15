import { useMutation, type UseMutationOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { queryClient } from '~/cms/queryClient';
import { useAuth, type User } from '~/stores/auth';
import { mergeParsed, safeJSONStorage } from '~/stores/persistence';
import { getSupabase } from '~/supabase/client';

import { profileKey } from './hooks';

const STORAGE_KEY = 'bygdo-name-prompt';

export const MAX_NAME_PART = 50;

export type NameParts = { firstName: string; lastName: string };

const SavedName = z.object({ name: z.string(), firstName: z.string().nullable(), lastName: z.string().nullable() });

const saveName = async ({ firstName, lastName }: NameParts) => {
  const userId = useAuth.getState().session?.user.id;
  if (!userId) throw new Error('Log in to change your name');
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('profiles')
    .update({ first_name: firstName.trim() || null, last_name: lastName.trim() || null })
    .eq('id', userId)
    .select('name, firstName:first_name, lastName:last_name')
    .single();
  if (error) throw error;
  const saved = SavedName.parse(data);
  queryClient.setQueryData<User>(profileKey(userId), (old) => old && { ...old, ...saved });
  void queryClient.invalidateQueries();
};

export const useSaveName = (options?: Omit<UseMutationOptions<void, Error, NameParts>, 'mutationFn'>) =>
  useMutation({ mutationFn: saveName, ...options });

const PromptData = z.object({ skippedBy: z.string().nullable().catch(null) });
type PromptData = z.infer<typeof PromptData>;

interface PromptState extends PromptData {
  skip: (userId: string) => void;
}

export const useNamePrompt = create<PromptState>()(
  persist(
    (set) => ({
      skippedBy: null,
      skip: (userId) => set({ skippedBy: userId }),
    }),
    {
      name: STORAGE_KEY,
      storage: safeJSONStorage<PromptData>(),
      partialize: ({ skippedBy }): PromptData => ({ skippedBy }),
      merge: mergeParsed(PromptData, () => ({ skippedBy: null })),
    },
  ),
);

export const loadNameModal = () => import('./NameModal');
