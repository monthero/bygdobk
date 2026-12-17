import { Trans } from '@lingui/react/macro';
import { Button, type ButtonProps } from '@mantine/core';
import type { FC } from 'react';

import { Heart, HeartFill } from '~/components/ui';

import classes from './Comments.module.css';

type Props = { likes: number; liked: boolean; size: ButtonProps['size']; onToggle: () => void };

export const LikeButton: FC<Props> = ({ likes, liked, size, onToggle }) => (
  <Button
    variant={liked ? 'light' : 'subtle'}
    color={liked ? 'red' : 'gray'}
    size={size}
    radius="xl"
    leftSection={liked ? <HeartFill /> : <Heart />}
    aria-pressed={liked}
    className={classes.like}
    onClick={onToggle}
  >
    <Trans>Like</Trans>
    {likes > 0 && <span className={classes.like__count}>{likes}</span>}
  </Button>
);
