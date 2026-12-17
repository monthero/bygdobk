import { Trans, useLingui } from '@lingui/react/macro';
import { Button, type ButtonProps } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import type { FC } from 'react';

import { useSessionUserId } from '~/components/auth/hooks';
import { ArrowCounterClockwise, Plus } from '~/components/ui';
import { useUi } from '~/stores/ui';

import { useSetupPrefs, type PrefsState } from './setupPrefs';

const selectOpenLogin = (s: ReturnType<typeof useUi.getState>) => s.openLogin;
const selectHasLineup = (s: PrefsState) => s.lineup !== null;

type Props = Pick<ButtonProps, 'size' | 'radius' | 'fullWidth' | 'className' | 'variant'> & { iconOnly?: boolean };

export const NewSessionButton: FC<Props> = ({ iconOnly, ...props }) => {
  const { t } = useLingui();
  const userId = useSessionUserId();
  const openLogin = useUi(selectOpenLogin);
  const label = t`New session`;
  const shared = { ...props, leftSection: iconOnly ? undefined : <Plus />, 'aria-label': iconOnly ? label : undefined };
  const content = iconOnly ? <Plus /> : label;
  return userId ? (
    <Button {...shared} renderRoot={(root) => <Link {...root} to="/shuttlekaos/ny" />}>
      {content}
    </Button>
  ) : (
    <Button {...shared} onClick={openLogin}>
      {content}
    </Button>
  );
};

export const LastSetupButton: FC<Pick<ButtonProps, 'size' | 'radius' | 'variant' | 'className'>> = (props) => {
  const userId = useSessionUserId();
  const hasLastSetup = useSetupPrefs(selectHasLineup);
  if (!userId || !hasLastSetup) return null;
  return (
    <Button
      {...props}
      leftSection={<ArrowCounterClockwise />}
      renderRoot={(root) => <Link {...root} to="/shuttlekaos/ny" search={{ siste: true }} />}
    >
      <Trans>Use last setup</Trans>
    </Button>
  );
};
