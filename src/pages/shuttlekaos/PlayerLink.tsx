import { Link } from '@tanstack/react-router';
import { createContext, use, type FC, type ReactNode } from 'react';

import { useSessionUserId } from '~/components/auth/hooks';

import classes from './PlayerLink.module.css';

const PlainNames = createContext(false);

export const WithoutPlayerLinks: FC<{ children: ReactNode }> = ({ children }) => (
  <PlainNames value>{children}</PlainNames>
);

type Props = { profileId: string | null | undefined; children: ReactNode; className?: string };

export const PlayerLink: FC<Props> = ({ profileId, children, className }) => {
  const userId = useSessionUserId();
  const plain = use(PlainNames);
  if (!profileId || !userId || plain) return children;
  return (
    <Link
      to="/shuttlekaos/spiller/$profileId"
      params={{ profileId }}
      className={className ? `${classes.link} ${className}` : classes.link}
    >
      {children}
    </Link>
  );
};
