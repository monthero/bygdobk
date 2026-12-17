import { skipToken, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { useSessionUserId } from '~/components/auth/hooks';

import { callRpc, Count, MatchResult, type QueryOptions } from './queries';

export const RANKINGS_KEY = 'shuttlekaos-rankings';
export const MIN_RANKED_MATCHES = 5;

export const RankingScope = z.enum(['region', 'country', 'continent', 'world', 'friends']);
export type RankingScope = z.infer<typeof RankingScope>;

export const Continent = z.enum(['AF', 'AN', 'AS', 'EU', 'NA', 'OC', 'SA']);
export type Continent = z.infer<typeof Continent>;

const RankingRow = z.object({
  rank: Count,
  profileId: z.uuid(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
  rating: Count,
  matches: Count,
  won: Count,
  form: z.array(MatchResult),
  isMe: z.boolean(),
  isFriend: z.boolean(),
});
export type RankingRow = z.infer<typeof RankingRow>;

const Rankings = z.object({
  year: Count,
  total: Count,
  me: RankingRow.nullable(),
  rows: z.array(RankingRow),
});
export type Rankings = z.infer<typeof Rankings>;

const RankingRegion = z.object({ key: z.string(), region: z.string(), countryCode: z.string() });
export type RankingRegion = z.infer<typeof RankingRegion>;

const RankingScopes = z.object({
  year: Count,
  years: z.array(Count),
  regions: z.array(RankingRegion),
  countries: z.array(z.string()),
  continents: z.array(Continent),
  world: z.boolean(),
  friends: z.boolean(),
  myRegion: z.string().nullable(),
});
export type RankingScopes = z.infer<typeof RankingScopes>;

export type RankingPick = { scope: RankingScope; key: string | null; year: number | null };

type ScopesKey = readonly [typeof RANKINGS_KEY, string | undefined, 'scopes', number | null];
type RankingsKey = readonly [
  typeof RANKINGS_KEY,
  string | undefined,
  'list',
  RankingScope,
  string | null,
  number | null,
];

const fetchScopes = async (year: number | null) =>
  RankingScopes.parse(await callRpc('shuttlekaos_ranking_scopes', { p_year: year }));

const fetchRankings = async ({ scope, key, year }: RankingPick) =>
  Rankings.parse(await callRpc('shuttlekaos_rankings', { p_scope: scope, p_key: key, p_year: year }));

export const useRankingScopes = <T = RankingScopes>(
  year: number | null,
  options?: QueryOptions<RankingScopes, T, ScopesKey>,
) => {
  const userId = useSessionUserId();
  return useQuery({
    queryKey: [RANKINGS_KEY, userId, 'scopes', year] as const,
    queryFn: userId ? () => fetchScopes(year) : skipToken,
    ...options,
  });
};

export const useRankings = <T = Rankings>(
  pick: RankingPick | null,
  options?: QueryOptions<Rankings, T, RankingsKey>,
) => {
  const userId = useSessionUserId();
  return useQuery({
    queryKey: [
      RANKINGS_KEY,
      userId,
      'list',
      pick?.scope ?? RankingScope.enum.world,
      pick?.key ?? null,
      pick?.year ?? null,
    ] as const,
    queryFn: userId && pick ? () => fetchRankings(pick) : skipToken,
    ...options,
  });
};
