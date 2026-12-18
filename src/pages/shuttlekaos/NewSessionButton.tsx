import { Trans, useLingui } from '@lingui/react/macro';
import { Button, Menu, type ButtonProps } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import type { FC } from 'react';

import { useSessionUserId } from '~/components/auth/hooks';
import { ArrowCounterClockwise, Plus } from '~/components/ui';
import { useMyLastSessionCode } from '~/shuttlekaos/queries';
import { useUi } from '~/stores/ui';

import { useSetupPrefs, type PrefsState } from './setupPrefs';

const selectOpenLogin = (s: ReturnType<typeof useUi.getState>) => s.openLogin;
const selectHasLineup = (s: PrefsState) => s.lineup !== null;

type Props = Pick<ButtonProps, 'size' | 'radius' | 'fullWidth' | 'className' | 'variant'> & {
  iconOnly?: boolean;
  withLast?: boolean;
};

const useLastSetup = () => {
  const userId = useSessionUserId();
  const hasLineup = useSetupPrefs(selectHasLineup);
  const lastCode = useMyLastSessionCode().data;
  if (!userId) return null;
  if (lastCode) return { fra: lastCode };
  return hasLineup ? { siste: true } : null;
};

export const NewSessionButton: FC<Props> = ({ iconOnly, withLast, ...props }) => {
  const { t } = useLingui();
  const userId = useSessionUserId();
  const openLogin = useUi(selectOpenLogin);
  const last = useLastSetup();
  const label = t`New session`;
  const shared = { ...props, leftSection: iconOnly ? undefined : <Plus />, 'aria-label': iconOnly ? label : undefined };
  const content = iconOnly ? <Plus /> : label;
  if (!userId) {
    return (
      <Button {...shared} onClick={openLogin}>
        {content}
      </Button>
    );
  }
  if (withLast && last) {
    return (
      <Menu position="top-end" offset={10} width={230} shadow="md" floatingStrategy="fixed">
        <Menu.Target>
          <Button {...shared}>{content}</Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item leftSection={<Plus />} renderRoot={(root) => <Link {...root} to="/shuttlekaos/ny" />}>
            <Trans comment="Choice after tapping New session: set everything up from the beginning">
              Start from scratch
            </Trans>
          </Menu.Item>
          <Menu.Item
            leftSection={<ArrowCounterClockwise />}
            renderRoot={(root) => <Link {...root} to="/shuttlekaos/ny" search={last} />}
          >
            <Trans>Use last setup</Trans>
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    );
  }
  return (
    <Button {...shared} renderRoot={(root) => <Link {...root} to="/shuttlekaos/ny" />}>
      {content}
    </Button>
  );
};

export const LastSetupButton: FC<Pick<ButtonProps, 'size' | 'radius' | 'variant' | 'className'>> = (props) => {
  const last = useLastSetup();
  if (!last) return null;
  return (
    <Button
      {...props}
      leftSection={<ArrowCounterClockwise />}
      renderRoot={(root) => <Link {...root} to="/shuttlekaos/ny" search={last} />}
    >
      <Trans>Use last setup</Trans>
    </Button>
  );
};
