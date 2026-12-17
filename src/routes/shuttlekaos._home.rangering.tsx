import { createFileRoute } from '@tanstack/react-router';

import { RankingsPage } from '~/pages/shuttlekaos/rankings/RankingsPage';

export const Route = createFileRoute('/shuttlekaos/_home/rangering')({ component: RankingsPage });
