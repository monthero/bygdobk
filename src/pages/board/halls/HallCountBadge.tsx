import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Badge } from '@mantine/core';
import type { FC } from 'react';

import { useBoardLocations } from '~/shuttlekaos/halls';

import { selectReviewCount } from './review';

export const HallCountBadge: FC = () => {
  const { t } = useLingui();
  const count = useBoardLocations({ select: selectReviewCount }).data ?? 0;
  if (count === 0) return null;
  return (
    <Badge
      size="sm"
      circle
      color="blue"
      aria-label={t`${plural(count, { one: '# hall to review', other: '# halls to review' })}`}
    >
      {count}
    </Badge>
  );
};
