import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Container, Paper, SimpleGrid, Skeleton, Stack, Text, Title } from '@mantine/core';
import { getRouteApi, Navigate } from '@tanstack/react-router';
import { useId, useMemo, type FC, type ReactNode } from 'react';
import { z } from 'zod';
import TrendDown from '~icons/ph/trend-down-bold';
import TrendUp from '~icons/ph/trend-up-bold';

import { useSitePhoto } from '~/cms/siteData';
import { useSignedOut } from '~/components/auth/hooks';
import { PageToolbar } from '~/components/layout';
import { PageIntro } from '~/components/styles';
import { ChartLineUp, Segmented } from '~/components/ui';
import { PhotoSlot } from '~/data/photos';
import { usePageTitle } from '~/hooks/usePageTitle';
import { numberFormat } from '~/i18n/current';
import { LOCALE_META } from '~/i18n/locales';
import { LoadError } from '~/pages/board/LoadError';
import { StatCard } from '~/pages/board/StatCard';
import { weekdayName } from '~/utils/dates';
import { STAY } from '~/utils/navigation';
import {
  Bucket,
  DEFAULT_PERIOD,
  periodRange,
  VisitDevice,
  VisitPeriod,
  type PeriodRange,
  type VisitReport,
} from '~/visitors/model';
import { useBoardVisits } from '~/visitors/queries';

import { usePageName } from './pageNames';
import { Ranking } from './Ranking';
import { ViewsChart } from './ViewsChart';

import classes from './VisitorsPage.module.css';

const route = getRouteApi('/styret/besokende');

