import { createFileRoute } from '@tanstack/react-router';

import { AboutPage } from '~/pages/shuttlekaos/home/AboutPage';

export const Route = createFileRoute('/shuttlekaos/_home/om')({ component: AboutPage });
