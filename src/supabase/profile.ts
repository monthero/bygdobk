import { z } from 'zod';

import { getSupabase } from './client';

export const ProfileRef = z.object({ name: z.string(), email: z.string() }).nullable();
export type ProfileRef = z.infer<typeof ProfileRef>;

export const profileRefColumns = (alias: string, column: string) => `${alias}:profiles!${column}(name, email)`;

export const PROFILE_REF_COLUMNS = profileRefColumns('profile', 'profile_id');

export const BoardProfile = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  avatarUrl: z.url().nullable().catch(null),
});
export type BoardProfile = z.infer<typeof BoardProfile>;

export const personName = (name: string | null, profile: ProfileRef) => name ?? profile?.name ?? profile?.email ?? '–';

const FoundProfile = z.object({ id: z.uuid(), name: z.string(), email: z.string() }).nullable();

export const findProfileByEmail = async (email: string) => {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, email')
    .eq('email', email.trim().toLowerCase())
    .maybeSingle();
  if (error) throw error;
  return FoundProfile.parse(data);
};