const EMPTY_ICON_SIZE = 40;
const SKELETON_CARDS = [0, 1];
const CHANGE = { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' } as const;

const Trend = z.enum(['up', 'down', 'flat']);
type Trend = z.infer<typeof Trend>;

const trendOf = (change: number): Trend => {
  if (change > 0) return Trend.enum.up;
  if (change < 0) return Trend.enum.down;
  return Trend.enum.flat;
};

const PERIOD_LABELS: Record<VisitPeriod, MessageDescriptor> = {
  [VisitPeriod.enum.uke]: msg({ message: '7 days', comment: 'Period picker for visitor numbers: the last 7 days' }),
  [VisitPeriod.enum.maned]: msg({ message: '30 days', comment: 'Period picker for visitor numbers: the last 30 days' }),
  [VisitPeriod.enum.ar]: msg({
    message: '12 months',
    comment: 'Period picker for visitor numbers: the last 12 months',
  }),
};

const DEVICE_LABELS: Record<VisitDevice, MessageDescriptor> = {
  [VisitDevice.enum.phone]: msg({ message: 'Phone', comment: 'Visitor numbers: views from mobile phones' }),
  [VisitDevice.enum.tablet]: msg({ message: 'Tablet', comment: 'Visitor numbers: views from tablets' }),
  [VisitDevice.enum.computer]: msg({
    message: 'Computer',
    comment: 'Visitor numbers: views from laptops and desktops',
  }),
};

const formatCount = (n: number) => numberFormat().format(n);

const Section: FC<{ title: ReactNode; children: ReactNode }> = ({ title, children }) => {
  const id = useId();
  return (
    <Paper component="section" withBorder radius="lg" p="md" aria-labelledby={id} className={classes.section}>
      <Stack gap="md">
        <Title order={2} size="h4" id={id}>
          {title}
        </Title>
        {children}
      </Stack>
    </Paper>
  );
};

const Change: FC<{ now: number; before: number }> = ({ now, before }) => {
  if (before === 0) {
    return (
      <Text size="sm" c="dimmed">
        <Trans comment="Under a visitor number, when the period before has no numbers to compare with">
          Nothing to compare with yet
        </Trans>
      </Text>
    );
  }
  const ratio = (now - before) / before;
  const trend = trendOf(ratio);
  const change = numberFormat(CHANGE).format(ratio);
  return (
    <Text size="sm" fw={600} className={classes.change} data-trend={trend}>
      {trend === Trend.enum.up && <TrendUp aria-hidden />}
      {trend === Trend.enum.down && <TrendDown aria-hidden />}
      <Trans comment="Under a visitor number: how much it changed, e.g. +18% compared with the period before">
        {change} compared with the period before
      </Trans>
    </Text>
  );
};

const Report: FC<{ report: VisitReport; range: PeriodRange }> = ({ report, range }) => {
  const { t, i18n } = useLingui();
  const pageName = usePageName();
  const views = t`Views`;

  const pages = useMemo(
    () => report.pages.map(({ path, views: value }) => ({ name: pageName(path), value })),
    [report.pages, pageName],
  );
  const weekdays = report.weekdays.map(({ weekday, days, views: total }) => ({
    name: weekdayName(weekday),
    value: days > 0 ? Math.round((total * 10) / days) * 0.1 : 0,
  }));
  const devices = useMemo(
    () => report.devices.map(({ device, views: value }) => ({ name: i18n._(DEVICE_LABELS[device]), value })),
    [report.devices, i18n],
  );
  const languages = useMemo(
    () => report.languages.map(({ language, views: value }) => ({ name: LOCALE_META[language].name, value })),
    [report.languages],
  );

  return (
    <Stack gap="lg">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
        <StatCard label={<Trans>Page views</Trans>} value={formatCount(report.views)}>
          <Change now={report.views} before={report.viewsBefore} />
        </StatCard>
        <StatCard
          label={<Trans comment="Visitor numbers: how many different people visited">Visitors</Trans>}
          value={formatCount(report.visitors)}
        >
          <Change now={report.visitors} before={report.visitorsBefore} />
          <Text size="xs" c="dimmed">
            <Trans comment="Explains how visitors are counted">The same person counts once per day.</Trans>
          </Text>
        </StatCard>
      </SimpleGrid>

      <Section
        title={range.bucket === Bucket.enum.month ? <Trans>Views per month</Trans> : <Trans>Views per day</Trans>}
      >
        <ViewsChart days={report.days} range={range} />
      </Section>

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        <Section title={<Trans>Top pages</Trans>}>
          <Ranking
            data={pages}
            label={t({ message: 'Page', comment: 'Column heading: a page on the website' })}
            valueLabel={views}
          />
        </Section>
        <Stack gap="lg">
          <Section title={<Trans>Busiest weekdays</Trans>}>
            <Ranking
              data={weekdays}
              label={t({ message: 'Weekday', comment: 'Column heading: Monday to Sunday' })}
              valueLabel={t({
                message: 'Average views',
                comment: 'Column heading: page views on an average Monday, Tuesday and so on',
              })}
            />
          </Section>
          <Section title={<Trans>Devices</Trans>}>
            <Ranking
              data={devices}
              label={t({ message: 'Device', comment: 'Column heading: phone, tablet or computer' })}
              valueLabel={views}
              total={report.views}
            />
          </Section>
          <Section title={<Trans>Languages</Trans>}>
            <Ranking data={languages} label={t`Language`} valueLabel={views} total={report.views} />
          </Section>
        </Stack>
      </SimpleGrid>
    </Stack>
  );
};

const ReportSkeleton: FC = () => (
  <Stack gap="lg" aria-busy>
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
      {SKELETON_CARDS.map((i) => (
        <Skeleton key={i} height={120} radius="lg" />
      ))}
    </SimpleGrid>
    <Skeleton height={372} radius="lg" />
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
      {SKELETON_CARDS.map((i) => (
        <Skeleton key={i} height={320} radius="lg" />
      ))}
    </SimpleGrid>
  </Stack>
);

const NoVisits: FC = () => (
  <Stack align="center" gap="sm" py={40} ta="center">
    <Text c="dimmed" lh={0}>
      <ChartLineUp width={EMPTY_ICON_SIZE} height={EMPTY_ICON_SIZE} aria-hidden />
    </Text>
    <Title order={2} size="h3">
      <Trans>No visits counted yet</Trans>
    </Title>
    <Text c="dimmed">
      <Trans>Try a longer period, or check back later.</Trans>
    </Text>
  </Stack>
);

export const VisitorsPage: FC = () => {
  const { t, i18n } = useLingui();
  usePageTitle(t`Visitors`, t`The board`);
  const photo = useSitePhoto(PhotoSlot.enum.boardVisitors);
  const signedOut = useSignedOut();
  const { periode = DEFAULT_PERIOD } = route.useSearch();
  const navigate = route.useNavigate();
  const range = useMemo(() => periodRange(periode), [periode]);
  const visits = useBoardVisits(range);

  const periodOptions = useMemo(
    () => VisitPeriod.options.map((value) => ({ value, label: i18n._(PERIOD_LABELS[value]) })),
    [i18n],
  );
  const pickPeriod = (value: VisitPeriod) =>
    navigate({ search: { periode: value === DEFAULT_PERIOD ? undefined : value }, ...STAY });

  if (signedOut) return <Navigate to="/" replace />;

  return (
    <>
      <PageIntro
        photo={photo}
        eyebrow={<Trans comment="Eyebrow above the page title: the club board">The board</Trans>}
        title={<Trans comment="Board screen with website visitor numbers">Visitors</Trans>}
        lede={<Trans>How many people visit the website and which pages they open. Counted without cookies.</Trans>}
      />

      <PageToolbar>
        <Segmented label={t`Period`} options={periodOptions} value={periode} onChange={pickPeriod} />
      </PageToolbar>

      <Container py={32}>
        {visits.isPending && <ReportSkeleton />}
        {visits.isError && (
          <LoadError
            title={t`Couldn't load the visitor numbers`}
            error={visits.error}
            retrying={visits.isRefetching}
            onRetry={() => void visits.refetch()}
          />
        )}
        {visits.data && visits.data.views === 0 && <NoVisits />}
        {visits.data && visits.data.views > 0 && <Report report={visits.data} range={range} />}
      </Container>
    </>
  );
};
