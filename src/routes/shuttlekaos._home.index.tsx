import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { PlayPage } from '~/pages/shuttlekaos/home/PlayPage';

export const Route = createFileRoute('/shuttlekaos/_home/')({
  validateSearch: z.object({ hall: z.uuid().optional().catch(undefined) }),
  component: PlayPage,
});
