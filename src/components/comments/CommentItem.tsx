import { Trans, useLingui } from '@lingui/react/macro';
import { ActionIcon, Button, Group, Menu, Text, Textarea, UnstyledButton } from '@mantine/core';
import { memo, useEffect, useRef, useState, type FC } from 'react';

import {
  COMMENT_MAX,
  commentAnchor,
  commentErrorMessage,
  useDeleteComment,
  useEditComment,
  type Comment,
} from '~/comments/queries';
import { PersonAvatar } from '~/components/auth/PersonAvatar';
import { ArrowUUpLeft, ConfirmActions, DotsThreeVertical, PencilSimple, ResponsiveModal, Trash } from '~/components/ui';
import { CLOCK, dayjs, formatDate, SHORT_DATE, timeAgo, wallTime } from '~/utils/dates';

import { LikeButton } from './LikeButton';

import classes from './Comments.module.css';

const RECENT_DAYS = 7;
const FULL_TIME: Intl.DateTimeFormatOptions = { ...SHORT_DATE, ...CLOCK };

const When: FC<{ iso: string }> = ({ iso }) => (
  <time dateTime={iso} title={formatDate(wallTime(iso), FULL_TIME)}>
    {dayjs().diff(iso, 'day') < RECENT_DAYS ? timeAgo(iso) : formatDate(wallTime(iso), SHORT_DATE)}
  </time>
);

const Quote: FC<{ comment: Comment; onJump: (id: string) => void }> = ({ comment, onJump }) => {
  const { t } = useLingui();
  const name = comment.name;
  return (
    <UnstyledButton
      className={classes.quote}
      aria-label={t`Reply to ${name}. Show the comment.`}
      onClick={() => onJump(comment.id)}
    >
      <Text size="xs" fw={700} className={classes.quote__name}>
        <ArrowUUpLeft aria-hidden />
        {comment.name}
      </Text>
      <Text size="sm" lineClamp={2} className={classes.quote__body}>
        {comment.body}
      </Text>
    </UnstyledButton>
  );
};

const EditForm: FC<{ comment: Comment; onDone: () => void }> = ({ comment, onDone }) => {
  const { t, i18n } = useLingui();
  const [body, setBody] = useState(comment.body);
  const edit = useEditComment();
  const input = useRef<HTMLTextAreaElement>(null);
  const text = body.trim();

  useEffect(() => input.current?.focus(), []);

  return (
    <form
      className={classes.edit}
      onSubmit={(event) => {
        event.preventDefault();
        if (text) edit.mutate({ id: comment.id, body: text }, { onSuccess: onDone });
      }}
    >
      <Textarea
        autosize
        minRows={2}
        maxRows={10}
        maxLength={COMMENT_MAX}
        aria-label={t`Edit your comment`}
        value={body}
        onChange={(event) => setBody(event.currentTarget.value)}
        error={edit.isError && i18n._(commentErrorMessage(edit.error))}
        ref={input}
      />
      <Group gap="xs" justify="flex-end">
        <Button variant="default" size="xs" onClick={onDone}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="submit" size="xs" loading={edit.isPending} disabled={!text}>
          <Trans>Save</Trans>
        </Button>
      </Group>
    </form>
  );
};

const DeleteModal: FC<{ comment: Comment; opened: boolean; onClose: () => void }> = ({ comment, opened, onClose }) => {
  const { i18n } = useLingui();
  const remove = useDeleteComment();
  return (
    <ResponsiveModal opened={opened} onClose={onClose} title={<Trans>Delete this comment?</Trans>}>
      <Text size="sm" lineClamp={4} className={classes.preview}>
        {comment.body}
      </Text>
      <ConfirmActions
        confirmLabel={<Trans>Delete</Trans>}
        pending={remove.isPending}
        error={remove.isError ? i18n._(commentErrorMessage(remove.error)) : null}
        onCancel={onClose}
        onConfirm={() => remove.mutate(comment.id, { onSuccess: onClose })}
      />
    </ResponsiveModal>
  );
};

type Props = {
  comment: Comment;
  quoted: Comment | undefined;
  flash: boolean;
  onLike: (comment: Comment) => void;
  onReply: (comment: Comment) => void;
  onJump: (id: string) => void;
};

export const CommentItem = memo<Props>(({ comment, quoted, flash, onLike, onReply, onJump }) => {
  const { t } = useLingui();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const hasMenu = comment.mine || comment.canDelete;

  return (
    <li id={commentAnchor(comment.id)} className={classes.comment} data-flash={flash || undefined} tabIndex={-1}>
      <PersonAvatar name={comment.name} avatarUrl={comment.avatarUrl} size={36} />
      <div className={classes.comment__main}>
        <div className={classes.comment__head}>
          <Text fw={700} size="sm" truncate>
            {comment.name}
          </Text>
          <Text size="xs" c="dimmed" className={classes.comment__when}>
            <When iso={comment.createdAt} />
            {comment.editedAt && (
              <>
                {' · '}
                <Trans comment="Marker on a comment that was changed after posting">edited</Trans>
              </>
            )}
          </Text>
          {hasMenu && (
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  radius="xl"
                  aria-label={t`Comment options`}
                  className={classes.comment__menu}
                >
                  <DotsThreeVertical />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                {comment.mine && (
                  <Menu.Item leftSection={<PencilSimple />} onClick={() => setEditing(true)}>
                    <Trans>Edit</Trans>
                  </Menu.Item>
                )}
                {comment.canDelete && (
                  <Menu.Item color="red" leftSection={<Trash />} onClick={() => setDeleting(true)}>
                    <Trans>Delete</Trans>
                  </Menu.Item>
                )}
              </Menu.Dropdown>
            </Menu>
          )}
        </div>
        {quoted && <Quote comment={quoted} onJump={onJump} />}
        {editing ? (
          <EditForm comment={comment} onDone={() => setEditing(false)} />
        ) : (
          <Text size="sm" className={classes.comment__body}>
            {comment.body}
          </Text>
        )}
        <Group gap={4} className={classes.comment__actions}>
          <LikeButton likes={comment.likes} liked={comment.liked} size="compact-sm" onToggle={() => onLike(comment)} />
          <Button
            variant="subtle"
            color="gray"
            size="compact-sm"
            radius="xl"
            leftSection={<ArrowUUpLeft />}
            onClick={() => onReply(comment)}
          >
            <Trans>Reply</Trans>
          </Button>
        </Group>
      </div>
      {comment.canDelete && <DeleteModal comment={comment} opened={deleting} onClose={() => setDeleting(false)} />}
    </li>
  );
});
