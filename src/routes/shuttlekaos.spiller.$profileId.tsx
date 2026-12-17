import { createFileRoute } from '@tanstack/react-router';

import { PlayerPage } from '~/pages/shuttlekaos/profile/PlayerPage';

export const Route = createFileRoute('/shuttlekaos/spiller/$profileId')({ component: PlayerPage });
