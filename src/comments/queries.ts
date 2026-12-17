import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useMutation, useQuery, type UseMutationOptions, type UseQueryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { queryClient } from '~/cms/queryClient';
import { useSessionUserId } from '~/components/auth/hooks';
import { getSupabase } from '~/supabase/client';

export const COMMENT_MAX = 1000;

const COMMENTS_KEY = 'comments';

export const commentAnchor = (id: string) => `comment-${id}`;

const Comment = z.object({
  id: z.uuid(),
  profileId: z.uuid(),
  name: z.string(),
  avatarUrl: z.url().nullable().catch(null),
  replyTo: z.uuid().nullable(),
  body: z.string(),
  createdAt: z.string(),
  editedAt: z.string().nullable(),
  likes: z.int().nonnegative(),
  liked: z.boolean(),
  mine: z.boolean(),
  canDelete: z.boolean(),
});
export type Comment = z.infer<typeof Comment>;

const Thread = z.object({ likes: z.int().nonnegative(), liked: z.boolean(), comments: z.array(Comment) });
export type Thread = z.infer<typeof Thread>;

const CommentProblem = z.enum(['offline', 'notAllowed', 'invalid', 'gone', 'tooMany', 'failed']);
type CommentProblem = z.infer<typeof CommentProblem>;

const MESSAGES: Record<CommentProblem, MessageDescriptor> = {
  [CommentProblem.enum.offline]: msg`Can't reach the server. Check your connection.`,
  [CommentProblem.enum.notAllowed]: msg`Log in to do that.`,
  [CommentProblem.enum.invalid]: msg`Write something first, up to 1000 characters.`,
  [CommentProblem.enum.gone]: msg`That comment is gone. Someone may have deleted it.`,
  [CommentProblem.enum.tooMany]: msg`That's a lot of comments! Wait a minute and try again.`,
  [CommentProblem.enum.failed]: msg`Couldn't save. Try again.`,
};

const PROBLEMS: Record<string, CommentProblem> = {
  '': CommentProblem.enum.offline,
  '42501': CommentProblem.enum.notAllowed,
  '22023': CommentProblem.enum.invalid,
  P0002: CommentProblem.enum.gone,
  PT429: CommentProblem.enum.tooMany,
};

class CommentError extends Error {
  readonly problem: CommentProblem;

  constructor(problem: CommentProblem, cause?: unknown) {
    super(problem, { cause });
    this.problem = problem;
  }
}

export const commentErrorMessage = (error: unknown) =>
  MESSAGES[error instanceof CommentError ? error.problem : CommentProblem.enum.failed];

const callRpc = async (name: string, args: Record<string, unknown>) => {
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new CommentError(PROBLEMS[error.code] ?? CommentProblem.enum.failed, error);
  return data;
};

type ThreadKey = readonly [typeof COMMENTS_KEY, string, string | undefined];
type ThreadOptions<T> = Omit<UseQueryOptions<Thread, Error, T, ThreadKey>, 'queryKey' | 'queryFn'>;
type MutationOptions<TVariables> = Omit<UseMutationOptions<void, Error, TVariables>, 'mutationFn'>;
type Snapshot = [readonly unknown[], Thread | undefined][];
type LikeOptions<TVariables> = Omit<UseMutationOptions<void, Error, TVariables, Snapshot>, 'mutationFn' | 'onMutate'>;

export type NewComment = { targetId: string; body: string; replyTo: string | null };
export type CommentEdit = { id: string; body: string };
export type CommentLike = { targetId: string; id: string; liked: boolean };
export type PostLike = { targetId: string; liked: boolean };

const threadKey = (targetId: string, userId: string | undefined) => [COMMENTS_KEY, targetId, userId] as const;

const invalidate = () => queryClient.invalidateQueries({ queryKey: [COMMENTS_KEY] });

const patchThread = (targetId: string, update: (thread: Thread) => Thread) => {
  const snapshot = queryClient.getQueriesData<Thread>({ queryKey: [COMMENTS_KEY, targetId] });
  queryClient.setQueriesData<Thread>({ queryKey: [COMMENTS_KEY, targetId] }, (thread) =>
    thread ? update(thread) : thread,
  );
  return snapshot;
};

const restore = (snapshot: Snapshot | undefined) => {
  for (const [key, thread] of snapshot ?? []) queryClient.setQueryData(key, thread);
};

const toggle = <T extends { likes: number; liked: boolean }>(item: T, liked: boolean): T =>
  item.liked === liked ? item : { ...item, liked, likes: item.likes + (liked ? 1 : -1) };

export const useThread = <T = Thread>(targetId: string, options?: ThreadOptions<T>) => {
  const userId = useSessionUserId();
  return useQuery({
    queryKey: threadKey(targetId, userId),
    queryFn: async () => Thread.parse(await callRpc('comments', { p_target: targetId })),
    ...options,
  });
};

export const useAddComment = (options?: MutationOptions<NewComment>) =>
  useMutation({
    mutationFn: async ({ targetId, body, replyTo }: NewComment) => {
      await callRpc('add_comment', { p_target: targetId, p_body: body, p_reply_to: replyTo });
    },
    onSettled: invalidate,
    ...options,
  });

export const useEditComment = (options?: MutationOptions<CommentEdit>) =>
  useMutation({
    mutationFn: async ({ id, body }: CommentEdit) => {
      await callRpc('edit_comment', { p_id: id, p_body: body });
    },
    onSettled: invalidate,
    ...options,
  });

export const useDeleteComment = (options?: MutationOptions<string>) =>
  useMutation({
    mutationFn: async (id: string) => {
      await callRpc('delete_comment', { p_id: id });
    },
    onSettled: invalidate,
    ...options,
  });

export const useLikeComment = (options?: LikeOptions<CommentLike>) =>
  useMutation({
    mutationFn: async ({ id, liked }: CommentLike) => {
      await callRpc('like_comment', { p_id: id, p_liked: liked });
    },
    onMutate: ({ targetId, id, liked }) =>
      patchThread(targetId, (thread) => ({
        ...thread,
        comments: thread.comments.map((c) => (c.id === id ? toggle(c, liked) : c)),
      })),
    onError: (_error, _variables, snapshot) => restore(snapshot),
    onSettled: invalidate,
    ...options,
  });

export const useLikePost = (options?: LikeOptions<PostLike>) =>
  useMutation({
    mutationFn: async ({ targetId, liked }: PostLike) => {
      await callRpc('like_post', { p_target: targetId, p_liked: liked });
    },
    onMutate: ({ targetId, liked }) => patchThread(targetId, (thread) => toggle(thread, liked)),
    onError: (_error, _variables, snapshot) => restore(snapshot),
    onSettled: invalidate,
    ...options,
  });
