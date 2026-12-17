import { Trans, useLingui } from '@lingui/react/macro';
import { Container } from '@mantine/core';
import { Link, useRouterState, type LinkProps, type RouterState } from '@tanstack/react-router';
import { useEffect, useRef, type FC, type ReactNode, type RefObject } from 'react';

import { useMemberSystem } from '~/cms/siteData';
import {
  ArrowUpRight,
  ChartLineUp,
  FolderSimpleLock,
  HandHeart,
  IdentificationCard,
  MapPin,
  ShieldCheck,
} from '~/components/ui';

import { HallCountBadge } from './halls/HallCountBadge';

import classes from './BoardNav.module.css';

const selectPathname = (s: RouterState) => s.location.pathname;
const ACTIVE = { className: classes.link__active, 'aria-current': 'page' } as const;

const NavLink: FC<{ to: LinkProps['to']; icon: ReactNode; children: ReactNode }> = ({ to, icon, children }) => (
  <Link to={to} activeProps={ACTIVE} className={classes.link}>
    {icon}
    {children}
  </Link>
);

const CenterActiveLink: FC<{ barRef: RefObject<HTMLDivElement | null> }> = ({ barRef }) => {
  useEffect(() => {
    const inner = barRef.current;
    const active = inner?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!inner || !active) return;
    inner.scrollLeft = active.offsetLeft - (inner.clientWidth - active.offsetWidth) / 2;
  }, [barRef]);
  return null;
};

export const BoardNav: FC = () => {
  const { t } = useLingui();
  const pathname = useRouterState({ select: selectPathname });
  const innerRef = useRef<HTMLDivElement>(null);
  const { adminUrl } = useMemberSystem();

  return (
    <nav aria-label={t`Board pages`} className={classes.bar}>
      <Container ref={innerRef} className={classes.inner}>
        <span className={classes.label}>
          <FolderSimpleLock aria-hidden />
          <Trans>Board pages</Trans>
        </span>
        <NavLink to="/styret/dugnad" icon={<HandHeart aria-hidden />}>
          <Trans comment="Board screen for volunteer shifts">Volunteers</Trans>
        </NavLink>
        <NavLink to="/styret/haller" icon={<MapPin aria-hidden />}>
          <Trans comment="Board screen with the sports halls players can pick in ShuttleKaos">ShuttleKaos halls</Trans>
          <HallCountBadge />
        </NavLink>
        <NavLink to="/styret/tilgang" icon={<ShieldCheck aria-hidden />}>
          <Trans>Board access</Trans>
        </NavLink>
        <NavLink to="/styret/besokende" icon={<ChartLineUp aria-hidden />}>
          <Trans comment="Board screen with website visitor numbers">Visitors</Trans>
        </NavLink>
        {adminUrl && (
          <a href={adminUrl} target="_blank" rel="noopener" className={classes.link}>
            <IdentificationCard aria-hidden />
            <Trans>Member admin</Trans>
            <ArrowUpRight aria-hidden />
          </a>
        )}
      </Container>
      <CenterActiveLink key={pathname} barRef={innerRef} />
    </nav>
  );
};
