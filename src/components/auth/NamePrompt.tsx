import { lazy, Suspense, type FC } from 'react';

import { useUi } from '~/stores/ui';

import { useProfile, useSessionUserId } from './hooks';
import { loadNameModal, useNamePrompt } from './name';

const NameModal = lazy(loadNameModal);

export const NamePrompt: FC = () => {
  const userId = useSessionUserId();
  const profile = useProfile();
  const skippedBy = useNamePrompt((s) => s.skippedBy);
  const skip = useNamePrompt((s) => s.skip);
  const loginOpened = useUi((s) => s.loginOpened);
  const user = profile.data;

  if (!userId || !user || loginOpened || user.firstName !== null || skippedBy === userId) return null;
  return (
    <Suspense fallback={null}>
      <NameModal user={user} prompt onClose={() => skip(userId)} />
    </Suspense>
  );
};
