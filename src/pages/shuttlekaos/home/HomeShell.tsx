import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Anchor, Container } from '@mantine/core';
import { Link, Outlet } from '@tanstack/react-router';
import type { FC, ReactNode } from 'react';
import { z } from 'zod';
import ChartBar from '~icons/ph/chart-bar';
import ChartBarFill from '~icons/ph/chart-bar-fill';
import Info from '~icons/ph/info';
import InfoFill from '~icons/ph/info-fill';
import PlayCircle from '~icons/ph/play-circle';
import PlayCircleFill from '~icons/ph/play-circle-fill';
import Ranking from '~icons/ph/ranking';
import RankingFill from '~icons/ph/ranking-fill';

import { useClub } from '~/cms/siteData';
import { DARK_SCOPE } from '~/components/layout/darkScopeProps';
import { InstallLook } from '~/components/layout/install';
import { InstallApp } from '~/components/layout/InstallApp';
import { SITE_NAME } from '~/components/seo/pageMeta';
import { SessionStatus, type SessionSummary } from '~/shuttlekaos/model';
import { useMyActiveSessions } from '~/shuttlekaos/queries';

import { LastSetupButton, NewSessionButton } from '../NewSessionButton';
import { useFreshPlayer } from './useFreshPlayer';

import classes from './HomeShell.module.css';

const HomeTab = z.enum(['play', 'rankings', 'stats', 'about']);
type HomeTab = z.infer<typeof HomeTab>;

type TabInfo = {
  to: '/shuttlekaos' | '/shuttlekaos/rangering' | '/shuttlekaos/statistikk' | '/shuttlekaos/om';
  label: MessageDescriptor;
  icon: ReactNode;
  activeIcon: ReactNode;
};

const TABS: Record<HomeTab, TabInfo> = {
  [HomeTab.enum.play]: {
    to: '/shuttlekaos',
    label: msg({
      message: 'Play',
      context: 'ShuttleKaos: play games',
      comment: 'ShuttleKaos tab: your live and waiting sessions',
    }),
    icon: <PlayCircle />,
    activeIcon: <PlayCircleFill />,
  },
  [HomeTab.enum.rankings]: {
    to: '/shuttlekaos/rangering',
    label: msg({ message: 'Rankings', comment: 'ShuttleKaos tab: player rankings by rating' }),
    icon: <Ranking />,
    activeIcon: <RankingFill />,
  },
  [HomeTab.enum.stats]: {
    to: '/shuttlekaos/statistikk',
    label: msg({ message: 'Stats', comment: 'ShuttleKaos tab: your results and history. Keep it to one short word' }),
    icon: <ChartBar />,
    activeIcon: <ChartBarFill />,
  },
  [HomeTab.enum.about]: {
    to: '/shuttlekaos/om',
    label: msg({ message: 'About', comment: 'ShuttleKaos tab: the page explaining what ShuttleKaos is' }),
    icon: <Info />,
    activeIcon: <InfoFill />,
  },
};

const selectLive = (sessions: SessionSummary[]) => sessions.some((s) => s.status === SessionStatus.enum.running);

type NavProps = { live: boolean; className: string | undefined; iconClassName: string | undefined };

const TabLinks: FC<NavProps> = ({ live, className, iconClassName }) => {
  const { i18n } = useLingui();
  return HomeTab.options.map((tab) => {
    const { to, label, icon, activeIcon } = TABS[tab];
    return (
      <Link key={tab} to={to} className={className} activeOptions={{ exact: true, includeSearch: false }}>
        {({ isActive }) => (
          <>
            <span className={iconClassName}>
              {isActive ? activeIcon : icon}
              {live && tab === HomeTab.enum.play && <span className={classes.liveDot} aria-hidden />}
            </span>
            <span className={classes.tabLabel}>{i18n._(label)}</span>
          </>
        )}
      </Link>
    );
  });
};

export const HomeShell: FC = () => {
  const live = useMyActiveSessions({ select: selectLive }).data ?? false;
  const fresh = useFreshPlayer();
  const { email } = useClub();

  return (
    <>
      <Container className={classes.shell}>
        <aside className={classes.side}>
          <div className={classes.start}>
            <NewSessionButton size="md" radius="xl" fullWidth className={classes.sideButton} />
            <LastSetupButton variant="subtle" size="compact-sm" radius="xl" />
          </div>
          <nav className={classes.nav} aria-label="ShuttleKaos">
            <TabLinks live={live} className={classes.navItem} iconClassName={classes.navIcon} />
          </nav>
        </aside>
        <main className={classes.main}>
          <Outlet />
          <div className={classes.foot}>
            <InstallApp look={InstallLook.enum.chip} />
          </div>
        </main>
        <footer className={classes.slim}>
          <Anchor component={Link} to="/" size="sm" c="dimmed">
            {SITE_NAME}
          </Anchor>
          <Anchor component={Link} to="/personvern" size="sm" c="dimmed">
            <Trans>Privacy</Trans>
          </Anchor>
          {email && (
            <Anchor href={`mailto:${email}`} size="sm" c="dimmed">
              {email}
            </Anchor>
          )}
        </footer>
        <div className={classes.dock}>
          <NewSessionButton size="lg" radius="xl" iconOnly={!fresh} withLast className={classes.fab} />
          <div {...DARK_SCOPE}>
            <nav className={classes.tabbar} aria-label="ShuttleKaos">
              <TabLinks live={live} className={classes.tab} iconClassName={classes.tabPill} />
            </nav>
          </div>
        </div>
      </Container>
    </>
  );
};
