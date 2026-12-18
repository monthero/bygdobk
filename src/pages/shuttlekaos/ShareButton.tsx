import { ActionIcon, Tooltip } from '@mantine/core';
import type { FC } from 'react';

import { ShareNetwork } from '~/components/ui';

import { useShareSession } from './useShareSession';

export const ShareButton: FC<{ code: string; title: string; finished: boolean }> = ({ code, title, finished }) => {
  const { share, label } = useShareSession(finished);
  return (
    <Tooltip label={label}>
      <ActionIcon
        variant="default"
        radius="xl"
        size={44}
        visibleFrom="sm"
        aria-label={label}
        onClick={() => share(code, title)}
      >
        <ShareNetwork />
      </ActionIcon>
    </Tooltip>
  );
};
