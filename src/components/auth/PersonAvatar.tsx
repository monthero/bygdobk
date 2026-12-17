import { Avatar, type AvatarProps, type MantineSize } from '@mantine/core';
import type { FC } from 'react';

import { AVATAR_IMAGE_PROPS } from './avatar';

type Props = Omit<AvatarProps, 'src' | 'name' | 'size'> & {
  name: string;
  avatarUrl: string | null | undefined;
  size?: MantineSize | number;
};

export const PersonAvatar: FC<Props> = ({ name, avatarUrl, size = 'md', ...rest }) => (
  <Avatar src={avatarUrl} name={name} color="initials" size={size} imageProps={AVATAR_IMAGE_PROPS} {...rest} />
);
