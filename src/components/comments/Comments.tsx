import { Trans, useLingui } from '@lingui/react/macro';
import { Alert, Button, CloseButton, Group, Loader, Text, Textarea, Title } from '@mantine/core';
import { useRouterState, type RouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type FC, type ReactNode, type RefObject } from 'react';

import {
  COMMENT_MAX,
  commentAnchor,
  commentErrorMessage,
  useAddComment,
  useLikeComment,
  useLikePost,
  useThread,
  type Comment,
} from '~/comments/queries';
import { useSessionUserId } from '~/components/auth/hooks';
import { ArrowCounterClockwise, ArrowUUpLeft, ChatCircle, PaperPlaneTilt, SignIn, Warning } from '~/components/ui';
import { notifyFailed } from '~/pages/board/format';
import { useUi } from '~/stores/ui';

import { CommentItem } from './CommentItem';
import { LikeButton } from './LikeButton';

import classes from './Comments.module.css';

const DRAFT_PREFIX = /^drafts\./;
const COUNTER_FROM = 800;
const FLASH_MS = 1600;
const EMPTY_COMMENTS: Comment[] = [];
const ANCHOR_PREFIX = commentAnchor('');

const selectHash = (s: RouterState) => s.location.hash;

const showComment = (id: string) => {
  const target = document.getElementById(commentAnchor(id));
  target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target?.focus({ preventScroll: true });
};

type ComposerProps = {
  targetId: string;
  replyTo: Comment | null;
  onCancelReply: () => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
};

const Composer: FC<ComposerProps> = ({ targetId, replyTo, onCancelReply, inputRef }) => {
  const { t, i18n } = useLingui();
  const [body, setBody] = useState('');
  const add = useAddComment();
  const text = body.trim();
  const replyName = replyTo?.name;

  return (
    <form
      className={classes.composer}
      onSubmit={(event) => {
        event.preventDefault();
        if (!text) return;
        add.mutate(
          { targetId, body: text, replyTo: replyTo?.id ?? null },
          {
            onSuccess: () => {
              setBody('');
              onCancelReply();
            },
          },
        );
      }}
    >
      {replyTo && (
        <div className={classes.composer__reply}>
          <div className={classes.composer__replyText}>
            <Text size="xs" fw={700} className={classes.quote__name}>
              <ArrowUUpLeft aria-hidden />
              <Trans>Replying to {replyName}</Trans>
            </Text>
            <Text size="sm" lineClamp={1} c="dimmed">
              {replyTo.body}
            </Text>
          </div>
          <CloseButton size="sm" aria-label={t`Cancel reply`} onClick={onCancelReply} />
        </div>
      )}
      <Textarea
        ref={inputRef}
        autosize
        minRows={2}
        maxRows={10}
        maxLength={COMMENT_MAX}
        placeholder={replyTo ? t`Write a reply` : t`Write a comment`}
        aria-label={replyTo ? t`Your reply` : t`Your comment`}
        value={body}
        onChange={(event) => {
          add.reset();
          setBody(event.currentTarget.value);
        }}
        error={add.isError && i18n._(commentErrorMessage(add.error))}
      />
      <Group justify="space-between" gap="xs">
        <Text size="xs" c="dimmed">
          {body.length >= COUNTER_FROM && `${body.length}/${COMMENT_MAX}`}
        </Text>
        <Button type="submit" leftSection={<PaperPlaneTilt />} loading={add.isPending} disabled={!text}>
          {replyTo ? <Trans>Post reply</Trans> : <Trans>Post comment</Trans>}
        </Button>
      </Group>
    </form>
  );
};

const LoginPrompt: FC = () => {
  const openLogin = useUi((s) => s.openLogin);
  return (
    <div className={classes.login}>
      <Text size="sm">
        <Trans>Log in to comment, reply or like.</Trans>
      </Text>
      <Button variant="default" leftSection={<SignIn />} onClick={openLogin}>
        <Trans>Log in</Trans>
      </Button>
    </div>
  );
};

export const Comments: FC<{ targetId: string }> = ({ targetId: rawId }) => {
  const { i18n } = useLingui();
  const targetId = rawId.replace(DRAFT_PREFIX, '');
  const userId = useSessionUserId();
  const openLogin = useUi((s) => s.openLogin);
  const thread = useThread(targetId);
  const likePost = useLikePost();
  const likeComment = useLikeComment();
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const comments = thread.data?.comments ?? EMPTY_COMMENTS;
  const byId = useMemo(() => new Map(comments.map((c) => [c.id, c])), [comments]);
  const count = comments.length;
  const hash = useRouterState({ select: selectHash });
  const linkedId = hash.startsWith(ANCHOR_PREFIX) ? hash.slice(ANCHOR_PREFIX.length) : '';
  const linked = byId.has(linkedId) ? linkedId : null;

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flash]);

  const onError = useCallback((error: Error) => notifyFailed(i18n._(commentErrorMessage(error))), [i18n]);

  const onLike = useCallback(
    (comment: Comment) => {
      if (!userId) openLogin();
      else likeComment.mutate({ targetId, id: comment.id, liked: !comment.liked }, { onError });
    },
    [userId, openLogin, likeComment, targetId, onError],
  );

  const onReply = useCallback(
    (comment: Comment) => {
      if (!userId) {
        openLogin();
        return;
      }
      setReplyTo(comment);
      inputRef.current?.focus();
    },
    [userId, openLogin],
  );

  const onJump = useCallback((id: string) => {
    showComment(id);
    setFlash(id);
  }, []);

  useEffect(() => {
    if (linked) showComment(linked);
  }, [linked]);

  const togglePost = () => {
    if (!userId) openLogin();
    else if (thread.data) likePost.mutate({ targetId, liked: !thread.data.liked }, { onError });
  };

  let list: ReactNode;
  if (thread.isPending) list = <Loader size="sm" className={classes.loader} />;
  else if (thread.isError) {
    list = (
      <Alert color="red" variant="light" icon={<Warning />} title={<Trans>Couldn't load the comments.</Trans>}>
        <Button
          size="xs"
          variant="default"
          leftSection={<ArrowCounterClockwise />}
          loading={thread.isFetching}
          onClick={() => void thread.refetch()}
        >
          <Trans>Try again</Trans>
        </Button>
      </Alert>
    );
  } else if (count === 0) {
    list = (
      <div className={classes.empty}>
        <ChatCircle aria-hidden className={classes.empty__icon} />
        <Text size="sm" c="dimmed">
          <Trans>No comments yet.</Trans>
        </Text>
      </div>
    );
  } else {
    list = (
      <ol className={classes.list}>
        {comments.map((comment) => (
          <CommentItem
            key={comment.id}
            comment={comment}
            quoted={comment.replyTo ? byId.get(comment.replyTo) : undefined}
            flash={flash === comment.id || linked === comment.id}
            onLike={onLike}
            onReply={onReply}
            onJump={onJump}
          />
        ))}
      </ol>
    );
  }

  return (
    <section aria-labelledby="comments" className={classes.comments}>
      <div className={classes.header}>
        <Title order={2} id="comments" className={classes.title}>
          <Trans>Comments</Trans>
          {count > 0 && <span className={classes.title__count}>{count}</span>}
        </Title>
        {thread.data && (
          <LikeButton likes={thread.data.likes} liked={thread.data.liked} size="sm" onToggle={togglePost} />
        )}
      </div>
      {list}
      {userId ? (
        <Composer targetId={targetId} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} inputRef={inputRef} />
      ) : (
        <LoginPrompt />
      )}
    </section>
  );
};
