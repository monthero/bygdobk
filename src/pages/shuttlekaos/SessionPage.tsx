import { getRouteApi } from '@tanstack/react-router';
import type { FC } from 'react';

import { SessionStatus } from '~/shuttlekaos/model';
import { useShuttleKaosSession, type SessionView } from '~/shuttlekaos/queries';

import { AddToHomeBanner } from './AddToHome';
import { SessionGate } from './Fallbacks';
import { CanceledSession } from './halls/CanceledSession';
import { OpenSession } from './OpenSession';
import { PlaySession } from './PlaySession';

const route = getRouteApi('/shuttlekaos/$code');

const SessionBody: FC<{ view: SessionView }> = ({ view }) => {
  if (view.session.status === SessionStatus.enum.open) return <OpenSession view={view} />;
  if (view.session.status === SessionStatus.enum.canceled) return <CanceledSession view={view} />;
  return <PlaySession view={view} />;
};

export const SessionPage: FC = () => {
  const { code } = route.useParams();
  const view = useShuttleKaosSession(code);
  return (
    <SessionGate view={view}>
      {(data) => (
        <>
          <SessionBody view={data} />
          {(data.isOwner || data.myPlayerId !== null) && <AddToHomeBanner />}
        </>
      )}
    </SessionGate>
  );
};
