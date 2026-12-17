import { createFileRoute } from '@tanstack/react-router';

import { requireAdmin } from '~/components/auth/guards';
import { HallsPage } from '~/pages/board/halls/HallsPage';

export const Route = createFileRoute('/styret/haller')({
  beforeLoad: requireAdmin,
  component: HallsPage,
});
